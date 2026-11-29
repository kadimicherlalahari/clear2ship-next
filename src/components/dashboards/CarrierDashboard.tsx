"use client";
import { useState } from "react";
import { CarrierScene } from "../illustrations/scenes";
import { RoleHero } from "../RoleHero";
import { Button, postJson, StatusBadge } from "../ui";
import {
  dayName, dmy, Empty, inputCls, kg, RoleChain, RowMessage, ShipmentLink, Tabs, TodoItem, TodoList, todayIso, useRowAction, WaitingOn, WeekPlan,
  type Row, type Urgency,
} from "./common";

type Data = { requests: Row[]; scheduled: Row[]; history: Row[] };
const CARRIER_NAMES = ["Carrier A", "Carrier B", "Carrier C"];

/** Confirm a collection (date, time, booking ref) or decline it with a reason. */
function RequestForm({ s, r }: { s: Row; r: ReturnType<typeof useRowAction> }) {
  const [date, setDate] = useState(dmy(s.collection_date));
  const [time, setTime] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const post = (act: string, done: string) =>
    r.run(s.id, () => postJson(`/api/shipments/${s.id}/actions`, { action: "carrier-response", act, pickup_date: date, pickup_time: time, ref, note }), done);
  return (
    <div className="rounded-xl bg-slate-50 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input className={`${inputCls} w-28`} value={date} onChange={(e) => setDate(e.target.value)} placeholder="DD-MM-YYYY" aria-label="Collection date" />
        <input className={`${inputCls} w-20`} value={time} onChange={(e) => setTime(e.target.value)} placeholder="Time" aria-label="Collection time" />
        <input className={`${inputCls} w-28`} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Booking ref" aria-label="Booking reference" />
        <Button disabled={r.busy === s.id} onClick={() => post("confirm", "Collection confirmed. The warehouse has been asked for a slot where needed.")}>Confirm collection</Button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <input className={`${inputCls} min-w-[10rem] flex-1`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason, if declining" aria-label="Reason for declining" />
        <Button variant="danger" disabled={r.busy === s.id} onClick={() => post("decline", "Declined. The seller has been told.")}>Decline</Button>
      </div>
      <RowMessage id={s.id} msg={r.msg} />
    </div>
  );
}

function Request({ s, r }: { s: Row; r: ReturnType<typeof useRowAction> }) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-[9rem]"><ShipmentLink s={s} /><p className="text-xs font-medium text-slate-700">{s.selected_carrier}</p></div>
        <div className="min-w-[12rem] flex-1 text-sm">
          <p><b>Collect {dayName(s.collection_date)}</b>, {s.collection_window}</p>
          <p className="text-xs text-slate-600">{s.origin_city}, UK → {s.destination_city}, {s.destination_country} ({s.destination_type})</p>
        </div>
        <div className="text-sm"><p><b>{s.pallets}</b> pallets · <b>{s.cartons}</b> cartons · {kg(s.gross_weight_kg)}</p><p className="text-xs text-slate-500">{s.goods}</p></div>
      </div>
      <div className="mt-2"><RequestForm s={s} r={r} /></div>
    </li>
  );
}

export function CarrierDashboard({ data }: { data: Data }) {
  const r = useRowAction();
  const [carrier, setCarrier] = useState("All");
  const mine = (rows: Row[]) => rows.filter((s) => carrier === "All" || s.selected_carrier === carrier || (s.carrier_note ?? "").startsWith(carrier));
  const today = todayIso();
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : "");
  const requests = mine(data.requests).map((s) => {
    const d = d10(s.collection_date);
    return { s, urgency: (d && d < today ? "late" : d === today ? "today" : d === tomorrow ? "soon" : "normal") as Urgency };
  });
  const pickups = mine(data.scheduled).filter((s) => d10(s.carrier_pickup_date) === today);
  const rank: Record<Urgency, number> = { late: 0, today: 1, soon: 2, normal: 3 };
  requests.sort((a, b) => rank[a.urgency] - rank[b.urgency] || d10(a.s.collection_date).localeCompare(d10(b.s.collection_date)));
  return (
    <div className="space-y-5">
      <RoleHero
        lead="Pick up. Move."
        accent="Deliver."
        sentence="Collection requests from sellers to confirm or decline, and the collections you've booked."
        note="on the road!"
        noteAt="bottom-left"
        scene={<CarrierScene className="h-auto w-full" />}
        stats={[
          { label: "On your to-do", value: requests.length + pickups.length, tone: "orange", href: "#todo" },
          { label: "Requests to answer", value: mine(data.requests).length },
          { label: "Collections booked", value: mine(data.scheduled).length },
          { label: "Pallets booked", value: mine(data.scheduled).reduce((t, s) => t + Number(s.pallets ?? 0), 0) },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RoleChain role="carrier" />
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">Carrier
          <select className={`${inputCls} rounded-full px-3`} value={carrier} onChange={(e) => setCarrier(e.target.value)}>
            <option>All</option>{CARRIER_NAMES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <TodoList count={requests.length + pickups.length} sub="Collections to answer, and the ones to pick up today." empty="No collection requests to answer and nothing to pick up today.">
          {pickups.map((s) => (
            <TodoItem key={`p-${s.id}`} s={s} urgency="today" title={`Collect at ${s.carrier_pickup_time ?? "the booked time"} in ${s.origin_city}`}
              facts={<>{s.pallets} pallets · {s.cartons} cartons · {kg(s.gross_weight_kg)} · ref {s.carrier_ref}</>}
              why={<>Deliver to {s.destination_city}, {s.destination_country}{s.appointment_status === "confirmed" ? <>: warehouse slot <b>{dmy(s.appointment_date)} {s.appointment_time}</b> ({s.appointment_ref})</> : s.appointment_status === "not_needed" ? " (business address, no slot needed)" : <>: warehouse slot <b>not confirmed yet</b></>}.</>} />
          ))}
          {requests.map(({ s, urgency }) => (
            <TodoItem key={`r-${s.id}`} s={s} urgency={urgency} waited={s.updated_at} waitedLabel="since asked"
              title={`Confirm or decline: collect ${dayName(s.collection_date)}, ${s.collection_window ?? ""}`}
              facts={<>{s.selected_carrier} · {s.pallets} pallets · {kg(s.gross_weight_kg)}</>}
              why={<>{s.origin_city}, UK → {s.destination_city}, {s.destination_country} ({s.destination_type}). <span className="text-slate-500">{s.goods}</span></>}>
              <RequestForm s={s} r={r} />
            </TodoItem>
          ))}
        </TodoList>
        <div className="space-y-5">
          <WeekPlan title="Collection plan" rows={mine(data.scheduled)} dateOf={(s) => d10(s.carrier_pickup_date)} unit="collections" today={today} />
          <WaitingOn groups={[
            { who: "Warehouse", what: "to give a delivery slot", items: mine(data.scheduled).filter((s) => ["requested", "proposed"].includes(s.appointment_status ?? "")).map((s) => ({ s, text: `${s.destination_city}: slot ${s.appointment_status}`, since: s.carrier_confirmed_at ?? s.updated_at })) },
          ]} />
        </div>
      </div>

      <h2 className="pt-2 text-xl font-extrabold tracking-tight [font-stretch:115%]">All collections</h2>
      <Tabs initial="scheduled" tabs={[
        {
          id: "requests", label: "Collection requests", count: mine(data.requests).length,
          content: mine(data.requests).length
            ? <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{mine(data.requests).map((s) => <Request key={s.id} s={s} r={r} />)}</ul>
            : <Empty text="No collection requests waiting." />,
        },
        {
          id: "scheduled", label: "Booked collections", count: mine(data.scheduled).length,
          content: mine(data.scheduled).length ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {mine(data.scheduled).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-4 px-4 py-3 text-sm">
                  <div className="w-28"><p className="font-semibold">{dayName(s.carrier_pickup_date)}</p><p className="text-xs text-slate-500">{s.carrier_pickup_time} · {s.carrier_ref}</p></div>
                  <div className="min-w-[9rem]"><ShipmentLink s={s} /></div>
                  <div className="flex-1">{s.origin_city} → {s.destination_city} · {s.pallets} pallets · {kg(s.gross_weight_kg)}</div>
                  <div className="text-xs text-slate-600">Delivery slot: {s.appointment_status === "confirmed" ? `${dmy(s.appointment_date)} ${s.appointment_time} (${s.appointment_ref})` : s.appointment_status === "not_needed" ? "not needed" : s.appointment_status ?? "not requested yet"}</div>
                  <StatusBadge status={s.status} />
                </li>
              ))}
            </ul>
          ) : <Empty text="No collections booked." />,
        },
        {
          id: "history", label: "History", count: mine(data.history).length,
          content: (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {mine(data.history).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-4 px-4 py-2.5 text-sm">
                  <div className="min-w-[9rem]"><ShipmentLink s={s} /></div>
                  <div className="flex-1">{s.selected_carrier ?? s.carrier_note?.split(":")[0]} · {s.carrier_status}{s.carrier_status === "declined" ? `: ${s.carrier_note?.split(": ").slice(1).join(": ")}` : ""}</div>
                  <StatusBadge status={s.status} />
                </li>
              ))}
            </ul>
          ),
        },
      ]} />
    </div>
  );
}
