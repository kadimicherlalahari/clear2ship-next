import { AlertTriangle, ArrowRight, Ban, CheckCircle2, Clock, Hourglass, Mail, MessageCircle, PauseCircle } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AdminTools } from "../AdminTools";
import { AdminScene } from "../illustrations/scenes";
import { RoleHero } from "../RoleHero";
import { StatusBadge } from "../ui";
import { CARRIERS } from "@/lib/rules/constants";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type AdminData = {
  statuses: Row[]; owners: Row[]; issues: Row[]; totals: Row; activity: Row[]; carriers: Row[]; customs: Row[];
  lanes: Row[]; alerts: Row[]; channels: Row[]; emails: Row; stuck: Row[]; recent: Row[];
};

// ---------------------------------------------------------------- vocabulary

/** The happy path, left to right; the off-track statuses hang under the stage they branch from. */
const TRACK = ["Draft", "Docs submitted", "Warehouse accepted", "Ready for customs", "Declaration submitted", "Cleared", "Delivered"] as const;
const OFF_TRACK: Record<string, { status: string; tone: "red" | "amber" }[]> = {
  "Docs submitted": [{ status: "Action required", tone: "red" }],
  "Warehouse accepted": [{ status: "Mismatch", tone: "amber" }],
  "Declaration submitted": [{ status: "On hold", tone: "amber" }, { status: "Rejected", tone: "red" }],
};

const ROLE_LABEL: Record<string, string> = {
  seller: "Seller", warehouse: "Warehouse", forwarder: "Forwarder", carrier: "Carrier", admin: "Admin", system: "System", nobody: "Nobody",
};

/** Activity series, in the validated categorical order (fixed: colour follows the role, never its rank). */
const SERIES = [
  { id: "seller", label: "Seller", color: "#2a78d6" },
  { id: "warehouse", label: "Warehouse", color: "#eb6834" },
  { id: "forwarder", label: "Forwarder", color: "#1baf7a" },
  { id: "carrier", label: "Carrier", color: "#eda100" },
  { id: "system", label: "System & admin", color: "#e87ba4" },
] as const;

const CHECK_LABEL: Record<string, string> = {
  "R-01": "HS code", "R-02": "Declared value", "R-03": "Units per carton", "R-04": "Carton count", "R-05": "Weight per pallet",
  "R-06": "Restricted goods", "R-07": "Gross weight", "R-08": "Delivery slot", "R-09": "Country of origin", "R-10": "Ready date",
  "D-01": "Documents uploaded", "D-02": "Quantity vs documents", "D-03": "Value vs invoice", "D-04": "Cartons vs packing list",
  "D-05": "Weight vs packing list", INPUT: "Booking details", CARRIER: "Carrier choice", WAREHOUSE: "Warehouse check", PRIORITY: "Priority",
};

const fmt = (n: number) => n.toLocaleString("en-GB");
const compact = (n: number) => new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", notation: "compact", maximumFractionDigits: 1 }).format(n);
const londonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const shortDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const weekday = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

function ago(v: unknown) {
  const h = (Date.now() - new Date(String(v)).getTime()) / 36e5;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  if (h < 48) return `${Math.round(h)} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** Round an axis maximum up to a clean number (1, 2, 5 × 10ⁿ). */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
}

// ---------------------------------------------------------------- building blocks

/** A mark with a hover / keyboard-focus tooltip. Becomes a link when it has somewhere to go. */
function Tip({ tip, href, className = "", style, children }: { tip: ReactNode; href?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const bubble = (
    <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-max max-w-[16rem] -translate-x-1/2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-white opacity-0 shadow-md transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-visible/tip:opacity-100">
      {tip}
    </span>
  );
  const cls = `group/tip relative ${className}`;
  return href
    ? <Link href={href} className={cls} style={style}>{children}{bubble}</Link>
    : <span tabIndex={0} className={cls} style={style}>{children}{bubble}</span>;
}

function Panel({ title, sub, action, className = "", children }: { title: string; sub?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
          {sub && <p className="text-sm text-slate-500">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Numbers({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer select-none text-xs font-semibold text-slate-500 hover:text-slate-900">See the numbers</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500"><tr>{head.map((h) => <th key={h} className="py-1 pr-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-1 pr-3 tabular-nums text-slate-700">{c}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{text}</p>;
}

// ---------------------------------------------------------------- pipeline

function PipelineMap({ counts }: { counts: Map<string, number> }) {
  // Drafts can pile up (started, never sent), so they don't set the scale; a taller draft column is cut with a break.
  const max = Math.max(1, ...TRACK.filter((s) => s !== "Draft").map((s) => counts.get(s) ?? 0));
  const offTotal = Object.values(OFF_TRACK).flat().reduce((t, o) => t + (counts.get(o.status) ?? 0), 0);
  return (
    <Panel title="Where every booking is" sub="Each stage from draft to delivered. Off-track bookings hang under the stage they fell out of."
      action={offTotal > 0 ? <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-800 ring-1 ring-inset ring-red-200"><AlertTriangle aria-hidden className="h-3.5 w-3.5" />{offTotal} off track</span> : undefined}>
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[720px] grid-cols-7">
          {TRACK.map((stage, i) => {
            const n = counts.get(stage) ?? 0;
            const off = OFF_TRACK[stage] ?? [];
            return (
              <div key={stage} className="flex flex-col items-center">
                {/* column */}
                <div className="flex h-28 w-full items-end justify-center">
                  <Tip tip={<><b>{stage}</b>: {n} booking{n === 1 ? "" : "s"}<br />Click to list them</>} href={`/?status=${encodeURIComponent(stage)}`} className="flex flex-col items-center rounded-md">
                    <span className="mb-1 text-sm font-extrabold tabular-nums text-slate-900">{n}</span>
                    <span className="relative block w-6 rounded-t-[4px] bg-slate-900 transition-colors group-hover/tip:bg-sky-500" style={{ height: n ? `${Math.min(84, Math.max(6, (n / max) * 84))}px` : "2px", opacity: n ? 1 : 0.25 }}>
                      {n > max && <span aria-hidden className="absolute inset-x-[-3px] top-4 h-1.5 -skew-y-12 border-y-2 border-white bg-slate-900" />}
                    </span>
                  </Tip>
                </div>
                {/* track */}
                <div className="relative flex h-6 w-full items-center justify-center">
                  <span className={`absolute top-1/2 h-0.5 -translate-y-1/2 bg-slate-300 ${i === 0 ? "left-1/2 right-0" : i === TRACK.length - 1 ? "left-0 right-1/2" : "inset-x-0"}`} />
                  <span className={`relative h-3.5 w-3.5 rounded-full ring-[3px] ring-white ${n ? "bg-sky-500" : "bg-slate-300"} ${n && i < 5 ? "ping-dot" : ""}`} />
                </div>
                <p className="mt-1 px-1 text-center text-xs font-semibold leading-tight text-slate-700">{stage}</p>
                {/* off track */}
                <div className="mt-3 flex min-h-[2rem] flex-col items-center gap-1">
                  {off.map((o) => {
                    const m = counts.get(o.status) ?? 0;
                    return (
                      <Link key={o.status} href={`/?status=${encodeURIComponent(o.status)}`}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset transition hover:-translate-y-px ${m === 0 ? "bg-white text-slate-400 ring-slate-200" : o.tone === "red" ? "bg-red-50 text-red-800 ring-red-300" : "bg-amber-50 text-amber-900 ring-amber-300"}`}>
                        {m > 0 && (o.tone === "red" ? <AlertTriangle aria-hidden className="h-3 w-3" /> : <PauseCircle aria-hidden className="h-3 w-3" />)}
                        <span className="tabular-nums">{m}</span> {o.status}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Numbers head={["Status", "Bookings"]} rows={[...TRACK, ...Object.values(OFF_TRACK).flat().map((o) => o.status)].map((s) => [s, counts.get(s) ?? 0])} />
    </Panel>
  );
}

// ---------------------------------------------------------------- who's holding it

function Owners({ owners }: { owners: Row[] }) {
  const order = ["seller", "warehouse", "forwarder", "carrier", "admin", "nobody"];
  const rows = order.map((id) => ({ id, n: owners.find((o) => o.role === id)?.n ?? 0 })).filter((r) => r.n > 0 || r.id !== "nobody");
  const max = Math.max(1, ...rows.map((r) => r.n));
  const top = rows.reduce((a, b) => (b.n > a.n ? b : a), rows[0]);
  return (
    <Panel title="Who's holding the ball" sub="Bookings in progress, by who has the next step.">
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 text-sm">
            <span className="font-medium text-slate-700">{ROLE_LABEL[r.id]}</span>
            <Tip tip={`${ROLE_LABEL[r.id]} owns the next step on ${r.n} booking${r.n === 1 ? "" : "s"}`} className="block h-3.5 rounded-r-[4px] bg-slate-100">
              <span className={`block h-full rounded-r-[4px] ${r.id === top.id && r.n > 0 ? "bg-sky-500" : "bg-slate-900"}`} style={{ width: `${(r.n / max) * 100}%` }} />
            </Tip>
            <span className="text-right font-bold tabular-nums">{r.n}</span>
          </li>
        ))}
      </ul>
      {top?.n > 0 && <p className="mt-4 text-xs text-slate-500"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-500 align-middle" />Most bookings are waiting on the <b className="text-slate-700">{ROLE_LABEL[top.id].toLowerCase()}</b>.</p>}
    </Panel>
  );
}

// ---------------------------------------------------------------- problems by check

function Problems({ issues }: { issues: Row[] }) {
  const byCode = new Map<string, { red: number; amber: number; shipments: number }>();
  for (const i of issues) {
    const r = byCode.get(i.code) ?? { red: 0, amber: 0, shipments: 0 };
    if (i.severity === "RED") r.red += i.n; else r.amber += i.n;
    r.shipments = Math.max(r.shipments, i.shipments);
    byCode.set(i.code, r);
  }
  const rows = [...byCode.entries()].map(([code, v]) => ({ code, ...v, total: v.red + v.amber }))
    .sort((a, b) => b.red - a.red || b.total - a.total).slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => r.total));
  const reds = rows.reduce((t, r) => t + r.red, 0), ambers = rows.reduce((t, r) => t + r.amber, 0);
  return (
    <Panel title="What's going wrong" sub="Open problems on submitted bookings, by the check that found them."
      action={<div className="flex gap-3 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-600" />RED {reds}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />AMBER {ambers}</span>
      </div>}>
      {rows.length === 0 ? <Empty text="No open problems. Every check passes." /> : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.code} className="grid grid-cols-[9.5rem_1fr_3.5rem] items-center gap-3 text-sm">
              <span className="truncate">{/^[RD]-/.test(r.code) && <span className="font-mono text-xs font-semibold text-slate-500">{r.code} </span>}<span className="text-slate-700">{CHECK_LABEL[r.code] ?? r.code}</span></span>
              <Tip tip={<><b>{r.code} {CHECK_LABEL[r.code] ?? ""}</b><br />{r.red} RED · {r.amber} AMBER on {r.shipments} booking{r.shipments === 1 ? "" : "s"}</>} className="flex h-3.5 gap-[2px]">
                {r.red > 0 && <span className={`block h-full bg-red-600 ${r.amber ? "" : "rounded-r-[4px]"}`} style={{ width: `${(r.red / max) * 100}%` }} />}
                {r.amber > 0 && <span className="block h-full rounded-r-[4px] bg-amber-400" style={{ width: `${(r.amber / max) * 100}%` }} />}
              </Tip>
              <span className="text-right text-xs font-semibold tabular-nums text-slate-700">{r.total}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && <Numbers head={["Check", "RED", "AMBER", "Bookings"]} rows={rows.map((r) => [`${r.code} ${CHECK_LABEL[r.code] ?? ""}`, r.red, r.amber, r.shipments])} />}
    </Panel>
  );
}

// ---------------------------------------------------------------- activity

function Activity({ activity }: { activity: Row[] }) {
  const days = Array.from({ length: 14 }, (_, i) => londonDay(new Date(Date.now() - (13 - i) * 864e5)));
  const cell = (day: string, role: string) => activity.find((a) => a.day === day && a.role === role)?.n ?? 0;
  const totals = days.map((d) => SERIES.reduce((t, s) => t + cell(d, s.id), 0));
  const top = niceMax(Math.max(...totals));
  const H = 140;
  const all = totals.reduce((a, b) => a + b, 0);
  return (
    <Panel title="Activity, last 14 days" sub={`${fmt(all)} things happened across every role.`} className="lg:col-span-2"
      action={<ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
        {SERIES.map((s) => <li key={s.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}
      </ul>}>
      <div className="grid grid-cols-[2rem_1fr] gap-2">
        {/* y axis */}
        <div className="relative text-right text-[11px] tabular-nums text-slate-400" style={{ height: H }}>
          {[top, top / 2, 0].map((t, i) => <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: `${(i / 2) * 100}%` }}>{fmt(t)}</span>)}
        </div>
        <div className="relative" style={{ height: H }}>
          {[0, 0.5, 1].map((f) => <span key={f} className={`absolute inset-x-0 h-px ${f === 1 ? "bg-slate-300" : "bg-slate-200/70"}`} style={{ top: `${f * 100}%` }} />)}
          <div className="absolute inset-0 grid items-end gap-1" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
            {days.map((d, i) => {
              const segs = SERIES.map((s) => ({ ...s, n: cell(d, s.id) })).filter((s) => s.n > 0);
              return (
                <Tip key={d} className="flex h-full items-end justify-center rounded-md hover:bg-slate-50" tip={
                  <><b>{shortDay(d)}</b>: {totals[i]} event{totals[i] === 1 ? "" : "s"}
                    {segs.map((s) => <span key={s.id} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label} {s.n}</span>)}</>
                }>
                  <span className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(totals[i] / top) * 100}%` }}>
                    {segs.map((s, j) => (
                      <span key={s.id} className={j === segs.length - 1 ? "rounded-t-[4px]" : ""} style={{ background: s.color, flexGrow: s.n, minHeight: 2 }} />
                    ))}
                  </span>
                </Tip>
              );
            })}
          </div>
        </div>
        <span />
        <div className="grid gap-1 text-center text-[11px] text-slate-400" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
          {days.map((d, i) => (
            <span key={d} className={`truncate ${i === 13 ? "font-semibold text-slate-700" : i % 2 ? "invisible sm:visible" : ""}`}>
              {i === 13 ? "Today" : i % 2 ? weekday(d) : shortDay(d)}
            </span>
          ))}
        </div>
      </div>
      <Numbers head={["Day", ...SERIES.map((s) => s.label), "Total"]} rows={days.map((d, i) => [shortDay(d), ...SERIES.map((s) => cell(d, s.id)), totals[i]])} />
    </Panel>
  );
}

// ---------------------------------------------------------------- customs

function Customs({ customs, awaiting }: { customs: Row[]; awaiting: number }) {
  const n = (s: string) => customs.find((c) => c.status === s)?.n ?? 0;
  const parts = [
    { label: "Cleared", n: n("Cleared"), fill: "bg-green-600", text: "text-white", icon: CheckCircle2, ink: "text-green-700" },
    { label: "Awaiting", n: awaiting, fill: "bg-slate-300", text: "text-slate-900", icon: Hourglass, ink: "text-slate-600" },
    { label: "On hold", n: n("On hold"), fill: "bg-amber-400", text: "text-amber-950", icon: PauseCircle, ink: "text-amber-700" },
    { label: "Rejected", n: n("Rejected"), fill: "bg-red-600", text: "text-white", icon: Ban, ink: "text-red-700" },
  ];
  const total = parts.reduce((t, p) => t + p.n, 0);
  return (
    <Panel title="Customs" sub="Declarations and what customs said (as confirmed by a person).">
      {total === 0 ? <Empty text="Nothing declared yet." /> : (
        <>
          <div className="flex h-7 gap-[2px]">
            {parts.filter((p) => p.n > 0).map((p) => {
              const pct = Math.round((p.n / total) * 100);
              return (
                <Tip key={p.label} tip={`${p.label}: ${p.n} of ${total} (${pct}%)`} style={{ flexGrow: p.n }}
                  className={`flex min-w-1 items-center rounded-[4px] px-2 text-xs font-bold ${p.fill} ${p.text}`}>
                  {p.n / total >= 0.15 ? `${pct}%` : ""}
                </Tip>
              );
            })}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            {parts.map((p) => (
              <div key={p.label} className="flex items-center gap-2">
                <p.icon aria-hidden className={`h-4 w-4 ${p.ink}`} />
                <dt className="text-sm text-slate-600">{p.label}</dt>
                <dd className="ml-auto text-lg font-extrabold tabular-nums">{p.n}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- carriers

function Carriers({ carriers }: { carriers: Row[] }) {
  const n = (c: string, s: string) => carriers.find((r) => r.carrier === c && r.status === s)?.n ?? 0;
  return (
    <Panel title="Carriers" sub="Collection requests and how each carrier answered.">
      <ul className="space-y-4">
        {CARRIERS.map((c) => {
          const parts = [
            { label: "confirmed", n: n(c.name, "confirmed"), cls: "bg-green-600" },
            { label: "waiting", n: n(c.name, "requested"), cls: "bg-slate-300" },
            { label: "declined", n: n(c.name, "declined"), cls: "bg-red-600" },
          ];
          const total = parts.reduce((t, p) => t + p.n, 0);
          return (
            <li key={c.name}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{c.name} <span className="font-normal text-slate-500">· {c.service}</span></span>
                <span className="text-xs tabular-nums text-slate-500">{total} request{total === 1 ? "" : "s"}</span>
              </div>
              <Tip tip={parts.map((p) => `${p.n} ${p.label}`).join(" · ")} className="mt-1.5 flex h-2 gap-[2px] rounded-full bg-slate-100">
                {parts.filter((p) => p.n).map((p) => <span key={p.label} className={`block h-full rounded-full ${p.cls}`} style={{ flexGrow: p.n }} />)}
              </Tip>
              <p className="mt-1 text-xs text-slate-500">
                {parts.filter((p) => p.n).map((p) => `${p.n} ${p.label}`).join(" · ") || "No requests yet"}
                <span className="text-slate-400"> · {c.transitDays} days, {c.onTimePct}% on time</span>
              </p>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- lanes

const FLAG: Record<string, string> = { Germany: "DE", France: "FR", Netherlands: "NL" };

function Lanes({ lanes }: { lanes: Row[] }) {
  const rows = lanes.slice(0, 6);
  const max = Math.max(1, ...rows.map((r) => r.pallets));
  return (
    <Panel title="Busiest routes" sub="UK origin to destination, by pallets booked.">
      {rows.length === 0 ? <Empty text="No submitted bookings yet." /> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={`${r.origin}-${r.country}`} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium text-slate-700">{r.origin} <ArrowRight aria-hidden className="inline h-3 w-3 text-slate-400" /> <span className="rounded bg-slate-100 px-1 font-mono text-[11px] font-bold text-slate-600">{FLAG[r.country] ?? "?"}</span> {r.country}</span>
                <span className="shrink-0 text-xs tabular-nums text-slate-500"><b className="text-slate-900">{r.pallets}</b> pallets · {r.n} booking{r.n === 1 ? "" : "s"}</span>
              </div>
              <Tip tip={`${r.origin} → ${r.country}: ${r.pallets} pallets on ${r.n} booking${r.n === 1 ? "" : "s"}`} className="mt-1.5 block h-2 rounded-full bg-slate-100">
                <span className="block h-full rounded-full bg-slate-900" style={{ width: `${Math.max(3, (r.pallets / max) * 100)}%` }} />
              </Tip>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- messages

const CHANNEL_STATUS = [
  { id: "sent", label: "Sent", cls: "bg-green-600" },
  { id: "outbox", label: "Saved to log", cls: "bg-slate-400" },
  { id: "not_connected", label: "Not connected", cls: "bg-slate-200" },
  { id: "failed", label: "Failed", cls: "bg-red-600" },
];

function Messages({ alerts, channels, emails }: { alerts: Row[]; channels: Row[]; emails: Row }) {
  const open = (s: string) => alerts.find((a) => a.severity === s)?.n ?? 0;
  const actionable = alerts.reduce((t, a) => t + (a.actionable ?? 0), 0);
  const ch = (c: string, s: string) => channels.find((r) => r.channel === c && r.status === s)?.n ?? 0;
  return (
    <Panel title="Alerts & messages" sub="Open seller alerts, and how the last 30 days of alerts got out."
      action={<Link href="/outbox" className="text-xs font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline">Email log</Link>}>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Errors", n: open("error"), icon: AlertTriangle, ink: "text-red-700" },
          { label: "Warnings", n: open("warning"), icon: Clock, ink: "text-amber-700" },
          { label: "To act on", n: actionable, icon: ArrowRight, ink: "text-sky-700" },
        ].map((m) => (
          <div key={m.label} className="rounded-xl bg-slate-50 px-2 py-3">
            <m.icon aria-hidden className={`mx-auto h-4 w-4 ${m.ink}`} />
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{m.n}</p>
            <p className="text-xs text-slate-500">{m.label}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 space-y-3">
        {[{ id: "email", label: "Email", icon: Mail }, { id: "telegram", label: "Telegram", icon: MessageCircle }].map((c) => {
          const parts = CHANNEL_STATUS.map((s) => ({ ...s, n: ch(c.id, s.id) }));
          const total = parts.reduce((t, p) => t + p.n, 0);
          return (
            <div key={c.id}>
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700"><c.icon aria-hidden className="h-4 w-4 text-slate-500" />{c.label}</span>
                <span className="text-xs text-slate-500">{parts.filter((p) => p.n).map((p) => `${p.n} ${p.label.toLowerCase()}`).join(" · ") || "Nothing yet"}</span>
              </div>
              <Tip tip={parts.map((p) => `${p.label}: ${p.n}`).join(" · ")} className="mt-1.5 flex h-2 gap-[2px] rounded-full bg-slate-100">
                {total > 0 && parts.filter((p) => p.n).map((p) => <span key={p.id} className={`block h-full rounded-full ${p.cls}`} style={{ flexGrow: p.n }} />)}
              </Tip>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        {fmt(emails?.n ?? 0)} emails logged in all · {fmt(emails?.today ?? 0)} in the last 24 h
        {(emails?.failed ?? 0) > 0 && <> · <b className="text-red-700">{emails.failed} failed</b></>}
      </p>
    </Panel>
  );
}

// ---------------------------------------------------------------- lists

function Stuck({ stuck }: { stuck: Row[] }) {
  return (
    <Panel title="Stuck for over a day" sub="In-progress bookings with no change in 24 hours, oldest first.">
      {stuck.length === 0 ? <Empty text="Nothing is stuck. Everything moved in the last day." /> : (
        <ul className="divide-y divide-slate-100">
          {stuck.map((s) => {
            const h = (Date.now() - new Date(s.updated_at).getTime()) / 36e5;
            return (
              <li key={s.id} className="flex items-start gap-3 py-2.5">
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${h >= 48 ? "bg-red-600" : "bg-amber-400"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/shipments/${s.id}`} className="font-semibold decoration-sky-500 decoration-2 underline-offset-4 hover:underline">{s.id}</Link>
                    <StatusBadge status={s.status} />
                    {s.reds > 0 && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white">{s.reds} RED</span>}
                  </div>
                  <p className="truncate text-xs text-slate-600">{s.pending_action ?? "No next step set"} · <b>{ROLE_LABEL[s.responsible_role] ?? "Nobody"}</b></p>
                </div>
                <span className={`shrink-0 text-xs font-semibold tabular-nums ${h >= 48 ? "text-red-700" : "text-amber-700"}`}>{ago(s.updated_at).replace(" ago", "")}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Recent({ recent }: { recent: Row[] }) {
  const color = (r: string) => SERIES.find((s) => s.id === r)?.color ?? SERIES[4].color;
  return (
    <Panel title="Latest activity" sub="The last few things anyone did.">
      {recent.length === 0 ? <Empty text="Nothing has happened yet." /> : (
        <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-slate-200">
          {recent.map((e, i) => (
            <li key={i} className="relative flex gap-3 text-sm">
              <span className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ring-2 ring-white" style={{ background: color(e.actor_role) }} aria-hidden />
              <div className="min-w-0">
                <p className="line-clamp-2 text-slate-800">{e.action}</p>
                <p className="text-xs text-slate-500">
                  <Link href={`/shipments/${e.shipment_id}`} className="font-semibold text-slate-700 hover:underline">{e.shipment_id}</Link>
                  {" · "}{ROLE_LABEL[e.actor_role] ?? e.actor_role}{e.actor_name ? ` (${e.actor_name})` : ""} · {ago(e.created_at)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- page

export function AdminDashboard({ data }: { data: AdminData }) {
  const counts = new Map<string, number>(data.statuses.map((s) => [s.status, s.n]));
  const t = data.totals ?? {};
  return (
    <div className="space-y-5">
      <RoleHero
        lead="Every shipment."
        accent="One view."
        sentence="Where every booking is, who has the next step, what's stuck and what keeps going wrong, across sellers, warehouses, customs and carriers."
        note="the whole depot!"
        noteAt="top-right"
        scene={<AdminScene className="h-auto w-full" />}
        actions={
          <>
            <Link href="/?view=all" className="lift inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-sky-400">
              All shipments <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
            <Link href="/alerts" className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold ring-1 ring-inset ring-slate-300 hover:ring-slate-900">Alerts</Link>
          </>
        }
        stats={[
          { label: "In progress", value: t.in_flight ?? 0, href: "/?view=all" },
          { label: "With a RED problem", value: t.with_red ?? 0, tone: t.with_red ? "red" : undefined },
          { label: "Stuck over 24 h", value: t.stuck ?? 0, tone: t.stuck ? "amber" : undefined },
          { label: "Delivered", value: t.delivered ?? 0, href: "/?status=Delivered" },
        ]}
      />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Bookings in all", value: fmt(t.all ?? 0), sub: `${t.new_7d ?? 0} new this week` },
          { label: "Pallets on the move", value: fmt(t.pallets ?? 0), sub: `${compact(t.kg ?? 0)} kg gross` },
          { label: "Goods value in progress", value: gbp(t.value ?? 0), sub: "declared by sellers" },
          { label: "Drafts not sent yet", value: fmt(t.drafts ?? 0), sub: "started, not submitted" },
        ].map((m) => (
          <div key={m.label} className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
            <dt className="text-xs font-medium text-slate-500">{m.label}</dt>
            <dd className="mt-1 text-2xl font-extrabold [font-stretch:115%]">{m.value}</dd>
            <p className="text-xs text-slate-500">{m.sub}</p>
          </div>
        ))}
      </dl>

      <PipelineMap counts={counts} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Owners owners={data.owners} />
        <Problems issues={data.issues} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Activity activity={data.activity} />
        <Customs customs={data.customs} awaiting={counts.get("Declaration submitted") ?? 0} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Carriers carriers={data.carriers} />
        <Lanes lanes={data.lanes} />
        <Messages alerts={data.alerts} channels={data.channels} emails={data.emails} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Stuck stuck={data.stuck} />
        <Recent recent={data.recent} />
      </div>

      <AdminTools />
    </div>
  );
}
