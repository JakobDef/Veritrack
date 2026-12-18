// The Edge runtime provides Deno and the project's server-only service role key.
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import {
  authorize,
  firebaseUser,
  HttpError,
  parseTarget,
  uploadRequestMaxBytes,
  validateFile,
} from "./access.mjs";

const { Deno } = globalThis;
const origins = new Set(
  (Deno.env.get("VERITRACK_WEB_ORIGIN") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

function allowedOrigin(request) {
  const requestOrigin = request.headers.get("Origin");
  return requestOrigin && origins.has(requestOrigin) ? requestOrigin : null;
}
const project = Deno.env.get("FIREBASE_PROJECT_ID");
const apiKey = Deno.env.get("FIREBASE_WEB_API_KEY");
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const bucket = supabase.storage.from("task-attachments");
let uploadInProgress = false;

function output(request, payload, status = 200) {
  const headers = {
    "Cache-Control": "no-store",
    Vary: "Origin",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const origin = allowedOrigin(request);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return payload === null
    ? new Response(null, { status, headers })
    : Response.json(payload, { status, headers });
}

function boundedBody(request, maximum) {
  const announced = request.headers.get("Content-Length");
  if (announced !== null && (!/^\d+$/.test(announced) || Number(announced) > maximum)) {
    throw new HttpError(413, "Die Anfrage ist zu groß.");
  }
  if (!request.body) throw new HttpError(400, "Die Anfrage ist leer.");
  let bytes = 0;
  let exceeded = false;
  const body = request.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > maximum) {
          exceeded = true;
          controller.error(new Error("Body limit"));
        } else {
          controller.enqueue(chunk);
        }
      },
    }),
  );
  const payload = new Response(body, {
    headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
  });
  return {
    parse: async (method) => {
      try {
        return await payload[method]();
      } catch {
        if (exceeded) throw new HttpError(413, "Die Anfrage ist zu groß.");
        throw new HttpError(400, "Die Anfrage ist ungültig.");
      }
    },
  };
}

function checked({ data, error }) {
  if (error?.message === "ATTACHMENT_QUOTA") {
    throw new HttpError(
      409,
      "Das Speicherkontingent ist ausgeschöpft. Verwende einen externen Link.",
    );
  }
  if (error) throw new Error("Supabase attachment operation failed.");
  return data;
}

function scope(target, taskVersion) {
  return supabase
    .from("task_attachments")
    .select("*")
    .eq("band_id", target.bandId)
    .eq("project_scope", target.projectId ?? "")
    .eq("task_id", target.taskId)
    .eq("task_version", taskVersion);
}

function attachment(row) {
  return {
    id: row.id,
    name: row.name,
    size: row.size,
    contentType: row.content_type,
    uploadedAt: row.uploaded_at,
    uploadedBy: row.uploaded_by,
  };
}

async function removeObject(id) {
  checked(await bucket.remove([id]));
  checked(await supabase.from("task_attachments").delete().eq("id", id));
}

async function cleanupExpired() {
  const expires = new Date(Date.now() - 20 * 60_000).toISOString();
  const expired = checked(
    await supabase
      .from("task_attachments")
      .select("id")
      .in("state", ["pending", "deleting"])
      .lt("uploaded_at", expires)
      .limit(10),
  );
  for (const { id } of expired) {
    await removeObject(id);
  }
}

async function upload(file, target, access, recheck, multipart) {
  const meta = await validateFile(file);
  await cleanupExpired();
  const id = checked(
    await supabase.rpc("reserve_task_attachment", {
      p_band_id: target.bandId,
      p_project_scope: target.projectId ?? "",
      p_task_id: target.taskId,
      p_task_version: access.taskVersion,
      p_name: meta.name,
      p_size: meta.size,
      p_content_type: meta.type,
      p_uid: access.uid,
    }),
  );
  try {
    multipart.delete("file");
    checked(await bucket.upload(id, file.stream(), { contentType: meta.type, duplex: "half" }));
    const current = await recheck();
    if (access.taskVersion !== current.taskVersion)
      throw new HttpError(404, "Die Aufgabe ist nicht verfügbar.");
    const row = checked(
      await supabase
        .from("task_attachments")
        .update({ state: "ready" })
        .eq("id", id)
        .eq("state", "pending")
        .select("*")
        .single(),
    );
    return { attachment: attachment(row) };
  } catch (error) {
    try {
      await removeObject(id);
    } catch {
      console.error("Task attachment cleanup deferred.");
    }
    throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return output(request, null, 204);
  if (request.method !== "POST") return output(request, { error: "Ungültige Methode." }, 405);
  if (request.headers.has("Origin") && !allowedOrigin(request)) {
    return output(request, { error: "Dieser App-Ursprung ist nicht erlaubt." }, 403);
  }
  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return output(request, { error: "Bitte melde dich erneut an." }, 401);
  const multipart = request.headers
    .get("Content-Type")
    ?.toLowerCase()
    .startsWith("multipart/form-data;");
  let ownsUploadSlot = false;
  try {
    if (!project || !apiKey || !origins.size) {
      throw new HttpError(503, "Dateianhänge sind noch nicht eingerichtet.");
    }
    const uid = await firebaseUser({ token, apiKey });
    if (multipart) {
      if (uploadInProgress) {
        throw new HttpError(429, "Ein Upload läuft. Versuche es gleich erneut.");
      }
      uploadInProgress = true;
      ownsUploadSlot = true;
    }
    const body = boundedBody(request, multipart ? uploadRequestMaxBytes : 16_384);
    const form = multipart ? await body.parse("formData") : null;
    const input = form
      ? {
          action: "upload",
          bandId: form.get("bandId"),
          projectId: form.get("projectId"),
          taskId: form.get("taskId"),
        }
      : await body.parse("json");
    const target = parseTarget(input);
    if ((target.action === "upload") !== !!form) throw new HttpError(400, "Ungültige Anfrage.");
    const recheck = () => authorize({ token, target, project, apiKey });
    const access = await authorize({ token, target, project, apiKey, uid });

    if (form) return output(request, await upload(form.get("file"), target, access, recheck, form));
    if (target.action === "list") {
      const [rows, remaining] = await Promise.all([
        scope(target, access.taskVersion).eq("state", "ready").order("uploaded_at"),
        supabase.rpc("task_attachment_remaining"),
      ]);
      return output(request, {
        attachments: checked(rows).map(attachment),
        remainingBytes: Number(checked(remaining)),
      });
    }

    const row = checked(
      await scope(target, access.taskVersion)
        .eq("id", target.attachmentId)
        .in("state", target.action === "delete" ? ["ready", "deleting"] : ["ready"])
        .maybeSingle(),
    );
    if (!row) throw new HttpError(404, "Der Anhang ist nicht verfügbar.");
    if (target.action === "download") {
      const signed = checked(await bucket.createSignedUrl(row.id, 60, { download: row.name }));
      return output(request, { url: signed.signedUrl });
    }
    checked(
      await supabase
        .from("task_attachments")
        .update({ state: "deleting" })
        .eq("id", row.id)
        .eq("state", "ready"),
    );
    await removeObject(row.id);
    return output(request, { id: row.id });
  } catch (error) {
    if (error instanceof HttpError) return output(request, { error: error.message }, error.status);
    console.error("Task attachment request failed.");
    return output(request, { error: "Der Anhangdienst ist gerade nicht verfügbar." }, 503);
  } finally {
    if (ownsUploadSlot) uploadInProgress = false;
  }
});
