import test from "node:test";
import assert from "node:assert/strict";
import { compare, unit, timing, usage, count } from "../lib/model.ts";
import { login, query } from "../lib/api.ts";
test("one vs 10 wallets, floors and mismatched totals", () => {
  assert.deepEqual(compare([10n * unit, ...Array(10).fill(unit)]), [10, 10]);
  assert.deepEqual(
    compare([3n * unit, (unit * 15n) / 10n, (unit * 15n) / 10n]),
    [3, 2],
  );
  assert.throws(() => compare([3n * unit, unit, unit]));
});
test("45 s access and 60 s withdrawal boundary", () => {
  const b = { amount: unit * 3n - 1n, start: 100, unlock: 160 };
  assert.equal(timing(b, 144).capacity, 2);
  assert.equal(timing(b, 145).capacity, 0);
  assert.equal(timing(b, 159).withdrawable, false);
  assert.equal(timing(b, 160).withdrawable, true);
  assert.equal(timing(undefined, 160).withdrawable, false);
});
test("recovering capacity and zero", () => {
  assert.deepEqual(
    usage({ quota: { available: 0, retryAfterMs: 15000 } }, 200),
    { available: 0, recoverAt: 15200 },
  );
});
test("exclude network errors and authentication failures from rejections", () => {
  const r = { accepted: 0, rejected: 0, errors: 0 };
  for (const code of [200, 401, 402, 429, 500]) count(r, code);
  assert.deepEqual(r, { accepted: 1, rejected: 2, errors: 2 });
});
test("signed challenge and bearer header", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, init });
    return Response.json(
      [{ message: "sign", nonce: 2 }, { token: "session" }, { available: 0 }][
        requests.length - 1
      ],
    );
  });
  const token = await login("wallet", async (msg) => msg + "ed");
  await query("profile", "wallet", token);
  assert.equal(JSON.parse(requests[1].init.body).signature, "signed");
  assert.equal(requests[2].init.headers.Authorization, "Bearer session");
  assert.match(requests[2].url, /profile\?address=wallet/);
});
test("4-field getBond accessUntil override and fallback", () => {
  const withAccessUntil = {
    amount: unit * 2n,
    start: 100,
    accessUntil: 130,
    unlock: 160,
  };
  assert.equal(timing(withAccessUntil, 129).access, 1);
  assert.equal(timing(withAccessUntil, 129).capacity, 2);
  assert.equal(timing(withAccessUntil, 130).access, 0);
  assert.equal(timing(withAccessUntil, 130).capacity, 0);
  assert.equal(timing(withAccessUntil, 159).withdrawable, false);
  assert.equal(timing(withAccessUntil, 160).withdrawable, true);
  const fallback = { amount: unit * 2n, start: 100, unlock: 160 };
  assert.equal(timing(fallback, 144).capacity, 2);
  assert.equal(timing(fallback, 145).capacity, 0);
});
test("usage parses HTTP headers, numeric strings, and empty bodies", () => {
  const headers = new Headers({
    "retry-after": "12",
    "x-ratelimit-remaining": "3",
  });
  assert.deepEqual(usage({}, 1000, headers), {
    available: 3,
    recoverAt: 13000,
  });
  assert.deepEqual(usage({ available: "7" }, 1000), {
    available: 7,
    recoverAt: undefined,
  });
  assert.deepEqual(usage({ balance: "1.25" }, 1000), {
    available: undefined,
    recoverAt: undefined,
  });
});
test("gateway challengeId login and recovery array with numeric capacity", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, init });
    return Response.json(
      [
        { challengeId: "cid-1", message: "sign me" },
        { token: "tok-1" },
        {
          capacity: 5,
          available: 0,
          recovery: [{ cost: 5, recoverAt: 1797681486000 }],
        },
      ][requests.length - 1],
    );
  });
  const token = await login("0xabc", async (msg) => "sig:" + msg);
  assert.equal(token, "tok-1");
  assert.equal(JSON.parse(requests[1].init.body).challengeId, "cid-1");
  const res = await query("report", "0xabc", token);
  assert.deepEqual(res.quota, { available: 0, recoverAt: 1797681486000 });
});
