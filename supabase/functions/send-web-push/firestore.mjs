const encoder = new TextEncoder();
const oauthUrl = "https://oauth2.googleapis.com/token";

function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function oauthToken(account, signal) {
  const iat = Math.floor(Date.now() / 1000);
  const claims = {
    iss: account.client_email,
    aud: oauthUrl,
    scope: "https://www.googleapis.com/auth/datastore",
    iat,
    exp: iat + 3600,
  };
  const unsigned = [JSON.stringify({ alg: "RS256", typ: "JWT" }), JSON.stringify(claims)]
    .map((part) => base64Url(encoder.encode(part)))
    .join(".");
  const pkcs8 = Uint8Array.from(
    atob(account.private_key.replace(/-----[^-]+-----|\s/g, "")),
    (char) => char.charCodeAt(0),
  );
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    encoder.encode(unsigned),
  );
  const res = await fetch(oauthUrl, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64Url(signature)}`,
    }),
    signal,
  });
  if (!res.ok) throw new Error("OAuth request failed.");
  const { access_token } = await res.json();
  if (typeof access_token !== "string") throw new Error("OAuth response is missing its token.");
  return access_token;
}

function field(value) {
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(field);
  if ("mapValue" in value) return fields(value.mapValue.fields);
  return null;
}

function fields(data = {}) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, field(value)]));
}

function document(doc) {
  return {
    ...fields(doc.fields),
    id: doc.name.split("/").at(-1),
    createTime: doc.createTime,
    updateTime: doc.updateTime,
  };
}

export function firestore(project, accessToken, runSignal) {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents/`;
  const path = (parts) => parts.map(encodeURIComponent).join("/");
  async function request(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      signal: AbortSignal.any([runSignal, AbortSignal.timeout(8000)]),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Firestore request failed.");
    return res.json();
  }

  return {
    async get(...parts) {
      const res = await request(base + path(parts));
      return res ? document(res) : null;
    },
    async list(...parts) {
      const results = [];
      const url = new URL(base + path(parts));
      url.searchParams.set("pageSize", "300");
      do {
        const res = await request(url);
        if (!res) break;
        results.push(...(res.documents ?? []).map(document));
        url.searchParams.set("pageToken", res.nextPageToken ?? "");
      } while (url.searchParams.get("pageToken"));
      return results;
    },
    async notices(band, since) {
      const rows = await request(base + `${path(["bands", band])}:runQuery`, {
        method: "POST",
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "notifications" }],
            where: {
              fieldFilter: {
                field: { fieldPath: "createdAt" },
                op: "GREATER_THAN_OR_EQUAL",
                value: { timestampValue: since },
              },
            },
          },
        }),
      });
      return (rows ?? []).flatMap((row) => (row.document ? [document(row.document)] : []));
    },
  };
}
