export const unit = 10n ** 16n;
export type Bond = { amount: bigint; start: number; unlock: number };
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
  const access = b?.amount ? Math.max(0, b.start + 45 - now) : 0;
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
export function usage(body: Record<string, unknown>, now = Date.now()): Usage {
  const d = (body.quota ?? body.statusData ?? body) as Record<string, unknown>;
  const available = d.available ?? d.availableCapacity ?? d.remaining;
  const delay =
    d.retryAfterMs ??
    d.nextRecoveryMs ??
    (typeof d.retryAfter === "number" ? d.retryAfter * 1000 : undefined);
  const at = d.nextRecoveryAt ?? d.recoveryAt;
  const stamp =
    typeof at === "string"
      ? Date.parse(at)
      : typeof at === "number"
        ? at < 1e12
          ? at * 1000
          : at
        : 0;
  return {
    available: typeof available === "number" ? available : undefined,
    recoverAt: stamp || (typeof delay === "number" ? now + delay : undefined),
  };
}
