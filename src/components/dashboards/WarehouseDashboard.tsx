"use client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { WarehouseScene } from "../illustrations/scenes";
import { RoleHero } from "../RoleHero";
import { postJson } from "../ui";
import {
  dayName, dmy, Empty, inputCls, kg, RoleChain, RowMessage, ShipmentLink, Stage, Tabs, TodoItem, TodoList, todayIso, useRowAction, WaitingOn, WeekPlan,
  type Row, type Urgency,
} from "./common";
import { Button } from "../ui";

type Data = { scheduled: Row[]; pending: Row[]; history: Row[] };

type Act = ReturnType<typeof useRowAction>;

/** Accept the goods, or reject them with a note saying what's wrong. */
function GoodsCheck({ s, r }: { s: Row; r: Act }) {
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 p-2">
      <Button disabled={r.busy === s.id} onClick={() => r.run(s.id, () => postJson(`/api/shipments/${s.id}/warehouse`, { result: "accepted", note }), "Goods accepted. The seller has been told and it moves to customs.")}>
        <Check className="mr-1 inline h-4 w-4" aria-hidden />Goods OK, accept
      </Button>
      <input className={`${inputCls} min-w-[12rem] flex-1`} placeholder="What's wrong (needed to reject), e.g. 5 cartons missing" value={note} onChange={(e) => setNote(e.target.value)} aria-label={`Note for ${s.id}`} />
      <Button variant="danger" disabled={r.busy === s.id || !note.trim()} onClick={() => r.run(s.id, () => postJson(`/api/shipments/${s.id}/warehouse`, { result: "mismatch", note }), "Goods rejected. The seller has been told.")}>Reject</Button>
      <RowMessage id={s.id} msg={r.msg} />
    </div>
  );
}

/** Answer a slot request: accept the time, propose another, or decline. */
function SlotForm({ s, r }: { s: Row; r: Act }) {
  const [date, setDate] = useState(s.expected_arrival ? dmy(s.expected_arrival) : "");
  const [time, setTime] = useState("10:00");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const post = (act: string, done: string) =>
    r.run(s.id, () => postJson(`/api/shipments/${s.id}/actions`, { action: "appointment-response", act, date, time, ref, note }), done);
  if (s.appointment_status === "proposed") {
    return <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">You proposed <b>{dmy(s.appointment_date)} at {s.appointment_time}</b> (ref {s.appointment_ref}). Waiting for the seller to accept.</p>;
  }
  return (
    <div className="rounded-xl bg-slate-50 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input className={`${inputCls} w-28`} value={date} onChange={(e) => setDate(e.target.value)} placeholder="DD-MM-YYYY" aria-label="Slot date" />
        <input className={`${inputCls} w-20`} value={time} onChange={(e) => setTime(e.target.value)} placeholder="Time" aria-label="Slot time" />
        <input className={`${inputCls} w-28`} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Slot ref" aria-label="Slot reference" />
        <input className={`${inputCls} min-w-[10rem] flex-1`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note / reason (optional)" aria-label="Note" />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Button disabled={r.busy === s.id} onClick={() => post("confirm", "Slot confirmed. The seller has been told.")}>Accept this slot</Button>
        <Button variant="secondary" disabled={r.busy === s.id} onClick={() => post("propose", "New time proposed to the seller.")}>Propose this time instead</Button>
        <Button variant="danger" disabled={r.busy === s.id} onClick={() => post("decline", "Declined. The seller has been told.")}>Decline</Button>
      </div>
      <RowMessage id={s.id} msg={r.msg} />
    </div>
  );
}

/** A booked delivery in the browse list. */
function Delivery({ s }: { s: Row }) {
  const received = !!s.warehouse_result;
  return (
    <li className="flex flex-wrap items-start gap-4 px-4 py-3">
      <div className="w-20 shrink-0">
        <p className="text-lg font-semibold tabular-nums">{s.appointment_time ?? "–"}</p>
        <p className="text-xs text-slate-500">{s.appointment_status === "seller_booked" ? "booked by seller" : `ref ${s.appointment_ref}`}</p>
      </div>
      <div className="min-w-[10rem] flex-1">
        <ShipmentLink s={s} />
        <p className="text-xs text-slate-600">{s.selected_carrier}{s.carrier_ref ? ` · ${s.carrier_ref}` : ""} · from {s.origin_city}, collected {dmy(s.carrier_pickup_date)}</p>
      </div>
      <div className="min-w-[10rem] text-sm">
        <p><b>{s.pallets}</b> pallets · <b>{s.cartons}</b> cartons · {kg(s.gross_weight_kg)}</p>
        <p className="text-xs text-slate-500">{s.goods}</p>
      </div>
      <div className="w-full sm:w-80">
        {received ? (
          <p className={`text-sm font-medium ${s.warehouse_result === "accepted" ? "text-green-700" : "text-red-700"}`}>
            {s.warehouse_result === "accepted" ? <><Check className="mr-1 inline h-4 w-4" aria-hidden />Received and accepted</> : <><X className="mr-1 inline h-4 w-4" aria-hidden />Rejected: {s.warehouse_note}</>}
          </p>
        ) : <p className="text-sm text-slate-500">Not received yet{todayIso() >= String(s.appointment_date ?? "9") ? <> · <a href="#todo" className="font-semibold text-slate-900 underline decoration-sky-500 decoration-2 underline-offset-4">check it in your to-do</a></> : ""}</p>}
      </div>
    </li>
  );
}

/** A slot request in the browse list. */
function Request({ s, r }: { s: Row; r: Act }) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-[9rem]"><ShipmentLink s={s} /></div>
        <div className="min-w-[12rem] flex-1 text-sm">
          <p><b>Expected around {dayName(s.expected_arrival)}</b></p>
          <p className="text-xs text-slate-600">{s.selected_carrier}{s.carrier_ref ? ` (${s.carrier_ref})` : ""} collects {dmy(s.carrier_pickup_date)} {s.carrier_pickup_time ?? ""} from {s.origin_city}</p>
        </div>
        <div className="text-sm">
          <p><b>{s.pallets}</b> pallets · <b>{s.cartons}</b> cartons · {kg(s.gross_weight_kg)}</p>
          <p className="text-xs text-slate-500">{s.goods}</p>
        </div>
      </div>
      <div className="mt-2"><SlotForm s={s} r={r} /></div>
    </li>
  );
}

const HISTORY_FILTERS: { id: string; label: string; test: (s: Row) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "customs", label: "Went on to customs", test: (s) => s.warehouse_result === "accepted" },
  { id: "rejected", label: "Goods rejected", test: (s) => s.warehouse_result === "mismatch" },
  { id: "declined", label: "Slot declined", test: (s) => s.appointment_status === "declined" },
  { id: "waiting", label: "Not delivered yet", test: (s) => !s.warehouse_result },
];

function slotText(s: Row) {
  switch (s.appointment_status) {
    case "confirmed": return `${dmy(s.appointment_date)} ${s.appointment_time}`;
    case "seller_booked": return "Booked by seller";
    case "requested": return "Requested";
    case "proposed": return `Proposed ${dmy(s.appointment_date)} ${s.appointment_time}`;
    case "declined": return `Declined: ${s.appointment_note ?? ""}`;
    default: return "Not requested yet";
  }
}

export function WarehouseDashboard({ data: all }: { data: Data }) {
  const r = useRowAction();
  const [filter, setFilter] = useState("all");
  // Narrow everything below the banner to one seller.
  const [seller, setSeller] = useState("");
  const sellers = [...new Set([...all.scheduled, ...all.pending, ...all.history].map((s) => s.seller_name).filter(Boolean))].sort() as string[];
  const bySeller = (rows: Row[]) => (seller ? rows.filter((s) => s.seller_name === seller) : rows);
  const data: Data = { scheduled: bySeller(all.scheduled), pending: bySeller(all.pending), history: bySeller(all.history) };
  const today = todayIso();
  const notReceived = data.scheduled.filter((s) => !s.warehouse_result);
  const weekEnd = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const day = (s: Row) => (s.appointment_date ? String(s.appointment_date).slice(0, 10) : "");

  // Group scheduled deliveries: overdue, today, then each upcoming day.
  const groups = new Map<string, Row[]>();
  for (const s of data.scheduled) {
    const d = day(s);
    const key = !d ? "No time given" : d < today && !s.warehouse_result ? "Overdue: not received yet" : d === today ? "Today" : d < today ? "Earlier" : dayName(d);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  // To-do: goods due today or overdue, then slot requests (sooner arrival = more urgent).
  const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 864e5).toISOString().slice(0, 10);
  const rank: Record<Urgency, number> = { late: 0, today: 1, soon: 2, normal: 3 };
  const todo: { kind: "goods" | "slot"; s: Row; urgency: Urgency }[] = [
    ...notReceived.filter((s) => day(s) && day(s) <= today).map((s) => ({ kind: "goods" as const, s, urgency: (day(s) < today ? "late" : "today") as Urgency })),
    ...data.pending.filter((s) => s.appointment_status === "requested").map((s) => {
      const eta = s.expected_arrival ?? "";
      return { kind: "slot" as const, s, urgency: (eta && eta < today ? "late" : eta && eta <= soon ? "soon" : "normal") as Urgency };
    }),
  ].sort((a, b) => rank[a.urgency] - rank[b.urgency]);
  const filtered = data.history.filter(HISTORY_FILTERS.find((f) => f.id === filter)!.test);

  return (
    <div className="space-y-5">
      <RoleHero
        lead="Every dock,"
        accent="on time."
        sentence="Slot requests to answer, today's deliveries to check, and what happened to every delivery, for all sellers."
        note="dock's open!"
        noteAt="bottom-left"
        scene={<WarehouseScene className="h-auto w-full" />}
        stats={[
          { label: "On your to-do", value: todo.length, tone: "orange", href: "#todo" },
          { label: "Arriving today", value: notReceived.filter((s) => day(s) === today).length },
          { label: "Next 7 days", value: data.scheduled.filter((s) => day(s) >= today && day(s) <= weekEnd).length },
          { label: "Waiting for seller", value: data.pending.filter((s) => s.appointment_status === "proposed").length },
          { label: "Goods rejected, open", value: data.history.filter((s) => s.warehouse_result === "mismatch" && s.status === "Mismatch").length, tone: "red" },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
      <RoleChain role="warehouse" />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="wh-seller" className="text-sm font-semibold text-slate-900">Seller</label>
        <select id="wh-seller" value={seller} onChange={(e) => setSeller(e.target.value)}
          className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="">All sellers ({sellers.length})</option>
          {sellers.map((n) => <option key={n}>{n}</option>)}
        </select>
        {seller && <button type="button" onClick={() => setSeller("")} className="text-sm font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline">Show all</button>}
      </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <TodoList count={todo.length} sub="Goods to check in and slot requests to answer, most urgent first." empty="No goods to check and no slot requests to answer.">
          {todo.map((t) => t.kind === "goods" ? (
            <TodoItem key={`g-${t.s.id}`} s={t.s} urgency={t.urgency}
              title={t.urgency === "late" ? `Goods were due ${dayName(day(t.s))}: check them in` : `Check the goods arriving at ${t.s.appointment_time ?? "today"}`}
              facts={<>{t.s.pallets} pallets · {t.s.cartons} cartons · {kg(t.s.gross_weight_kg)} · {t.s.selected_carrier}</>}
              why={<span className="text-slate-500">Expected: {t.s.goods}</span>}>
              <GoodsCheck s={t.s} r={r} />
            </TodoItem>
          ) : (
            <TodoItem key={`r-${t.s.id}`} s={t.s} urgency={t.urgency} waited={t.s.requested_at} waitedLabel="since asked"
              title="Answer the delivery slot request"
              facts={<>{t.s.pallets} pallets · {kg(t.s.gross_weight_kg)} · from {t.s.origin_city}</>}
              why={<>Arrives around <b>{dayName(t.s.expected_arrival)}</b>: {t.s.selected_carrier} collects {dmy(t.s.carrier_pickup_date)}.</>}>
              <SlotForm s={t.s} r={r} />
            </TodoItem>
          ))}
        </TodoList>
        <div className="space-y-5">
          <WeekPlan title="Dock plan" rows={data.scheduled} dateOf={day} unit="deliveries" today={today} />
          <WaitingOn groups={[
            { who: "Seller", what: "to accept your proposed time", items: data.pending.filter((s) => s.appointment_status === "proposed").map((s) => ({ s, text: `${dmy(s.appointment_date)} ${s.appointment_time}`, since: s.requested_at })) },
            { who: "Seller", what: "to sort out rejected goods", items: data.history.filter((s) => s.status === "Mismatch").map((s) => ({ s, text: s.warehouse_note ?? "Goods rejected", since: s.goods_received_at })) },
            { who: "Carrier", what: "bringing goods to you", items: data.scheduled.filter((s) => !s.warehouse_result && day(s) > today).map((s) => ({ s, text: `due ${dayName(day(s))} ${s.appointment_time ?? ""}` })) },
          ]} />
        </div>
      </div>

      <h2 className="pt-2 text-xl font-extrabold tracking-tight [font-stretch:115%]">Everything at the dock</h2>
      <Tabs tabs={[
        {
          id: "scheduled", label: "Scheduled deliveries", count: data.scheduled.length,
          content: data.scheduled.length ? (
            <div className="space-y-4">
              {[...groups.entries()].map(([label, rows]) => (
                <section key={label}>
                  <h3 className={`mb-1.5 text-xs font-semibold uppercase tracking-wide ${label.startsWith("Overdue") ? "text-red-700" : "text-slate-500"}`}>{label}</h3>
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                    {rows.map((s) => <Delivery key={s.id} s={s} />)}
                  </ul>
                </section>
              ))}
            </div>
          ) : <Empty text="No deliveries booked yet." />,
        },
        {
          id: "pending", label: "Slot requests", count: data.pending.length,
          content: data.pending.length ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {data.pending.map((s) => <Request key={s.id} s={s} r={r} />)}
            </ul>
          ) : <Empty text="No slot requests waiting. New requests arrive here once a carrier confirms a collection." />,
        },
        {
          id: "history", label: "History", count: data.history.length,
          content: (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {HISTORY_FILTERS.map((f) => (
                  <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
                    className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${filter === f.id ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300 hover:bg-slate-100"}`}>
                    {f.label} ({data.history.filter(f.test).length})
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-3 py-2">Shipment</th><th className="px-3 py-2">Delivery slot</th><th className="px-3 py-2">Goods</th><th className="px-3 py-2">Where it is now</th><th className="px-3 py-2">Seller told</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((s) => (
                      <tr key={s.id} className="align-top">
                        <td className="px-3 py-2.5"><ShipmentLink s={s} /></td>
                        <td className="px-3 py-2.5">{slotText(s)}</td>
                        <td className="px-3 py-2.5">
                          {s.warehouse_result === "accepted" ? <span className="text-green-700"><Check className="mr-1 inline h-4 w-4" aria-hidden />Accepted {dmy(s.goods_received_at)}</span>
                            : s.warehouse_result === "mismatch" ? <span className="text-red-700"><X className="mr-1 inline h-4 w-4" aria-hidden />Rejected: {s.warehouse_note}</span>
                            : <span className="text-slate-500">Not received</span>}
                        </td>
                        <td className="px-3 py-2.5"><Stage s={s} /></td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{s.seller_told ? <>{s.seller_told.subject}<br />{dmy(s.seller_told.sent_at)}{s.seller_told.provider_id ? "" : " (Outbox)"}</> : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ),
        },
      ]} />
    </div>
  );
}
