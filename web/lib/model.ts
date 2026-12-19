export const unit = 10n ** 16n;
export type Bond = {
  amount: bigint;
  start: number;
  accessUntil?: number;
  unlock: number;
};
export type Usage = { available?: number; recoverAt?: number };
export type Row = {
  name: string;
  capacity: number;
  accepted: number;
  rejected: number;
  errors: number;
};
export const endpoints = { balance: 1, profile: 2, report: 5 };
export type Endpoint = keyof typeof endpoints;
export const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
export function timing(b: Bond | undefined, now: number) {
  const left = b?.amount ? Math.max(0, b.unlock - now) : 0;
  const accessEnd = b?.accessUntil ?? (b ? b.start + 45 : 0);
  const access = b?.amount ? Math.max(0, accessEnd - now) : 0;
  return {
    left,
    access,
    capacity: b && access ? Number(b.amount / unit) : 0,
    withdrawable: !!b?.amount && !left,
  };
}
export function compare(amounts: bigint[]) {
  if (amounts.length < 3 || amounts.some((x) => x < unit))
    throw Error("Each wallet needs an active deposit.");
  const [base, ...parts] = amounts;
  if (parts.reduce((a, b) => a + b, 0n) !== base)
    throw Error("Total collateral must match across groups.");
  return [Number(base / unit), parts.reduce((a, b) => a + Number(b / unit), 0)];
}
export function count(r: Row, status: number) {
  if (status === 200) r.accepted++;
  else if (status === 402 || status === 429) r.rejected++;
  else r.errors++;
}
export function usage(
  body: Record<string, unknown>,
  now = Date.now(),
  headers?: Pick<Headers, "get">,
): Usage {
  const nested = body.quota ?? body.statusData ?? body.data;
  const d = (
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? nested
      : body
  ) as Record<string, unknown>;
  const rawAvail =
    d.available ??
    d.availableCapacity ??
    d.remaining ??
    d.remainingCapacity ??
    headers?.get("x-ratelimit-remaining");
  const parsedAvail =
    typeof rawAvail === "number"
      ? Number.isFinite(rawAvail)
        ? rawAvail
        : undefined
      : typeof rawAvail === "string" && rawAvail.trim() !== ""
        ? (() => {
            const n = Number(rawAvail.trim());
            return Number.isFinite(n) ? n : undefined;
          })()
        : undefined;
  const delay =
    d.retryAfterMs ??
    d.nextRecoveryMs ??
    (typeof d.retryAfter === "number" ? d.retryAfter * 1000 : undefined);
  const firstRecovery = Array.isArray(d.recovery)
    ? (d.recovery[0] as { recoverAt?: unknown } | undefined)?.recoverAt
    : undefined;
  const at = d.nextRecoveryAt ?? d.recoveryAt ?? firstRecovery;
  const stamp =
    typeof at === "string"
      ? Date.parse(at)
      : typeof at === "number"
        ? at < 1e12
          ? at * 1000
          : at
        : 0;
  let headerRecoverAt: number | undefined;
  const retryHeader = headers?.get("retry-after")?.trim();
  if (retryHeader) {
    const secs = Number(retryHeader);
    if (Number.isFinite(secs) && secs >= 0) {
      headerRecoverAt = now + secs * 1000;
    } else {
      const parsedDate = Date.parse(retryHeader);
      if (Number.isFinite(parsedDate)) headerRecoverAt = parsedDate;
    }
  }
  const recoverAt =
    (stamp && Number.isFinite(stamp) ? stamp : 0) ||
    (typeof delay === "number" && Number.isFinite(delay)
      ? now + delay
      : undefined) ||
    headerRecoverAt;
  return {
    available: parsedAvail,
    recoverAt,
  };
}
