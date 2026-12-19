"use client";
import { useEffect, useRef, useState } from "react";
import { formatEther, parseEther, type Address, type Hash } from "viem";
import {
  Wallet,
  ArrowUpRight,
  Clock3,
  ArrowUpFromLine,
  Send,
  History,
  LogOut,
  Copy,
  Check,
  Link2,
  BookOpen,
  X,
  ChevronDown,
  ArrowDown,
  ShieldCheck,
  LockKeyhole,
  Layers,
  CircleCheck,
  CircleX,
  Code2,
  GitFork,
} from "lucide-react";
import { Mark } from "./Collateral";
import {
  chain,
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
    [bondTick, refreshBond] = useState(0),
    [statusTick, refreshStatus] = useState(0);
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
        localStorage.getItem("sg:" + chain.id + ":" + contract) || "[]",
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
    const reset = (chainIdHex?: string) => {
      if (chainIdHex && Number(chainIdHex) === chain.id) return;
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
  }, [account, bondTick]);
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
  }, [account, token, statusTick]);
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
  const [panel, setPanel] = useState<"play" | "split">("play");
  const [view, setView] = useState<"request" | "response">("request");
  const [copyState, setCopy] = useState("");
  const help = useRef<HTMLDialogElement>(null);
  const planned = Math.round(Number(amount) * 100);
  const units = bond?.amount ? capacity : planned;
  const request =
    "GET /api/" +
    endpoint +
    "?address=" +
    (account || "<wallet>") +
    " HTTP/1.1";
  const authLine = "Authorization: Bearer <token>";
  const metrics = [
    ["Locked", bond ? locked : "—", LockKeyhole],
    ["Available capacity", remaining ?? "—", Layers],
    ["Accepted requests", counts[0], CircleCheck],
    ["Rejected requests", counts[1], CircleX],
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
    setView("response");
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
      if (r.quota.available !== undefined) {
        setQuota({
          available: r.quota.available,
          recoverAt: r.quota.recoverAt,
        });
      } else if (r.quota.recoverAt !== undefined) {
        setQuota((prev) => ({
          ...prev,
          recoverAt: r.quota.recoverAt,
        }));
      }
      if (r.status === 401) expire(account);
      else if (r.status === 200 || r.status === 402 || r.status === 429)
        setApi("Connected");
      else setApi("HTTP " + r.status);
      setCounts(([a, b]) => [
        a + Number(r.status === 200),
        b + Number([402, 429].includes(r.status)),
      ]);
      refreshStatus((i) => i + 1);
    } catch (e) {
      setResponse(errorText(e));
      setApi("Gateway offline");
    } finally {
      setSending(false);
    }
  }
  function record(t: Tx, replaceHash?: Hash) {
    setHistory((list) => {
      const next = [
        t,
        ...list.filter(
          (x) => x.hash !== t.hash && (!replaceHash || x.hash !== replaceHash),
        ),
      ].slice(0, 25);
      try {
        localStorage.setItem(
          "sg:" + chain.id + ":" + contract,
          JSON.stringify(next),
        );
      } catch {}
      return next;
    });
  }
  async function transfer(kind: "deposit" | "withdraw") {
    if (!account) return;
    setBusy(kind);
    notice("");
    try {
      const hash = await transact(
        account,
        kind,
        kind === "deposit" ? parseEther(amount) : undefined,
      );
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
      const replaced = r.transactionHash !== hash;
      record(
        {
          ...entry,
          hash: replaced ? r.transactionHash : hash,
          state: replaced
            ? "Replaced · check explorer"
            : r.status === "success"
              ? "Confirmed"
              : "Reverted",
        },
        replaced ? hash : undefined,
      );
      if (r.status !== "success")
        notice("Transaction reverted. Check the explorer.");
      setQuota({});
      refreshBond((i) => i + 1);
      refreshStatus((i) => i + 1);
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
          <h1 className="logo">
            <Mark />
            StakeGate
          </h1>
          <span className="tag">More wallets don’t mean more access.</span>
          <button
            className="guide"
            onClick={() => help.current?.showModal()}
            aria-label="How it works"
          >
            <BookOpen size={16} />
            <span>How it works</span>
          </button>
          <div className="network">
            <span className="monad" aria-hidden="true" />
            Monad <span>Testnet</span>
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
            <Wallet size={17} />
            {account
              ? short(account)
              : busy === "connect"
                ? "Connecting…"
                : "Connect wallet"}
            {account && <LogOut size={14} />}
          </button>
        </div>
      </header>
      <dialog ref={help} aria-labelledby="guideTitle">
        <div className="panelTitle">
          <h2 id="guideTitle">How it works</h2>
          <button
            className="icon"
            aria-label="Close guide"
            onClick={() => help.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <dl>
          {[
            [
              "Connect & sign in",
              "Use an injected wallet on Monad Testnet. Sign the API challenge to request data. Requests without a deposit return HTTP 402.",
            ],
            [
              "Lock MON for 60 seconds",
              "Each full 0.01 MON unlocks one capacity unit. You can send requests for the first 45 seconds.",
            ],
            [
              "Use your capacity",
              "Balance costs 1 unit, profile 2 and report 5. Each unit recovers 15 seconds after use. Insufficient capacity returns HTTP 429.",
            ],
            [
              "Withdraw from the contract",
              "After 60 seconds you can withdraw the deposit directly, even if the API is offline. Network gas fees apply.",
            ],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </dialog>
      <div className="wrap body">
        <div className="metrics">
          {metrics.map(([label, value, Icon], i) => (
            <div key={label}>
              <span>
                <Icon size={16} />
                {label}
              </span>
              <strong title={String(value)}>
                {value}
                {i === 0 && <em> MON</em>}
                {i === 1 && <em>{bond ? " / " + capacity : " units"}</em>}
              </strong>
            </div>
          ))}
        </div>
        {(msg || error) && (
          <aside role="alert">
            <span>{msg || error}</span>
            <button
              className="icon"
              aria-label="Dismiss"
              onClick={() => {
                notice("");
                setError("");
                refreshBond((i) => i + 1);
                refreshStatus((i) => i + 1);
              }}
            >
              <X size={17} />
            </button>
          </aside>
        )}
        <nav aria-label="Workspace">
          <button
            onClick={() => setPanel("play")}
            aria-pressed={panel === "play"}
          >
            <Code2 size={17} />
            API playground
          </button>
          <button
            onClick={() => setPanel("split")}
            aria-pressed={panel === "split"}
          >
            <GitFork size={16} />
            Wallet split test
          </button>
        </nav>
        <div className="panels" data-panel={panel}>
          <section className="panel play" aria-labelledby="playHeading">
            <div className="panelTitle">
              <h2 id="playHeading">API playground</h2>
              <button
                className="status"
                disabled={!account || sending}
                title={
                  token
                    ? "Check capacity (/api/status)"
                    : account
                      ? "Sign in to API"
                      : undefined
                }
                onClick={() => {
                  if (token) {
                    refreshStatus((i) => i + 1);
                    refreshBond((i) => i + 1);
                  } else {
                    authorize();
                  }
                }}
              >
                <i
                  className={
                    api === "Connected"
                      ? "green"
                      : api === "Gateway offline" ||
                          api === "Sign-in failed" ||
                          api === "Session expired"
                        ? "red"
                        : ""
                  }
                />
                {!account
                  ? "Wallet disconnected"
                  : token
                    ? api
                    : "Sign in to API"}
              </button>
            </div>
            <div className="lineLabel">
              <label htmlFor="amount">Collateral</label>
              <span>
                {bond?.amount
                  ? api === "Gateway offline"
                    ? withdrawable
                      ? "Gateway offline · direct withdrawal ready"
                      : "Gateway offline · unlocks in " + left + "s"
                    : access
                      ? "Access ends in " + access + "s"
                      : "Access ended"
                  : "0.01 MON per unit"}
              </span>
            </div>
            <div className="controls deposit">
              <div className="field">
                <span className="monad" />
                <select
                  id="amount"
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
                <ChevronDown size={16} />
              </div>
              <button
                className={account && !bond?.amount ? "primary" : "secondary"}
                disabled={
                  !!busy || !!bond?.amount || !!(account && contract && !bond)
                }
                onClick={!account ? connectWallet : () => transfer("deposit")}
              >
                <ArrowDown size={16} />
                {busy === "deposit"
                  ? "Depositing…"
                  : bond?.amount
                    ? "Deposited"
                    : "Deposit MON"}
              </button>
              <button
                className={withdrawable ? "primary" : "secondary"}
                disabled={!withdrawable || !!busy}
                onClick={() => transfer("withdraw")}
              >
                <ArrowUpFromLine size={15} />
                {busy === "withdraw"
                  ? "Withdrawing…"
                  : left
                    ? "Withdraw · " + left + "s"
                    : "Withdraw"}
              </button>
            </div>
            <div className="cap">
              <div className="lineLabel">
                <span>
                  {bond?.amount ? "Available" : "Estimated capacity"}
                  <b>
                    {bond?.amount
                      ? (remaining ?? "—") + " / " + capacity
                      : planned}{" "}
                    {units === 1 ? "unit" : "units"}
                  </b>
                </span>
                <span>
                  <Clock3 size={14} />
                  {recovery ? "Next unit in " + recovery + "s" : "15s recovery"}
                </span>
              </div>
              <div
                className={"meter" + (!bond?.amount ? " estimate" : "")}
                aria-hidden="true"
              >
                {Array.from(
                  { length: Math.max(1, Math.min(40, units)) },
                  (_, i) => (
                    <i
                      key={i}
                      className={
                        !bond?.amount ||
                        (units > 0 &&
                          i < ((remaining ?? 0) / units) * Math.min(40, units))
                          ? "on"
                          : ""
                      }
                    />
                  ),
                )}
              </div>
            </div>
            <div className="lineLabel">
              <label htmlFor="endpoint">Endpoint</label>
              <span>
                {endpoints[endpoint]}{" "}
                {endpoints[endpoint] === 1 ? "unit" : "units"} per request
              </span>
            </div>
            <div className="controls query">
              <div className="field endpoint">
                <b>GET</b>
                <select
                  id="endpoint"
                  aria-label="API endpoint"
                  disabled={sending}
                  value={endpoint}
                  onChange={(e) => {
                    setEndpoint(e.target.value as Endpoint);
                    setResponse("");
                    setCode(0);
                    setView("request");
                  }}
                >
                  {Object.keys(endpoints).map((k) => (
                    <option key={k} value={k}>
                      /api/{k}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} />
              </div>
              <button
                className={account ? "primary" : "secondary"}
                disabled={sending || !!busy}
                onClick={!account ? connectWallet : !token ? authorize : send}
              >
                {account && !token ? (
                  <ShieldCheck size={17} />
                ) : (
                  <Send size={16} />
                )}
                {sending
                  ? "Waiting…"
                  : account && !token
                    ? "Sign in to API"
                    : "Send request"}
              </button>
            </div>
            <div className="console">
              <div className="tabs">
                <button
                  aria-pressed={view === "request"}
                  onClick={() => setView("request")}
                >
                  Request
                </button>
                <button
                  aria-pressed={view === "response"}
                  onClick={() => setView("response")}
                >
                  Response
                  {code > 0 && (
                    <b className={code === 200 ? "good" : "bad"}>{code}</b>
                  )}
                </button>
                {(view === "request" || response) && (
                  <button
                    className="icon"
                    aria-label="Copy displayed text"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          view === "request"
                            ? request + "\n" + authLine
                            : response,
                        );
                        setCopy("Copied");
                        setTimeout(() => setCopy(""), 1700);
                      } catch {
                        notice(
                          "Clipboard unavailable. Select the text to copy it.",
                        );
                      }
                    }}
                  >
                    {copyState || <Copy size={15} />}
                  </button>
                )}
              </div>
              {view === "request" ? (
                <pre className="request">
                  <span>
                    <i>1</i>
                    <b>GET</b> /api/{endpoint}
                    <em>?address=</em>
                    <u>{account || "<wallet>"}</u> HTTP/1.1
                  </span>
                  <span>
                    <i>2</i>
                    <em>Authorization:</em> Bearer <u>&lt;token&gt;</u>
                  </span>
                </pre>
              ) : (
                <pre role="status">
                  {response ||
                    (sending
                      ? "Waiting for the gateway…"
                      : !account
                        ? "Connect your wallet to send a request."
                        : !token
                          ? "Sign in to the API to send a request."
                          : "Send a request to see the response.")}
                </pre>
              )}
            </div>
          </section>
          <Experiment sessions={sessions.current} account={account} />
        </div>
        <section className="history">
          <div className="panelTitle">
            <History size={18} />
            <h2>Transaction history</h2>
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
              <div className="empty">No deposits or withdrawals yet.</div>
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
