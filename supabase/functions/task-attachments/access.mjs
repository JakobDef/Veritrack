export const uploadMaxBytes = 50_000_000;
export const quotaBytes = 1_000_000_000;
export const uploadRequestMaxBytes = uploadMaxBytes + 65_536;
export const storageTypes = [
  "application/pdf",
  "application/zip",
  "audio/mpeg",
  "audio/wav",
  "audio/flac",
  "audio/mp4",
  "audio/ogg",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validId(id) {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 512 &&
    id !== "." &&
    id !== ".." &&
    !/[\/\u0000-\u0020\u007f]/.test(id) &&
    !/^__.*__$/.test(id)
  );
}

export function parseTarget(value) {
  const { action, bandId, taskId, attachmentId } = value ?? {};
  const projectId = value?.projectId === "" ? null : value?.projectId;
  if (
    !["list", "download", "delete", "upload"].includes(action) ||
    !validId(bandId) ||
    !validId(taskId) ||
    (projectId !== null && !validId(projectId))
  ) {
    throw new HttpError(400, "Ungültige Anfrage.");
  }
  if (
    ["download", "delete"].includes(action) &&
    !(
      typeof attachmentId === "string" &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(attachmentId)
    )
  )
    throw new HttpError(400, "Ungültiger Anhang.");
  return { action, bandId, projectId, taskId, attachmentId };
}

export async function firebaseUser({ token, apiKey, request = fetch }) {
  if (!token) throw new HttpError(401, "Bitte melde dich erneut an.");
  const authUrl = new URL("https://identitytoolkit.googleapis.com/v1/accounts:lookup");
  authUrl.searchParams.set("key", apiKey);
  const auth = await request(authUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token }),
  });
  if (!auth.ok) {
    if (auth.status < 500 && auth.status !== 429)
      throw new HttpError(401, "Bitte melde dich erneut an.");
    throw new HttpError(503, "Die Anmeldung kann gerade nicht geprüft werden.");
  }
  const { users } = await auth.json();
  const uid = users?.[0]?.localId;
  if (!validId(uid) || users[0].disabled) throw new HttpError(401, "Bitte melde dich erneut an.");

  return uid;
}

export async function authorize({ token, target, project, apiKey, request = fetch, uid }) {
  const userId = uid ?? (await firebaseUser({ token, apiKey, request }));

  async function get(segments) {
    const path = segments.map(encodeURIComponent).join("/");
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents/${path}`;
    const res = await request(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new HttpError(401, "Bitte melde dich erneut an.");
    if (res.status === 403 || res.status === 404)
      throw new HttpError(404, "Die Aufgabe ist nicht verfügbar.");
    if (!res.ok)
      throw new HttpError(503, "Der Zugriff auf die Aufgabe kann gerade nicht geprüft werden.");
    return await res.json();
  }

  const bandPath = ["bands", target.bandId];
  const membership = (await get([...bandPath, "members", userId])).fields ?? {};
  const role = membership.permissionRole?.stringValue;
  if (
    membership.status?.stringValue !== "active" ||
    !["admin", "member", "viewer"].includes(role)
  ) {
    throw new HttpError(403, "Du hast keinen Zugriff auf die Anhänge.");
  }
  if (role === "viewer" && ["upload", "delete"].includes(target.action)) {
    throw new HttpError(403, "Du darfst Anhänge nur lesen.");
  }

  const projectPath =
    target.projectId === null ? bandPath : [...bandPath, "projects", target.projectId];
  const [, , task] = await Promise.all([
    get(bandPath),
    target.projectId === null ? Promise.resolve() : get(projectPath),
    get([...projectPath, "tasks", target.taskId]),
  ]);
  const fields = task.fields ?? {};
  if (
    fields.bandId?.stringValue !== target.bandId ||
    (target.projectId === null
      ? !("nullValue" in (fields.projectId ?? {}))
      : fields.projectId?.stringValue !== target.projectId)
  ) {
    throw new HttpError(404, "Die Aufgabe ist nicht verfügbar.");
  }
  const createdAt = task.createTime;
  if (typeof createdAt !== "string") throw new HttpError(404, "Die Aufgabe ist nicht verfügbar.");
  return { uid: userId, taskVersion: createdAt };
}

const mimeByExtension = {
  pdf: "application/pdf",
  zip: "application/zip",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
};

export async function validateFile(file) {
  if (!file || typeof file.name !== "string" || typeof file.slice !== "function" || !file.size) {
    throw new HttpError(400, "Bitte wähle eine Datei aus.");
  }
  if (file.size > uploadMaxBytes)
    throw new HttpError(413, "Die Datei darf höchstens 50 MB groß sein.");
  const name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").trim();
  const extension = name.split(".").at(-1)?.toLowerCase();
  const type = Object.hasOwn(mimeByExtension, extension) ? mimeByExtension[extension] : null;
  if (!type || name.length < 1 || name.length > 250)
    throw new HttpError(415, "Dieser Dateityp ist nicht erlaubt.");
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const text = String.fromCharCode(...bytes);
  const matches = {
    pdf: () => text.startsWith("%PDF-"),
    zip: () =>
      bytes[0] === 80 &&
      bytes[1] === 75 &&
      [3, 5, 7].includes(bytes[2]) &&
      bytes[3] === bytes[2] + 1,
    mp3: () => text.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224),
    wav: () => text.startsWith("RIFF") && text.slice(8, 12) === "WAVE",
    flac: () => text.startsWith("fLaC"),
    m4a: () => text.slice(4, 8) === "ftyp",
    ogg: () => text.startsWith("OggS"),
    jpg: () => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    png: () => [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte),
    webp: () => text.startsWith("RIFF") && text.slice(8, 12) === "WEBP",
  };
  if (!matches[extension === "jpeg" ? "jpg" : extension === "mp4" ? "m4a" : extension]()) {
    throw new HttpError(415, "Dateiinhalt und Dateityp stimmen nicht überein.");
  }
  return { name, type, size: file.size };
}
