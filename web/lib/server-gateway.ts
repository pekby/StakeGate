import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  createPublicClient,
  formatEther,
  getAddress,
  http,
  verifyMessage,
  type Abi,
  type Address,
} from "viem";
import stakeGateAbi from "./StakeGate.abi.json";

type UsageEntry = { cost: number; recoverAt: number };
type ChallengePayload = { t: "c"; w: string; nonce: string; exp: number };
type SessionPayload = { t: "s"; w: string; exp: number };
export type ProtectedRoute = "status" | "balance" | "profile" | "report";

const UNIT = 10n ** 16n;
const CHALLENGE_TTL_MS = 120_000;
const SESSION_TTL_MS = 3_600_000;
const RECOVERY_MS = 15_000;
const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;

const globalState = globalThis as typeof globalThis & {
  __sgUsage?: Map<string, UsageEntry[]>;
  __sgUsedChallenges?: Map<string, number>;
};

const usageMap = (globalState.__sgUsage ??= new Map<string, UsageEntry[]>());
const usedChallenges = (globalState.__sgUsedChallenges ??= new Map<
  string,
  number
>());

function config() {
  const raw = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "";
  if (!ADDRESS_RE.test(raw)) {
    throw Error("NEXT_PUBLIC_CONTRACT_ADDRESS is not configured.");
  }
  const contractAddress = getAddress(raw);
  const rpcUrl =
    process.env.NEXT_PUBLIC_RPC_URL || "https://monad-testnet.drpc.org";
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 10143;
  const secret =
    process.env.STAKEGATE_SESSION_SECRET ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    `stakegate-session:${contractAddress}:${chainId}`;
  const client = createPublicClient({
    transport: http(rpcUrl, { retryCount: 1, timeout: 6000 }),
  });
  return {
    contractAddress,
    chainId,
    secret,
    client,
    abi: stakeGateAbi as Abi,
  };
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function hmac(payloadB64: string, secret: string) {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

function signPayload(obj: ChallengePayload | SessionPayload, secret: string) {
  const body = Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${body}.${hmac(body, secret)}`;
}

function verifyPayload<T extends { exp: number }>(
  token: string,
  secret: string,
): T | null {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!body || !sig) return null;
  const expected = hmac(body, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as T;
    if (typeof parsed?.exp !== "number" || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function challengeMessage(
  contractAddress: Address,
  chainId: number,
  w: string,
  challengeId: string,
  expiresAt: number,
) {
  return [
    "StakeGate login only",
    contractAddress,
    `Monad Testnet ${chainId}`,
    w,
    challengeId,
    new Date(expiresAt).toISOString(),
  ].join("\n");
}

function pruneChallenges(now: number) {
  for (const [id, exp] of usedChallenges.entries()) {
    if (exp <= now) usedChallenges.delete(id);
  }
}

export function createChallenge(address: unknown) {
  if (typeof address !== "string" || !ADDRESS_RE.test(address)) {
    return json(400, { error: "address" });
  }
  let cfg: ReturnType<typeof config>;
  try {
    cfg = config();
  } catch {
    return json(503, { error: "Chain or storage unavailable" });
  }
  const now = Date.now();
  const w = address.toLowerCase();
  const expiresAt = now + CHALLENGE_TTL_MS;
  const nonce = randomBytes(16).toString("hex");
  const challengeId = signPayload(
    { t: "c", w, nonce, exp: expiresAt },
    cfg.secret,
  );
  const message = challengeMessage(
    cfg.contractAddress,
    cfg.chainId,
    w,
    challengeId,
    expiresAt,
  );
  return json(200, { challengeId, message, expiresAt });
}

export async function verifyChallenge(
  challengeId: unknown,
  signature: unknown,
) {
  if (typeof challengeId !== "string" || typeof signature !== "string") {
    return json(401, { error: "Invalid or expired challenge" });
  }
  let cfg: ReturnType<typeof config>;
  try {
    cfg = config();
  } catch {
    return json(503, { error: "Chain or storage unavailable" });
  }
  const now = Date.now();
  pruneChallenges(now);
  const payload = verifyPayload<ChallengePayload>(challengeId, cfg.secret);
  if (!payload || payload.t !== "c" || !ADDRESS_RE.test(payload.w)) {
    return json(401, { error: "Invalid or expired challenge" });
  }
  if (usedChallenges.has(challengeId)) {
    return json(401, { error: "Invalid or expired challenge" });
  }
  const message = challengeMessage(
    cfg.contractAddress,
    cfg.chainId,
    payload.w,
    challengeId,
    payload.exp,
  );
  let valid = false;
  try {
    valid = await verifyMessage({
      address: payload.w as Address,
      message,
      signature: signature as `0x${string}`,
    });
  } catch {
    valid = false;
  }
  if (!valid) {
    return json(401, { error: "Invalid or expired challenge" });
  }
  usedChallenges.set(challengeId, payload.exp);
  const expiresAt = now + SESSION_TTL_MS;
  const token = signPayload(
    { t: "s", w: payload.w, exp: expiresAt },
    cfg.secret,
  );
  return json(200, { token, expiresAt, address: payload.w });
}

function verifySession(authHeader: string | null, secret: string): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyPayload<SessionPayload>(token, secret);
  if (!payload || payload.t !== "s" || !ADDRESS_RE.test(payload.w)) return null;
  return payload.w;
}

function reserve(
  key: string,
  capacity: number,
  cost: number,
  accessUntilMs: number,
) {
  const now = Date.now();
  const existing = (usageMap.get(key) || []).filter((e) => e.recoverAt > now);
  const total = now < accessUntilMs ? capacity : 0;
  const used = existing.reduce((sum, e) => sum + e.cost, 0);
  let available = Math.max(0, total - used);
  const code = !cost ? 200 : !total ? 402 : available < cost ? 429 : 200;
  const recovery = [...existing].sort((a, b) => a.recoverAt - b.recoverAt);
  if (cost && code === 200) {
    const entry = { cost, recoverAt: now + RECOVERY_MS };
    recovery.push(entry);
    available -= cost;
  }
  if (recovery.length) usageMap.set(key, recovery);
  else usageMap.delete(key);
  return { code, capacity: total, available, recovery };
}

export async function handleProtected(
  req: Request,
  route: ProtectedRoute,
  cost: number,
) {
  let cfg: ReturnType<typeof config>;
  try {
    cfg = config();
  } catch {
    return json(503, { error: "Chain or storage unavailable" });
  }
  const address = verifySession(req.headers.get("authorization"), cfg.secret);
  if (!address) {
    return json(401, { error: "Authentication required" });
  }
  try {
    const block = await cfg.client.getBlock({ blockTag: "latest" });
    if (block.number == null) {
      throw Error("Missing block number");
    }
    const [amount, start, end, unlock] = (await cfg.client.readContract({
      address: cfg.contractAddress,
      abi: cfg.abi,
      functionName: "getBond",
      args: [address as Address],
      blockNumber: block.number,
    })) as readonly [bigint, bigint, bigint, bigint];
    const units = Number(amount / UNIT);
    if (
      !Number.isSafeInteger(units) ||
      (amount > 0n && (end !== start + 45n || unlock !== start + 60n))
    ) {
      throw Error("Invalid bond");
    }
    const bond = {
      amountWei: String(amount),
      units: block.timestamp < end ? units : 0,
      depositedAt: Number(start),
      accessUntil: Number(end),
      unlockAt: Number(unlock),
      blockNumber: String(block.number),
    };
    const key = [cfg.contractAddress, address, bond.depositedAt].join(":");
    const { code, ...quota } = reserve(
      key,
      bond.units,
      cost,
      bond.accessUntil * 1000,
    );
    const info = {
      address,
      contract: cfg.contractAddress,
      ...bond,
      ...quota,
      cost,
    };
    if (code !== 200) {
      return json(code, {
        ...info,
        error:
          code === 402 ? "No active collateral" : "Insufficient capacity",
      });
    }
    if (!cost) {
      return json(200, info);
    }
    const params = { address: address as Address, blockNumber: block.number };
    const [balance, transactionCount, codeBytes] = await Promise.all([
      cfg.client.getBalance(params),
      route === "balance"
        ? Promise.resolve(undefined)
        : cfg.client.getTransactionCount(params),
      route === "report"
        ? cfg.client.getCode(params)
        : Promise.resolve(undefined),
    ]);
    return json(200, {
      ...info,
      balanceWei: String(balance),
      balanceMON: formatEther(balance),
      transactionCount,
      isContract:
        route === "report" ? Boolean(codeBytes && codeBytes !== "0x") : undefined,
    });
  } catch {
    return json(503, { error: "Chain or storage unavailable" });
  }
}
