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
  FlaskConical,
  Play,
  Wallet,
  Layers,
  Check,
  ChevronDown,
} from "lucide-react";
import { formatEther, isAddress, type Address } from "viem";
import { chainCaps, readBonds } from "../lib/chain";
import { compare, count, type Row } from "../lib/model.ts";
import { query } from "../lib/api.ts";

function Split({ n }: { n: number }) {
  return (
    <svg
      className="flow"
      viewBox="0 0 550 164"
      role="img"
      aria-label={
        "One wallet compared with " + n + " wallets at equal total collateral"
      }
    >
      <defs>
        <linearGradient id="line">
          <stop stopColor="#7961e8" />
          <stop offset=".48" stopColor="#c2afff" />
          <stop offset="1" stopColor="#7456e4" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#824cff" stopOpacity=".4" />
          <stop offset="1" stopColor="#602ddb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tile" x2="1" y2="1">
          <stop stopColor="#aa90ff" />
          <stop offset=".55" stopColor="#8052ff" />
          <stop offset="1" stopColor="#4824c4" />
        </linearGradient>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".85" fill="#9077d9" opacity=".25" />
        </pattern>
      </defs>
      <rect width="550" height="164" fill="url(#dots)" />
      <ellipse cx="275" cy="82" rx="154" ry="86" fill="url(#halo)" />
      {[64, 49].map((r) => (
        <circle
          key={r}
          cx="275"
          cy="82"
          r={r}
          fill="none"
          stroke="#8561dd"
          strokeOpacity=".38"
          strokeDasharray={r === 64 ? "2 5" : "0"}
        />
      ))}
      {Array.from({ length: n }, (_, i) => {
        const y = 15 + (i * 134) / (n - 1),
          s = (y - 82) * 0.32;
        return (
          <g key={i}>
            <path
              d={`M64 82 C137 82 141 ${82 + s} 190 ${82 + s} S230 82 275 82 C366 82 383 ${y} 482 ${y}`}
              stroke="url(#line)"
              strokeWidth="1.35"
              opacity=".78"
              fill="none"
            />
            <circle
              cx="484"
              cy={y}
              r={n === 10 ? 5 : 8}
              fill="#281d49"
              stroke="#a889ff"
            />
            <circle cx="484" cy={y} r={n === 10 ? 2 : 3} fill="#c7b3ff" />
          </g>
        );
      })}
      <rect
        x="34"
        y="60"
        width="44"
        height="44"
        rx="13"
        fill="#211a38"
        stroke="#8767e4"
      />
      <Wallet x="45" y="71" width="22" height="22" color="#bba5ff" />
      <g transform="translate(275 82) rotate(45)">
        <rect
          x="-30"
          y="-30"
          width="60"
          height="60"
          rx="15"
          fill="url(#tile)"
          stroke="#c5b6ff"
          strokeWidth="1.5"
        />
      </g>
      <path
        d="M258 93V73L275 64L292 73V93L285 97V77L275 72L265 77V97ZM271 100V81L275 79L279 81V100L275 102Z"
        fill="white"
      />
    </svg>
  );
}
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
      if (!caps.every((c) => c > 0) || bonds.some((b) => now >= b.start + 45))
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
      if (bonds.some((b) => b.start + 45 - now < 15)) {
        tell(
          "Capacity verified. Start with at least 15s of access left for live requests.",
        );
        return;
      }
      const start = Date.now();
      await Promise.all(
        results.map(async (row, group) => {
          for (let i = 0; i < 20; i++) {
            if (Date.now() - start >= 14500) break;
            const j = group ? 1 + (i % n) : 0;
            try {
              const res = await query("balance", list[j], tokens[j]!);
              count(row, res.status);
            } catch {
              row.errors++;
              publish();
              break;
            }
            publish();
          }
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
  return (
    <section className="panel experiment">
      <div className="panelTitle">
        <FlaskConical />
        Wallet splitting experiment
        <button
          className="textBtn"
          onClick={() => setOpen(!open)}
          disabled={running}
        >
          Wallets <ChevronDown size={15} />
        </button>
      </div>
      <p>Does splitting the same collateral unlock more capacity?</p>
      <div className="compare">
        <div>
          <span>Single wallet</span>
          <strong>1 wallet</strong>
        </div>
        <div className="budget">
          <span>{rows.length ? "Verified per side" : "Target per side"}</span>
          <strong>{budget} MON</strong>
        </div>
        <div>
          <span>Split wallets</span>
          <select
            aria-label="Number of split wallets"
            value={n}
            disabled={running}
            onChange={(e) => {
              setN(+e.target.value);
              reset();
            }}
          >
            {[2, 5, 10].map((x) => (
              <option key={x} value={x}>
                {x} wallets
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="diagram">
        {open ? (
          <label className="addresses">
            Reference address first, then {n} split addresses
            <textarea
              placeholder="0x…  One address per line"
              value={addresses}
              onChange={(e) => {
                edit(e.target.value);
                reset();
              }}
            />
          </label>
        ) : rows.length ? (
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
                fill="#926fff"
                radius={4}
              />
              <Bar
                name="Accepted"
                dataKey="accepted"
                fill="#36D399"
                radius={4}
              />
              <Bar
                name="Rejected"
                dataKey="rejected"
                fill="#FF5263"
                radius={4}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <Split n={n} />
        )}
      </div>
      <div className="resultTable">
        <div>
          <span>Distribution</span>
          <span>
            <Layers />
            Capacity
          </span>
          <span>
            <i className="green" />
            Accepted
          </span>
          <span>
            <i className="red" />
            Rejected
          </span>
        </div>
        {["1 wallet", n + " wallets"].map((label, i) => (
          <div key={label}>
            <b>{label}</b>
            <b>{rows[i]?.capacity ?? "—"}</b>
            <b>
              {rows[i] && (rows[i].accepted + rows[i].rejected || running)
                ? rows[i].accepted
                : "—"}
            </b>
            <b>
              {rows[i] && (rows[i].accepted + rows[i].rejected || running)
                ? rows[i].rejected
                : "—"}
            </b>
          </div>
        ))}
      </div>
      {note && <small role="status">{note}</small>}
      <button className="primary full" disabled={running} onClick={run}>
        {running ? (
          <>
            <Layers />
            Measuring…
          </>
        ) : rows.length ? (
          <>
            <Check />
            Run again
          </>
        ) : (
          <>
            <Play size={16} fill="currentColor" />
            Run experiment
          </>
        )}
      </button>
    </section>
  );
}
