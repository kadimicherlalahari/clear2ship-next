import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowRight, Upload } from "lucide-react";
import { AdminTools } from "@/components/AdminTools";
import { SellerScene } from "@/components/illustrations/scenes";
import { RoleHero } from "@/components/RoleHero";
import { AdminDashboard } from "@/components/dashboards/AdminDashboard";
import { CarrierDashboard } from "@/components/dashboards/CarrierDashboard";
import { ForwarderDashboard } from "@/components/dashboards/ForwarderDashboard";
import { WarehouseDashboard } from "@/components/dashboards/WarehouseDashboard";
import { adminOverview, carrierDashboard, forwarderDashboard, sellerTasks, warehouseDashboard } from "@/lib/dashboards";
import { StatusBadge } from "@/components/ui";
import { FlowStrip, RoleChain, TodoItem, TodoList, WaitingOn, type Urgency } from "@/components/dashboards/common";
import { listShipments, STATUSES } from "@/lib/shipments";

export const dynamic = "force-dynamic";

const WHO: Record<string, string> = { seller: "Seller", warehouse: "Warehouse", forwarder: "Forwarder", carrier: "Carrier", admin: "Admin" };

function when(d: Date | string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(new Date(d));
}

/** Each role gets its own home: warehouse deliveries, forwarder customs, carrier collections, admin overview; seller sees their shipments. */
export default async function Home({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; all?: string }> }) {
  const role = (await cookies()).get("c2s_role")?.value ?? "seller";
  if (role === "warehouse") return <WarehouseDashboard data={JSON.parse(JSON.stringify(await warehouseDashboard()))} />;
  if (role === "forwarder") return <ForwarderDashboard data={JSON.parse(JSON.stringify(await forwarderDashboard()))} />;
  if (role === "carrier") return <CarrierDashboard data={JSON.parse(JSON.stringify(await carrierDashboard()))} />;
  // Admin lands on the bird's-eye overview; a status filter or ?view=all opens the full shipment list.
  if (role === "admin") {
    const p = await searchParams;
    if (!p.status && !p.view) return <AdminDashboard data={JSON.parse(JSON.stringify(await adminOverview()))} />;
  }
  return <SellerDashboard searchParams={searchParams} />;
}

const LIST_LIMIT = 25;

async function SellerDashboard({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; all?: string }> }) {
  const { status, all: showAll } = await searchParams;
  const filter = STATUSES.includes(status as (typeof STATUSES)[number]) ? status : undefined;
  const [shipments, all, tasks] = await Promise.all([listShipments(filter), filter ? listShipments() : null, sellerTasks()]);
  const everything = all ?? shipments;
  const counts = new Map<string, number>();
  for (const s of everything) counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
  const n = (...st: string[]) => st.reduce((t, x) => t + (counts.get(x) ?? 0), 0);
  const shown = showAll ? shipments : shipments.slice(0, LIST_LIMIT);
  // Handed off: in progress and someone else has the next step.
  const handedOff = everything.filter((s) => s.status !== "Draft" && s.status !== "Delivered" && s.responsible_role && s.responsible_role !== "seller");
  const byRole = (role: string) => handedOff.filter((s) => s.responsible_role === role).map((s) => ({ s, text: String(s.pending_action ?? s.status).replace(/^Waiting for:\s*/i, ""), since: s.updated_at }));
  const urgency = (s: Record<string, any>): Urgency => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const h = (Date.now() - new Date(s.waiting_since).getTime()) / 36e5;
    return h >= 48 ? "late" : s.reds > 0 || h >= 24 ? "today" : "normal";
  };
  const listHref = (extra: string) => `/?${[filter ? `status=${encodeURIComponent(filter)}` : "", extra].filter(Boolean).join("&")}#list`;

  return (
    <div className="space-y-5">
      <RoleHero
        lead="Ship it. Check it."
        accent="Clear it."
        sentence="Every booking checked before customs, with the next step and who owns it, from draft to delivered."
        note="checked, not guessed!"
        scene={<SellerScene className="h-auto w-full" />}
        actions={
          <>
            <Link href="/new" className="lift inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-sky-400">
              New booking <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
            <Link href="/new?tab=excel" className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold ring-1 ring-inset ring-slate-300 hover:ring-slate-900">
              <Upload aria-hidden className="h-4 w-4" /> Upload Excel
            </Link>
          </>
        }
        stats={[
          { label: "Need you now", value: tasks.length, tone: "orange", href: "#todo" },
          { label: "In progress", value: everything.filter((s) => s.submitted_at && !["Delivered"].includes(s.status)).length },
          { label: "Drafts", value: n("Draft"), href: "/?status=Draft#list" },
          { label: "Delivered", value: n("Delivered"), href: "/?status=Delivered#list" },
        ]}
      />

      <RoleChain role="seller" />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <TodoList count={tasks.length} sub="Bookings waiting on you, most urgent first. Each says what to do and takes you straight to it."
          empty="Nothing needs you right now. We'll alert you the moment something does.">
          {tasks.map((s) => {
            const fix = fixAnchor(s);
            return (
              <TodoItem key={s.id} s={s} urgency={urgency(s)} waited={s.waiting_since} title={s.pending_action}
                facts={<>{s.origin_city} → {s.destination_city} · <StatusBadge status={s.status} /></>}
                why={
                  <>
                    {s.customs_reason ? <>Customs said: <q className="italic">{s.customs_reason}</q></>
                      : s.warehouse_note && s.status === "Mismatch" ? <>Warehouse said: <q className="italic">{s.warehouse_note}</q></>
                      : s.top_issue}
                    {(s.reds > 0 || s.ambers > 0) && (
                      <span className="ml-2 inline-flex gap-1 align-middle text-xs">
                        {s.reds > 0 && <span className="rounded bg-red-600 px-1.5 py-0.5 font-bold text-white">{s.reds} RED</span>}
                        {s.ambers > 0 && <span className="rounded bg-amber-400 px-1.5 py-0.5 font-bold text-amber-950">{s.ambers} AMBER</span>}
                      </span>
                    )}
                  </>
                }>
                <Link href={`/shipments/${s.id}#${fix.hash}`} className="lift inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                  {fix.label} <ArrowRight aria-hidden className="h-4 w-4" />
                </Link>
              </TodoItem>
            );
          })}
        </TodoList>
        <div className="space-y-5">
          <FlowStrip title="Your bookings" sub="Where all your bookings are right now." steps={[
            { label: "Drafts to finish", n: n("Draft") },
            { label: "Need fixing", n: n("Action required", "Mismatch", "On hold", "Rejected"), mine: true },
            { label: "Collection and warehouse", n: n("Docs submitted", "Warehouse accepted") },
            { label: "With customs", n: n("Ready for customs", "Declaration submitted") },
            { label: "Cleared and delivered", n: n("Cleared", "Delivered"), tone: "green" },
          ]} />
          <WaitingOn groups={[
            { who: "Carrier", what: "collection", items: byRole("carrier") },
            { who: "Warehouse", what: "slot and goods check", items: byRole("warehouse") },
            { who: "Forwarder", what: "customs", items: byRole("forwarder") },
            { who: "Admin", what: "follow-up", items: byRole("admin") },
          ]} />
        </div>
      </div>

      <span id="list" className="block scroll-mt-28" />
      <h2 className="pt-2 text-xl font-extrabold tracking-tight [font-stretch:115%]">All your shipments</h2>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-1.5">
        <Link href="/?view=all#list" className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${!filter ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300 hover:bg-slate-100"}`}>
          All ({everything.length})
        </Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`/?status=${encodeURIComponent(s)}#list`}
            className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${filter === s ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300 hover:bg-slate-100"}`}>
            {s} ({counts.get(s) ?? 0})
          </Link>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Shipment</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Next step</th>
              <th className="px-4 py-2.5">Who has it</th>
              <th className="px-4 py-2.5">Problems</th>
              <th className="px-4 py-2.5">Last update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shipments.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No shipments{filter ? ` with status "${filter}"` : ""} yet.</td></tr>
            )}
            {shown.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/shipments/${s.id}`} className="font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline">{s.id}</Link>
                  <div className="text-xs text-slate-500">
                    {s.seller_name ?? "No seller yet"} · {s.origin_city ?? "?"} → {s.destination_city ?? "?"}
                  </div>
                </td>
                <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                <td className="max-w-xs px-4 py-3 text-slate-700">{s.pending_action ?? "–"}</td>
                <td className="px-4 py-3">
                  {s.responsible_role === "seller"
                    ? <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-inset ring-sky-200"><span className="h-1.5 w-1.5 rounded-full bg-sky-500" />You</span>
                    : s.responsible_role ? WHO[s.responsible_role] ?? s.responsible_role : "–"}
                </td>
                <td className="px-4 py-3 text-xs">
                  {s.reds > 0 && <span className="mr-1 rounded bg-red-600 px-1.5 py-0.5 font-bold text-white">{s.reds} RED</span>}
                  {s.ambers > 0 && <span className="rounded bg-amber-400 px-1.5 py-0.5 font-bold text-amber-950">{s.ambers} AMBER</span>}
                  {!s.reds && !s.ambers && <span className="text-slate-400">None</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{when(s.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!showAll && shipments.length > LIST_LIMIT && (
          <div className="border-t border-slate-100 px-4 py-3 text-center">
            <Link href={listHref("all=1")} className="text-sm font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline">
              Show all {shipments.length} (showing the {LIST_LIMIT} most recent)
            </Link>
          </div>
        )}
      </div>

      <AdminTools />
    </div>
  );
}

/** Where on the shipment page the seller fixes this kind of task. */
function fixAnchor(s: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (["On hold", "Rejected"].includes(s.customs_status ?? "")) return { hash: "customs-reply", label: "Reply to customs" };
  if (s.carrier_status === "declined") return { hash: "carrier", label: "Choose a carrier" };
  if (["proposed", "declined"].includes(s.appointment_status ?? "")) return { hash: "confirmations", label: "Answer the slot" };
  return { hash: "checks", label: "Fix it" };
}
