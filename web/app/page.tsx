"use client";
import { useEffect, useRef, useState } from "react";
import { formatEther, parseEther, type Address, type Hash } from "viem";
import {
  Wallet,
  ArrowUpRight,
  Activity,
  ShieldX,
  Layers,
  Coins,
  Terminal,
  Clock3,
  ArrowDownToLine,
  ArrowUpFromLine,
  Send,
  History,
  Unplug,
  LogOut,
  Copy,
  RefreshCw,
  Check,
  Link2,
} from "lucide-react";
import {
  connect,
  contract,
  explorer,
  injected,
  readBonds,
  receipt,
  transact,
  sign,
} from "../lib/chain";
import {
  short,
  timing,
  endpoints,
  type Endpoint,
  type Bond,
  type Usage,
} from "../lib/model.ts";
import { call, login, query } from "../lib/api.ts";
import Experiment from "./Experiment";

type Tx = {
  kind: string;
  hash: Hash;
  amount: string;
  state: string;
  who: Address;
  time: string;
};
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
const errorText = (e: unknown) =>
  String(
    (e as { shortMessage?: string })?.shortMessage ||
      (e instanceof Error ? e.message : "Action failed."),
  ).slice(0, 230);
const tone = ["purple", "blue", "mint", "coral"];
function Ornament({ index }: { index: number }) {
  return (
    <svg className="orn" viewBox="0 0 110 78" aria-hidden="true">
      {Array.from({ length: 13 }, (_, j) => {
        const y = 10 + 4 * j;
        return (
          <path
            key={j}
            stroke="currentColor"
            opacity={0.25 + 0.045 * j}
            fill="none"
            d={
              index === 0
                ? `M6 ${y + 8} Q17 ${y + 22} 47 ${y} T111 ${y - 8}`
                : index === 1
                  ? `M5 ${y + 5} L39 ${y - 7} L70 ${y + 6} L110 ${y - 10}`
                  : index === 2
                    ? `M0 ${y + 9} Q25 ${y - 10} 48 ${y + 3} T110 ${y - 9}`
                    : `M1 ${y - 6} C50 ${y - 12} 50 ${y + 23} 110 ${y + 3}`
            }
          />
        );
      })}
    </svg>
  );
}
export default function Home() {
  const [account, setAccount] = useState<Address>(),
    [bond, setBond] = useState<Bond>(),
    [quota, setQuota] = useState<Usage>({});
  const sessions = useRef(new Map<string, string>()),
    [token, setToken] = useState(""),
    [now, setNow] = useState(0),
    [offset, setOffset] = useState(0);
  const active = useRef<Address | undefined>(undefined);
  const [amount, setAmount] = useState("0.10"),
    [endpoint, setEndpoint] = useState<Endpoint>("balance");
  const [busy, setBusy] = useState(""),
    [sending, setSending] = useState(false),
    [msg, notice] = useState(""),
    [error, setError] = useState(""),
    [api, setApi] = useState("Not signed in");
  const [counts, setCounts] = useState([0, 0]),
    [response, setResponse] = useState(""),
    [code, setCode] = useState(0),
    [history, setHistory] = useState<Tx[]>([]);
  const [copied, copy] = useState(false),
    [tick, refresh] = useState(0);
  function change(a?: Address) {
    active.current = a;
    setAccount(a);
    setBond(undefined);
    setQuota({});
    setResponse("");
    setCode(0);
    setCounts([0, 0]);
    notice("");
    setError("");
    const t = sessions.current.get(a?.toLowerCase() || "") || "";
    setToken(t);
    setApi(t ? "Checking" : "Not signed in");
  }
  useEffect(() => {
    try {
      const saved: Tx[] = JSON.parse(
        localStorage.getItem("sg:10143:" + contract) || "[]",
      );
      if (Array.isArray(saved))
        setHistory(
          saved.filter(
            (t) =>
              /^0x[0-9a-f]{64}$/i.test(t?.hash) &&
              /^0x[0-9a-f]{40}$/i.test(t?.who),
          ),
        );
    } catch {}
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    const p = injected();
    const reset = () => {
      sessions.current.clear();
      change();
    };
    const switched = (a: string[]) => {
      if (!a.length) sessions.current.clear();
      change(a[0] as Address | undefined);
    };
    p?.on?.("accountsChanged", switched);
    p?.on?.("chainChanged", reset);
    return () => {
      clearInterval(id);
      p?.removeListener?.("accountsChanged", switched);
      p?.removeListener?.("chainChanged", reset);
    };
  }, []);
  useEffect(() => {
    if (!contract || !account) return;
    let done = false,
      timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const r = await readBonds([account!]);
        if (!done) {
          setBond(r.bonds[0]);
          setOffset(r.now * 1000 - Date.now());
          setError("");
        }
      } catch (e) {
        if (!done) setError(errorText(e));
      }
      if (!done) timer = setTimeout(update, 4000);
    }
    update();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [account, tick]);
  function expire(a: Address) {
    sessions.current.delete(a.toLowerCase());
    setToken("");
    setQuota({});
    setApi("Session expired");
  }
  useEffect(() => {
    if (!account || !token) return;
    let done = false,
      timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const r = await call("status", token);
        if (done) return;
        if (r.status === 401) {
          expire(account!);
          return;
        }
        setApi(
          r.status === 200 || r.status === 402 || r.status === 429
            ? "Connected"
            : "HTTP " + r.status,
        );
        setQuota(r.quota);
      } catch {
        if (!done) {
          setApi("Gateway offline");
          setQuota({});
        }
      }
      if (!done) timer = setTimeout(update, 1800);
    }
    update();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [account, token, tick]);
  const { capacity, left, access, withdrawable } = timing(
    bond,
    Math.floor((now + offset) / 1000),
  );
  const remaining = error
    ? undefined
    : capacity
      ? quota.available
      : bond
        ? 0
        : undefined;
  const recovery = access ? seconds((quota.recoverAt || 0) - now) : 0;
  const locked = bond ? formatEther(bond.amount) : "—";
  const metrics = [
    ["Locked MON", locked, Coins],
    ["Available capacity", remaining ?? "—", Layers],
    ["Successful requests", counts[0], Activity],
    ["Rejected requests", counts[1], ShieldX],
  ] as const;
  async function connectWallet() {
    setBusy("connect");
    notice("");
    try {
      change(await connect());
    } catch (e) {
      notice(errorText(e));
    } finally {
      setBusy("");
    }
  }
  async function authorize() {
    if (!account) return;
    setSending(true);
    notice("");
    try {
      const t = await login(account, (m) => sign(account, m));
      if (active.current !== account) return;
      sessions.current.set(account.toLowerCase(), t);
      setToken(t);
      setApi("Checking");
    } catch (e) {
      notice(errorText(e));
      setApi("Sign-in failed");
    } finally {
      setSending(false);
    }
  }
  async function send() {
    if (!account || !token) return;
    setSending(true);
    setCode(0);
    setResponse("");
    notice("");
    try {
      const r = await query(endpoint, account, token);
      if (active.current !== account) return;
      setCode(r.status);
      setResponse(JSON.stringify(r.body, null, 2));
      setQuota(r.quota);
      if (r.status === 401) expire(account);
      setCounts(([a, b]) => [
        a + Number(r.status === 200),
        b + Number([402, 429].includes(r.status)),
      ]);
      refresh((i) => i + 1);
    } catch (e) {
      setResponse(errorText(e));
      setApi("Gateway offline");
    } finally {
      setSending(false);
    }
  }
  function record(t: Tx) {
    setHistory((list) => {
      const next = [t, ...list.filter((x) => x.hash !== t.hash)].slice(0, 25);
      try {
        localStorage.setItem("sg:10143:" + contract, JSON.stringify(next));
      } catch {}
      return next;
    });
  }
  async function transfer(kind: "deposit" | "withdraw") {
    if (!account) return;
    setBusy(kind);
    notice("");
    try {
      const hash = await transact(account, kind, parseEther(amount));
      const entry = {
        hash,
        kind,
        amount: kind === "deposit" ? amount : locked,
        who: account,
        state: "Pending",
        time: new Date().toLocaleTimeString("en-GB"),
      };
      record(entry);
      let r;
      try {
        r = await receipt(hash);
      } catch (e) {
        record({ ...entry, state: "Check explorer" });
        throw e;
      }
      record({
        ...entry,
        state:
          r.transactionHash !== hash
            ? "Replaced · check explorer"
            : r.status === "success"
              ? "Confirmed"
              : "Reverted",
      });
      if (r.status !== "success")
        notice("Transaction reverted. Check the explorer.");
      setQuota({});
      refresh((i) => i + 1);
    } catch (e) {
      notice(errorText(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <main>
      <header>
        <div className="wrap flex items-center">
          <div className="logo">
            <svg width="36" height="40" viewBox="0 0 36 40" aria-hidden="true">
              <path
                fill="#a88cff"
                d="M1 31V11L18 2L35 11V31L28 35V15L18 10L8 15V35Z"
              />
              <path fill="#8358ff" d="M13 37V19L18 16L23 19V37L18 40Z" />
            </svg>
            StakeGate
          </div>
          <span className="tag">More wallets don’t mean more access.</span>
          <div className="network">
            <i />
            Monad Testnet
          </div>
          <button
            className="primary wallet"
            disabled={!!busy}
            onClick={
              account
                ? () => {
                    sessions.current.clear();
                    change();
                  }
                : connectWallet
            }
            title={account ? "Disconnect wallet" : "Connect wallet"}
          >
            <Wallet size={18} />
            {account
              ? short(account)
              : busy === "connect"
                ? "Connecting…"
                : "Connect wallet"}
            {account && <LogOut size={15} />}
          </button>
        </div>
      </header>
      <div className="wrap body">
        <div className="metrics">
          {metrics.map(([label, value, Icon], i) => (
            <article key={label} className={tone[i]}>
              <div>
                <Icon size={17} />
                {label}
              </div>
              <strong>
                {value}
                {i === 1 && bond && <em> / {capacity}</em>}
              </strong>
              <Ornament index={i} />
            </article>
          ))}
        </div>
        {(msg || error) && (
          <aside role="alert">
            {msg || error}
            <button
              onClick={() => {
                notice("");
                setError("");
                refresh((i) => i + 1);
              }}
            >
              Dismiss
            </button>
          </aside>
        )}
        <div className="panels">
          <section className="panel play">
            <div className="panelTitle">
              <Terminal />
              API playground
              <button
                className="textBtn"
                disabled={!account || sending || !!token}
                onClick={authorize}
              >
                <i className={api === "Connected" ? "green" : ""} />
                {!account ? "Disconnected" : token ? api : "Sign in to API"}
              </button>
            </div>
            <div className="lineLabel">
              Collateral{" "}
              <span>
                {bond?.amount
                  ? access
                    ? "Access · " + access + "s"
                    : "Access ended"
                  : "0.01 MON per unit"}
              </span>
            </div>
            <div className="controls">
              <select
                value={bond?.amount ? locked : amount}
                aria-label="Deposit amount in MON"
                disabled={!!bond?.amount || !!busy}
                onChange={(e) => setAmount(e.target.value)}
              >
                {(bond?.amount
                  ? [locked]
                  : ["0.01", "0.02", "0.05", "0.10", "0.20", "0.50", "1"]
                ).map((a) => (
                  <option key={a} value={a}>
                    {a} MON
                  </option>
                ))}
              </select>
              <button
                className="primary"
                disabled={
                  !!busy || !!bond?.amount || !!(account && contract && !bond)
                }
                onClick={!account ? connectWallet : () => transfer("deposit")}
              >
                <ArrowDownToLine size={17} />
                {busy === "deposit"
                  ? "Depositing…"
                  : bond?.amount
                    ? "Deposited"
                    : "Deposit MON"}
              </button>
              <button
                disabled={!withdrawable || !!busy}
                onClick={() => transfer("withdraw")}
              >
                <ArrowUpFromLine size={16} />
                {busy === "withdraw"
                  ? "Withdrawing…"
                  : left
                    ? "Withdraw · " + left + "s"
                    : "Withdraw"}
              </button>
            </div>
            <div className="lineLabel">
              Capacity{" "}
              <span>
                <Clock3 size={14} />
                {recovery
                  ? "Next recovery in " + recovery + "s"
                  : "15s recovery"}
              </span>
            </div>
            <div className="meter" title="Available capacity">
              {Array.from({ length: Math.min(capacity || 20, 40) }, (_, i) => (
                <i
                  key={i}
                  className={
                    capacity &&
                    remaining !== undefined &&
                    i < (remaining / capacity) * Math.min(capacity, 40)
                      ? "on"
                      : ""
                  }
                />
              ))}
            </div>
            <div className="lineLabel">
              Endpoint{" "}
              <span>
                {endpoints[endpoint]}{" "}
                {endpoints[endpoint] === 1 ? "unit" : "units"} per request
              </span>
            </div>
            <div className="controls">
              <label className="endpoint">
                <b>GET</b>
                <select
                  aria-label="API endpoint"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value as Endpoint)}
                >
                  {Object.keys(endpoints).map((k) => (
                    <option key={k} value={k}>
                      /api/{k}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="primary"
                disabled={sending}
                onClick={!account ? connectWallet : !token ? authorize : send}
              >
                <Send size={16} />
                {sending
                  ? "Waiting…"
                  : account && !token
                    ? "Sign in to API"
                    : "Send request"}
              </button>
            </div>
            <div className="console">
              <div>
                <span>Response</span>
                {code ? (
                  <b className={code === 200 ? "good" : "bad"}>
                    {code}{" "}
                    {
                      (
                        {
                          200: "OK",
                          401: "Unauthorized",
                          402: "Bond required",
                          429: "Quota exhausted",
                        } as Record<number, string>
                      )[code]
                    }
                  </b>
                ) : (
                  <span>{sending ? "Waiting" : "Idle"}</span>
                )}
              </div>
              {response ? (
                <pre>{response}</pre>
              ) : (
                <div className="empty">
                  <Unplug size={18} />
                  {!account
                    ? "Connect your wallet to send a request."
                    : !token
                      ? "Sign a challenge to access the API."
                      : "Send a request to view its response."}
                </div>
              )}
            </div>
          </section>
          <Experiment sessions={sessions.current} account={account} />
        </div>
        <section className="panel history">
          <div className="panelTitle">
            <History />
            Transaction history
            <span className="contract">
              <Link2 size={15} />
              {contract ? (
                <>
                  <a
                    href={explorer + "/address/" + contract}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Contract {short(contract)} <ArrowUpRight size={14} />
                  </a>
                  <button
                    aria-label="Copy contract"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(contract!);
                        copy(true);
                        setTimeout(() => copy(false), 1500);
                      } catch {
                        notice(
                          "Clipboard unavailable. Open the contract link.",
                        );
                      }
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </>
              ) : (
                "Contract not configured"
              )}
            </span>
          </div>
          <div className="log">
            {!history.length ? (
              <div className="empty">
                <RefreshCw size={16} />
                Deposits and withdrawals will appear here.
              </div>
            ) : (
              history.map((t) => (
                <div key={t.hash} className="tx">
                  <span>{t.time}</span>
                  <b>{t.kind}</b>
                  <span>{t.amount} MON</span>
                  <span>{short(t.who)}</span>
                  <span
                    className={
                      t.state === "Confirmed"
                        ? "good"
                        : t.state === "Reverted"
                          ? "bad"
                          : ""
                    }
                  >
                    {t.state}
                  </span>
                  <a
                    href={explorer + "/tx/" + t.hash}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {short(t.hash)} <ArrowUpRight size={15} />
                  </a>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
