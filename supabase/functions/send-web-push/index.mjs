import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import webPush from "npm:web-push@3.6.7";
import {
  activeDevice,
  activeMember,
  confirmedDevice,
  confirmedSource,
  pushEvents,
} from "./events.mjs";
import { firestore, oauthToken } from "./firestore.mjs";

const { Deno } = globalThis;
const env = (name) => Deno.env.get(name);
const keyPattern = /^[a-zA-Z0-9_-]+$/;
const encoder = new TextEncoder();

function authenticated(request, secret) {
  const given = encoder.encode(request.headers.get("Authorization") ?? "");
  const expected = encoder.encode(`Bearer ${secret}`);
  return !!secret && given.length === expected.length && timingSafeEqual(given, expected);
}

async function digest(...values) {
  const input = encoder.encode(JSON.stringify(values));
  const result = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(result), (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

function checked({ data, error }) {
  if (error) throw new Error("Push ledger request failed.");
  return data;
}

async function deliver({ db, bandId, event, uid, device, ledger, vapidDetails, signal }) {
  const deviceKey = await digest(uid, device.id, device.endpoint, device.p256dh, device.auth);
  const eventKey = await digest(event.key, uid);
  const key = await digest(eventKey, deviceKey);
  const lease = checked(
    await ledger.rpc("claim_web_push", {
      p_key: key,
      p_device: deviceKey,
      p_expires: new Date(event.until).toISOString(),
    }),
  );
  if (!lease) return;

  let outcome = "retry";
  try {
    const tag = eventKey.slice(0, 32);

    if (
      event.until <= Date.now() ||
      !(await confirmedSource(db, bandId, uid, event)) ||
      !(await confirmedDevice(db, bandId, uid, device, event))
    ) {
      outcome = "expired";
    } else {
      const ttl = Math.floor((event.until - Date.now()) / 1000);
      if (ttl <= 0) {
        checked(
          await ledger.rpc("finish_web_push", {
            p_key: key,
            p_claim: lease,
            p_device: deviceKey,
            p_outcome: "expired",
          }),
        );
        return;
      }
      const details = webPush.generateRequestDetails(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({ kind: event.kind, tag, url: event.url, deviceId: device.id }),
        { vapidDetails, TTL: ttl, topic: tag },
      );
      const result = await fetch(details.endpoint, {
        method: details.method,
        headers: details.headers,
        body: details.body,
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (result.ok) outcome = "sent";
      else if (result.status === 404 || result.status === 410) outcome = "disabled";
      else if (result.status === 400 || result.status === 413) outcome = "expired";
      await result.body?.cancel();
    }
  } catch {
    // Network failures, timeouts and push provider errors can be retried.
  }
  checked(
    await ledger.rpc("finish_web_push", {
      p_key: key,
      p_claim: lease,
      p_device: deviceKey,
      p_outcome: outcome,
    }),
  );
}

async function readBand(db, bandId, now) {
  const band = await db.get("bands", bandId);
  if (!band) return null;
  const [members, projects, standalone, notices] = await Promise.all([
    db.list("bands", bandId, "members"),
    db.list("bands", bandId, "projects"),
    db.list("bands", bandId, "tasks"),
    db.notices(bandId, new Date(now.getTime() - 30 * 60_000).toISOString()),
  ]);
  const tasks = standalone.filter((task) => task.bandId === bandId && task.projectId === null);
  for (const project of projects) {
    const nested = await db.list("bands", bandId, "projects", project.id, "tasks");
    tasks.push(...nested.filter((task) => task.bandId === bandId && task.projectId === project.id));
  }
  return { members, projects, tasks, notices };
}

async function sendBand({ db, ledger, bandId, now, vapidDetails, signal }) {
  const band = await readBand(db, bandId, now);
  if (!band) return;
  for (const member of band.members.filter(activeMember)) {
    if (signal.aborted) return;
    try {
      const [devices, preferences] = await Promise.all([
        db.list("users", member.id, "pushDevices"),
        db.get("users", member.id, "notificationState", "preferences"),
      ]);
      if (!devices.some((device) => device.enabled === true)) continue;
      const leadDays = preferences ? preferences.leadDays : 7;
      const events = pushEvents({ bandId, uid: member.id, ...band, leadDays, now });
      for (const event of events) {
        if (signal.aborted) return;
        const eligible = devices.filter((device) =>
          activeDevice(device, event.kind, event.triggerMs),
        );
        if (!eligible.length) continue;
        // Per-device failures are isolated. A cron invocation only waits for
        // four provider requests at a time for this recipient.
        for (let offset = 0; offset < eligible.length; offset += 4) {
          const results = await Promise.allSettled(
            eligible.slice(offset, offset + 4).map((device) =>
              deliver({
                db,
                bandId,
                event,
                uid: member.id,
                device,
                ledger,
                vapidDetails,
                signal,
              }),
            ),
          );
          if (results.some((result) => result.status === "rejected"))
            console.warn("A push ledger operation failed.");
        }
      }
    } catch {
      console.warn("A recipient could not be processed for Web Push.");
    }
  }
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (!authenticated(request, env("WEB_PUSH_CRON_SECRET")))
    return new Response(null, { status: 401 });
  const bandIds = [
    ...new Set(
      (env("WEB_PUSH_BAND_IDS") ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
  const project = env("FIREBASE_PROJECT_ID");
  const accountJson = env("GOOGLE_SERVICE_ACCOUNT_JSON");
  const vapidDetails = {
    subject: env("WEB_PUSH_VAPID_SUBJECT"),
    publicKey: env("WEB_PUSH_VAPID_PUBLIC_KEY"),
    privateKey: env("WEB_PUSH_VAPID_PRIVATE_KEY"),
  };
  if (
    !project ||
    !accountJson ||
    !bandIds.length ||
    !bandIds.every((id) => keyPattern.test(id)) ||
    Object.values(vapidDetails).some((value) => !value)
  ) {
    return Response.json({ error: "Sender configuration is incomplete." }, { status: 503 });
  }

  const signal = AbortSignal.timeout(110_000);
  try {
    const account = JSON.parse(accountJson);
    const token = await oauthToken(account, signal);
    const db = firestore(project, token, signal);
    const ledger = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false },
      global: { fetch: (input, options) => fetch(input, { ...options, signal }) },
    });
    checked(await ledger.rpc("clean_web_push_deliveries"));
    const now = new Date();
    for (const bandId of bandIds) {
      if (signal.aborted) break;
      try {
        await sendBand({ db, ledger, bandId, now, vapidDetails, signal });
      } catch {
        console.warn("A band could not be processed for Web Push.");
      }
    }
    return Response.json({ ok: !signal.aborted }, { status: signal.aborted ? 503 : 200 });
  } catch {
    console.error("Web Push sender failed.");
    return Response.json({ error: "Sender unavailable." }, { status: 503 });
  }
});
