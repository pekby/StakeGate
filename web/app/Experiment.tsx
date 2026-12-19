import { useState } from "react";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import {
  Settings2,
  RotateCcw,
  X,
  LoaderCircle,
  ArrowRight,
} from "lucide-react";
import Collateral from "./Collateral";
import { formatEther, isAddress, type Address } from "viem";
import { chainCaps, readBonds } from "../lib/chain";
import { compare, count, type Row } from "../lib/model.ts";
import { query } from "../lib/api.ts";

export default function Experiment({
  sessions,
  account,
}: {
  sessions: Map<string, string>;
  account?: Address;
}) {
  const [n, setN] = useState(10),
    [open, setOpen] = useState(false),
    [running, setRunning] = useState(false);
  const [addresses, edit] = useState(
    process.env.NEXT_PUBLIC_EXPERIMENT_WALLETS || "",
  );
  const [rows, show] = useState<Row[]>([]),
    [note, tell] = useState(""),
    [budget, setBudget] = useState("0.10");
  function reset() {
    show([]);
    tell("");
    setBudget("0.10");
  }
  async function run() {
    reset();
    setRunning(true);
    try {
      const ids = (
        addresses.trim()
          ? addresses.trim().split(/[\s,]+/)
          : [
              ...(account ? [account] : []),
              ...Array.from(sessions.keys()).filter(
                (a) => a !== account?.toLowerCase(),
              ),
            ]
      ).map((x) => x.toLowerCase());
      if (
        ids.length !== n + 1 ||
        new Set(ids).size !== ids.length ||
        !ids.every((a) => isAddress(a))
      ) {
        setOpen(true);
        throw Error(
          "Enter one reference address and " +
            n +
            " distinct split addresses. No private keys.",
        );
      }
      const list = ids as Address[];
      const { bonds, block, now } = await readBonds(list);
      const expected = compare(bonds.map((b) => b.amount));
      const caps = await chainCaps(list, block);
      if (
        !caps.every((c) => c > 0) ||
        bonds.some((b) => now >= (b.accessUntil ?? b.start + 45))
      )
        throw Error("All deposits must be in their 45-second access window.");
      if (
        expected[0] !== caps[0] ||
        expected[1] !== caps.slice(1).reduce((s, c) => s + c, 0)
      )
        throw Error("Unexpected on-chain capacity. Check the contract.");
      setBudget(formatEther(bonds[0].amount));
      setOpen(false);
      const results = expected.map((capacity, i) => ({
        name: i ? n + " wallets" : "1 wallet",
        capacity,
        accepted: 0,
        rejected: 0,
        errors: 0,
      }));
      const publish = () => show(results.map((r) => ({ ...r })));
      publish();
      const tokens = list.map((a) => sessions.get(a));
      if (!tokens.every(Boolean)) {
        tell(
          "On-chain capacity at block " +
            block +
            ". Sign in all wallets to include live API requests.",
        );
        return;
      }
      if (bonds.some((b) => (b.accessUntil ?? b.start + 45) - now < 15)) {
        tell(
          "Capacity verified. Start with at least 15s of access left for live requests.",
        );
        return;
      }
      const burst = Math.min(30, Math.max(16, expected[0] + 6));
      const start = Date.now();
      await Promise.all(
        results.map(async (row, group) => {
          let next = 0;
          let failed = false;
          const worker = async () => {
            while (!failed) {
              const i = next++;
              if (i >= burst || Date.now() - start >= 14500) break;
              const j = group ? 1 + (i % n) : 0;
              try {
                const res = await query("balance", list[j], tokens[j]!);
                count(row, res.status);
              } catch {
                row.errors++;
                failed = true;
                publish();
                break;
              }
              publish();
            }
          };
          await Promise.all(Array.from({ length: Math.min(4, burst) }, worker));
        }),
      );
      tell(
        "Measured at block " +
          block +
          " · " +
          ((Date.now() - start) / 1000).toFixed(1) +
          "s · " +
          results.reduce((s, r) => s + r.errors, 0) +
          " errors. Counts reflect current quota.",
      );
    } catch (e) {
      tell(e instanceof Error ? e.message : "Experiment unavailable.");
    } finally {
      setRunning(false);
    }
  }

  const entered = (
    addresses.trim()
      ? addresses.trim().split(/[\s,]+/)
      : [
          ...(account ? [account] : []),
          ...Array.from(sessions.keys()).filter(
            (a) => a !== account?.toLowerCase(),
          ),
        ]
  )
    .map((x) => x.toLowerCase())
    .filter((a) => isAddress(a));
  const uniqueEntered = Array.from(new Set(entered));
  const signedInCount = uniqueEntered.filter((a) => sessions.has(a)).length;
  const measured = rows.length > 0;
  const dataReady = rows.some((r) => r.accepted + r.rejected > 0);
  return (
    <section className="panel experiment" aria-labelledby="splitHeading">
      <div className="panelTitle">
        <h2 id="splitHeading">Wallet split test</h2>
        <button
          className="utility"
          disabled={running}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            tell("");
          }}
        >
          {open ? <X size={15} /> : <Settings2 size={15} />}
          {open ? "Close" : "Wallets"}
        </button>
      </div>
      <p className="intro">
        Does dividing the same deposit across more wallets increase capacity?
      </p>
      <div className="setSplit">
        <span>Split across</span>
        <div role="group" aria-label="Number of split wallets">
          {[2, 5, 10].map((x) => (
            <button
              key={x}
              disabled={running}
              aria-pressed={n === x}
              onClick={() => {
                setN(x);
                reset();
              }}
            >
              {x}
              <span> wallets</span>
            </button>
          ))}
        </div>
      </div>
      {open ? (
        <label className="addresses">
          <b>Wallet addresses</b>Enter the reference address first, then {n}{" "}
          split addresses. Use one per line.
          <span>
            Signed in: {signedInCount} / {n + 1}
          </span>
          <textarea
            spellCheck={false}
            autoComplete="off"
            placeholder="0x…"
            value={addresses}
            onChange={(e) => {
              edit(e.target.value);
              reset();
            }}
          />
        </label>
      ) : measured ? (
        <div className="measured">
          <div className="liveLabel">
            On-chain capacity · {budget} MON per side
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical">
                <XAxis
                  type="number"
                  allowDecimals={false}
                  stroke="#9090a2"
                  fontSize={12}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={76}
                  stroke="#b9b6cd"
                  fontSize={12}
                />
                <Tooltip
                  cursor={{ fill: "#201a33" }}
                  contentStyle={{
                    background: "#151320",
                    border: "1px solid #413956",
                  }}
                />
                <Bar
                  name="Capacity"
                  dataKey="capacity"
                  fill="#B4A3FF"
                  radius={4}
                />
                <Bar
                  hide={!dataReady}
                  name="Accepted"
                  dataKey="accepted"
                  fill="#62DBB2"
                  radius={4}
                />
                <Bar
                  hide={!dataReady}
                  name="Rejected"
                  dataKey="rejected"
                  fill="#FF8490"
                  radius={4}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table>
            <thead>
              <tr>
                <th>Distribution</th>
                <th>Capacity</th>
                <th>Accepted</th>
                <th>Rejected</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.capacity}</td>
                  <td className="good">
                    {r.accepted + r.rejected ? r.accepted : "—"}
                  </td>
                  <td className="bad">
                    {r.accepted + r.rejected ? r.rejected : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="figure">
          <div className="figLabel">
            <span>Example</span>
            <span>{budget} MON per side</span>
          </div>
          <div className="art">
            <Collateral n={n} />
          </div>
          <div className="sides">
            {[1, n].map((x) => (
              <div key={x}>
                <b>
                  {x} {x === 1 ? "wallet" : "wallets"}
                </b>
                <span>
                  {x} × {(Number(budget) / x).toFixed(2)} MON
                </span>
                <strong>
                  {Math.floor(Math.round(Number(budget) * 100) / x) * x} units
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}
      {note && <small role="status">{note}</small>}
      <div className="experimentFooter">
        <span>
          {measured
            ? "Verified on Monad Testnet"
            : open
              ? "Public addresses only"
              : "Use funded wallets for live results."}
        </span>
        <button className="testBtn" disabled={running} onClick={run}>
          {running ? (
            <>
              <LoaderCircle className="spin" size={16} />
              Measuring…
            </>
          ) : measured ? (
            <>
              <RotateCcw size={15} />
              Run again
            </>
          ) : (
            <>
              Run experiment <ArrowRight size={17} />
            </>
          )}
        </button>
      </div>
    </section>
  );
}
