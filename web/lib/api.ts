import { usage, type Endpoint } from "./model.ts";
const base = (
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window === "undefined" ? "http://127.0.0.1:8787" : "")
).replace(/\/$/, "");
export async function call(path: string, token?: string, payload?: object) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (payload) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(base + "/api/" + path, {
      headers,
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw Error(
      "Gateway unreachable. Check the API and CORS. Wallet withdrawals remain independent.",
    );
  }
  const raw = await res.text();
  let body: Record<string, unknown>;
  try {
    const obj = JSON.parse(raw);
    body = obj && typeof obj === "object" ? obj : { value: obj };
  } catch {
    if (res.ok) throw Error("Gateway returned invalid JSON.");
    body = { message: raw.slice(0, 300) };
  }
  return { status: res.status, body, quota: usage(body, Date.now(), res.headers) };
}
export async function login(
  address: string,
  sign: (message: string) => Promise<string>,
) {
  const c = await call("auth/challenge", undefined, { address });
  const message = c.body.message ?? c.body.challenge;
  if (c.status !== 200 || typeof message !== "string" || !message)
    throw Error("Challenge unavailable. Check /api/auth/challenge.");
  const signature = await sign(message);
  const v = await call("auth/verify", undefined, {
    address,
    message,
    signature,
    challengeId: c.body.challengeId ?? c.body.nonce,
    nonce: c.body.nonce,
  });
  const token = v.body.token ?? v.body.accessToken;
  if (v.status !== 200 || typeof token !== "string" || !token)
    throw Error("Signature verification failed. Please sign in again.");
  return token;
}
export function query(endpoint: Endpoint, address: string, token: string) {
  return call(endpoint + "?address=" + encodeURIComponent(address), token);
}
