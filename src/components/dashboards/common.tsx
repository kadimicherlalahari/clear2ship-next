"use client";
import { PackageOpen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { StatusBadge } from "../ui";

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const dmy = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10).split("-").reverse().join("-") : "–");
export const dayName = (v: unknown) => {
  if (!v) return "–";
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d);
};
export const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
export const kg = (v: unknown) => (v == null ? "–" : `${Number(v).toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`);
export const daysSince = (v: unknown) => (v ? Math.max(0, Math.floor((Date.now() - new Date(String(v)).getTime()) / 864e5)) : 0);

export function Tabs({ tabs, initial }: { tabs: { id: string; label: string; count?: number; content: ReactNode }[]; initial?: string }) {
  const [tab, setTab] = useState(initial ?? tabs[0].id);
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];
  return (
    <div>
      <div role="tablist" className="mb-4 inline-flex max-w-full flex-wrap gap-1 rounded-[1.4rem] bg-white p-1 shadow-sm ring-1 ring-slate-200/80">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === active.id} onClick={() => setTab(t.id)}
            className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${t.id === active.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
            {t.label}
            {t.count !== undefined && <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs tabular-nums ${t.id === active.id ? "bg-sky-500 text-slate-900" : "bg-slate-100 text-slate-600"}`}>{t.count}</span>}
          </button>
        ))}
      </div>
      {active.content}
    </div>
  );
}

export function ShipmentLink({ s }: { s: Row }) {
  return (
    <div>
      <Link href={`/shipments/${s.id}`} className="font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline">{s.id}</Link>
      <p className="text-xs text-slate-500">{s.seller_name}</p>
    </div>
  );
}

export function Stage({ s }: { s: Row }) {
  return (
    <StatusBadge status={s.status} />
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
      <PackageOpen className="h-8 w-8 text-slate-300" aria-hidden />
      <p>{text}</p>
      <p className="hand text-xl text-sky-700">all quiet on the dock</p>
    </div>
  );
}

/** Run an API action from a dashboard row, then refresh the page data. */
export function useRowAction() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg({ id, text: done, ok: true }); router.refresh(); }
    catch (e) { setMsg({ id, text: (e as Error).message, ok: false }); }
    finally { setBusy(null); }
  };
  return { busy, msg, run };
}

export function RowMessage({ id, msg }: { id: string; msg: { id: string; text: string; ok: boolean } | null }) {
  if (!msg || msg.id !== id) return null;
  return <p role={msg.ok ? "status" : "alert"} className={`mt-1 text-xs font-medium ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>;
}

export const inputCls = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500";

// ---------------------------------------------------------------- role home building blocks

/** How long something has waited, in words, and how worried to be (same thresholds as the reminders: 24 h, 48 h). */
export function waitedFor(since: unknown) {
  if (!since) return { text: "", tone: "text-slate-500", hours: 0 };
  const h = Math.max(0, (Date.now() - new Date(String(since)).getTime()) / 36e5);
  const text = h < 1 ? "under an hour" : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
  return { text, hours: h, tone: h >= 48 ? "text-red-700" : h >= 24 ? "text-amber-700" : "text-slate-600" };
}

/** The whole chain, with this role's part lit up: everyone sees where their work sits. */
const CHAIN = [
  { role: "seller", label: "Book and fix paperwork" },
  { role: "carrier", label: "Collect the goods" },
  { role: "warehouse", label: "Slot and check goods" },
  { role: "forwarder", label: "Declare to customs" },
  { role: "done", label: "Delivered" },
];

export function RoleChain({ role }: { role: string }) {
  return (
    <nav aria-label="Where your part sits" className="overflow-x-auto">
      <ol className="flex min-w-max items-center gap-1.5 text-xs">
        {CHAIN.map((c, i) => {
          const me = c.role === role;
          return (
            <li key={c.role} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden className={`h-px w-5 ${me || CHAIN[i - 1].role === role ? "bg-sky-500" : "bg-slate-300"}`} />}
              <span aria-current={me ? "step" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${me ? "bg-slate-900 text-white" : "bg-white text-slate-500 ring-1 ring-inset ring-slate-200"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${me ? "bg-sky-500" : "bg-slate-300"}`} aria-hidden />
                {c.label}
                {me && <span className="hand ml-0.5 text-base leading-none text-sky-400">you</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export type Urgency = "late" | "today" | "soon" | "normal";
const URGENCY: Record<Urgency, { label: string; chip: string; bar: string }> = {
  late: { label: "Overdue", chip: "bg-red-600 text-white", bar: "bg-red-600" },
  today: { label: "Today", chip: "bg-sky-500 text-slate-900", bar: "bg-sky-500" },
  soon: { label: "Soon", chip: "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300", bar: "bg-amber-400" },
  normal: { label: "To do", chip: "bg-slate-100 text-slate-700", bar: "bg-slate-300" },
};

/** "Your to-do": the work only this role can do, most urgent first, each with its action right there. */
export function TodoList({ count, sub, empty, children }: { count: number; sub: string; empty: string; children: ReactNode }) {
  return (
    <section id="todo" aria-labelledby="todo-title" className="min-w-0 self-start rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 px-5 pb-3 pt-5 sm:px-6">
        <div>
          <h2 id="todo-title" className="text-2xl font-extrabold tracking-tight [font-stretch:115%]">
            Your to-do <span className={count ? "text-sky-600" : "text-slate-400"}>({count})</span>
          </h2>
          <p className="text-sm text-slate-600">{sub}</p>
        </div>
      </div>
      {count === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
          <PackageOpen className="h-8 w-8 text-slate-300" aria-hidden />
          <p className="text-sm text-slate-600">{empty}</p>
          <p className="hand text-2xl text-sky-700">all caught up!</p>
        </div>
      ) : <ol className="divide-y divide-slate-100">{children}</ol>}
    </section>
  );
}

export function TodoItem({ urgency, title, s, facts, waited, waitedLabel = "waiting", why, children }: {
  urgency: Urgency; title: ReactNode; s: Row; facts?: ReactNode; waited?: unknown; waitedLabel?: string; why?: ReactNode; children?: ReactNode;
}) {
  const u = URGENCY[urgency];
  const w = waitedFor(waited);
  return (
    <li className="relative px-5 py-4 sm:px-6">
      <span aria-hidden className={`absolute bottom-3 left-0 top-3 w-1 rounded-r-full ${u.bar}`} />
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${u.chip}`}>{u.label}</span>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            <Link href={`/shipments/${s.id}`} className="font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline">{s.id}</Link>
            {s.seller_name && <> · {s.seller_name}</>}
            {facts && <> · {facts}</>}
          </p>
          {why && <p className="mt-1 text-sm text-slate-700">{why}</p>}
        </div>
        {w.text && (
          <p className={`shrink-0 text-right text-sm font-semibold tabular-nums ${w.tone}`}>
            {w.text}<span className="block text-xs font-normal text-slate-500">{waitedLabel}</span>
          </p>
        )}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </li>
  );
}

/** "Waiting on others": what this role handed off, and who has it now. Nothing to do here until they answer. */
export function WaitingOn({ groups }: { groups: { who: string; what: string; items: { s: Row; text: ReactNode; since?: unknown }[] }[] }) {
  const total = groups.reduce((t, g) => t + g.items.length, 0);
  return (
    <section aria-labelledby="waiting-title" className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <h2 id="waiting-title" className="text-lg font-bold tracking-tight">Waiting on others <span className="text-slate-400">({total})</span></h2>
      <p className="text-sm text-slate-500">Handed off. Nothing for you to do until they answer.</p>
      {total === 0 ? <p className="mt-4 text-sm text-slate-500">Nobody is holding anything of yours.</p> : (
        <div className="mt-4 space-y-4">
          {groups.filter((g) => g.items.length).map((g) => (
            <div key={`${g.who}-${g.what}`}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-[11px] font-bold text-white">{g.who[0]}</span>
                {g.who} <span className="font-normal text-slate-500">· {g.what}</span>
                <span className="ml-auto rounded-full bg-slate-100 px-2 text-xs tabular-nums text-slate-600">{g.items.length}</span>
              </h3>
              <ul className="mt-1.5 space-y-1 pl-8">
                {g.items.slice(0, 5).map((it) => {
                  const w = waitedFor(it.since);
                  return (
                    <li key={it.s.id} className="flex items-baseline gap-2 text-sm">
                      <Link href={`/shipments/${it.s.id}`} className="shrink-0 font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline">{it.s.id}</Link>
                      <span className="min-w-0 flex-1 truncate text-slate-600">{it.text}</span>
                      {w.text && <span className={`shrink-0 text-xs tabular-nums ${w.tone}`}>{w.text}</span>}
                    </li>
                  );
                })}
                {g.items.length > 5 && <li className="text-xs text-slate-500">and {g.items.length - 5} more</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Seven days ahead: how many things land each day and how heavy the day is. Today is marked. */
export function WeekPlan({ title, rows, dateOf, unit, today }: { title: string; rows: Row[]; dateOf: (s: Row) => string; unit: string; today: string }) {
  const week = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${today}T12:00:00Z`) + i * 864e5).toISOString().slice(0, 10));
  const per = week.map((d) => rows.filter((s) => dateOf(s) === d));
  const maxP = Math.max(1, ...per.map((l) => l.reduce((t, s) => t + Number(s.pallets ?? 0), 0)));
  return (
    <section aria-labelledby="week-title" className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <h2 id="week-title" className="text-lg font-bold tracking-tight">{title}</h2>
      <p className="text-sm text-slate-500">Next 7 days. Bar height is pallets.</p>
      <ol className="mt-4 grid grid-cols-7 gap-1.5">
        {week.map((d, i) => {
          const list = per[i];
          const pallets = list.reduce((t, s) => t + Number(s.pallets ?? 0), 0);
          return (
            <li key={d} className={`flex flex-col items-center rounded-xl px-1 pb-2 pt-1.5 text-center ${d === today ? "bg-sky-50 ring-1 ring-inset ring-sky-300" : ""}`}
              aria-label={`${dayName(d)}: ${list.length} ${unit}, ${pallets} pallets`}>
              <span className={`text-[11px] font-semibold ${d === today ? "text-sky-700" : "text-slate-500"}`}>{dayName(d).split(" ")[0]}</span>
              <span className={`text-[11px] tabular-nums ${d === today ? "font-semibold text-sky-700" : "text-slate-400"}`}>{dayName(d).split(" ")[1]}</span>
              <span className="mt-2 flex h-14 w-full items-end justify-center">
                <span className={`block w-5 rounded-t-[4px] ${list.length ? "bg-slate-900" : "bg-slate-200"}`} style={{ height: list.length ? `${Math.max(8, (pallets / maxP) * 56)}px` : "2px" }} />
              </span>
              <span className="mt-1 text-sm font-extrabold tabular-nums">{list.length}</span>
              <span className="text-[11px] text-slate-500">{pallets} pal.</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A role's lane as a row of stages with counts; the stage that's yours to work is lit. */
export function FlowStrip({ title, sub, steps }: { title: string; sub: string; steps: { label: string; n: number; mine?: boolean; tone?: "red" | "amber" | "green" }[] }) {
  const tone = { red: "text-red-700", amber: "text-amber-700", green: "text-green-700" };
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      <p className="text-sm text-slate-500">{sub}</p>
      <ol className="mt-4 space-y-1.5">
        {steps.map((st) => (
          <li key={st.label} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${st.mine ? "bg-slate-900 text-white" : "bg-slate-50"}`}>
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${st.mine ? "bg-sky-500" : st.n ? "bg-slate-900" : "bg-slate-300"}`} />
            <span className={`flex-1 text-sm font-medium ${st.mine ? "" : "text-slate-700"}`}>{st.label}{st.mine && <span className="hand ml-1.5 text-base text-sky-400">yours</span>}</span>
            <span className={`text-lg font-extrabold tabular-nums ${st.mine ? "" : st.tone && st.n ? tone[st.tone] : "text-slate-900"}`}>{st.n}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
