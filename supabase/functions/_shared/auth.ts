// Finds out which user a request belongs to. Two kinds of bearer token are accepted:
// a Supabase Auth session (the web app) or a device token, "jv_..." (iPhone Shortcut).

export type Env = (name: string) => string | undefined;
export type Server = { url: string; key: string };

export function fail(status: number, error: string): Response {
  return Response.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function serverConfig(env: Env): Server | null {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return url && key ? { url, key } : null;
}

// Calls a database function as the server. Throws if it does not succeed.
export async function rpc(
  server: Server,
  name: string,
  args: Record<string, unknown>,
  fetcher: typeof fetch,
): Promise<unknown> {
  const res = await fetcher(`${server.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: server.key,
      Authorization: `Bearer ${server.key}`,
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`${name} returned status ${res.status}`);
  }
  return await res.json();
}

async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(
    new Uint8Array(hash),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

const DEVICE_TOKEN = /^jv_[0-9a-f]{64}$/;

function bearer(req: Request): string | undefined {
  return (req.headers.get("Authorization") ?? "").match(/^Bearer (\S+)$/i)?.[1];
}

// The hash of the request's device token, or null if it has none.
export async function deviceHash(req: Request): Promise<string | null> {
  const token = bearer(req);
  return token && DEVICE_TOKEN.test(token) ? await sha256Hex(token) : null;
}

// A token of an app that the user connected with OAuth, such as ChatGPT, names that app.
// Call this only after Supabase Auth has accepted the token.
function isAppToken(token: string): boolean {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return Boolean(JSON.parse(atob(part)).client_id);
  } catch {
    return false;
  }
}

// `forApp` is true only in the mcp function: it accepts nothing but tokens of connected apps,
// and everything else refuses them, because voice and AI answers cost money.
// Returns the user's id, or null when the token is not valid. Throws if it cannot be checked.
export async function userIdFor(
  req: Request,
  server: Server,
  fetcher: typeof fetch,
  forApp = false,
): Promise<string | null> {
  const token = bearer(req);
  if (!token) return null;

  let id: unknown;
  if (!forApp && DEVICE_TOKEN.test(token)) {
    const p_hash = await sha256Hex(token);
    id = await rpc(server, "device_token_user", { p_hash }, fetcher);
  } else if (token.split(".").length === 3) {
    const res = await fetcher(`${server.url}/auth/v1/user`, {
      headers: { apikey: server.key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      await res.body?.cancel();
      if (res.status >= 500 || res.status === 429) {
        throw new Error(`auth returned status ${res.status}`);
      }
      return null;
    }
    id = (await res.json())?.id;
    if (isAppToken(token) !== forApp) return null;
  }
  return typeof id === "string" && id ? id : null;
}
