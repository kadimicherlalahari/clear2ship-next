"use client";
import { ClipboardList, FileSpreadsheet, MessageSquareText, ShieldCheck, Truck, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookingForm, toFormValues } from "@/components/BookingForm";
import { Chat } from "@/components/Chat";
import { ExcelUpload } from "@/components/ExcelUpload";
import { useRole } from "@/components/RoleSwitcher";
import { postJson } from "@/components/ui";

const TABS = [
  { id: "chat", label: "Chat", Icon: MessageSquareText, blurb: "Describe it in your own words. It asks for anything missing.", best: "One shipment, quickest start" },
  { id: "form", label: "Form", Icon: ClipboardList, blurb: "Fill in each field yourself, one booking at a time.", best: "When the details are in front of you" },
  { id: "excel", label: "Upload Excel", Icon: FileSpreadsheet, blurb: "Drop in our spreadsheet template with several bookings.", best: "Many shipments at once" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const NEXT = [
  { Icon: ShieldCheck, title: "Checked straight away", text: "Every booking runs through 10 rules and gets a RED, AMBER or GREEN result." },
  { Icon: Wrench, title: "You fix what's flagged", text: "Each problem says what's wrong and how to put it right." },
  { Icon: Truck, title: "Nothing ships yet", text: "It's saved as a draft. You add documents and submit when you're ready." },
];

export default function NewBooking() {
  const [tab, setTab] = useState<Tab>("chat");
  const router = useRouter();
  const role = useRole();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // New bookings are for sellers: other roles go to their dashboard.
  useEffect(() => {
    if (role !== "seller" && role !== "admin") { router.replace("/"); router.refresh(); }
  }, [role, router]);

  // Open a tab from the link, e.g. /new?tab=excel
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (TABS.some((x) => x.id === t)) setTab(t as Tab);
  }, []);
  const choose = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", t === "chat" ? "/new" : `/new?tab=${t}`);
  };
  // Arrow keys move between the three ways, like any tab list.
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + TABS.length) % TABS.length;
    choose(TABS[n].id);
    tabRefs.current[n]?.focus();
  };
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-4xl sm:text-5xl">New <span className="text-sky-600">booking.</span></h1>
        <p className="max-w-xl text-base text-slate-600">Pick the way that suits you. All three end up in the same place: a draft booking, checked for mistakes before anything goes to customs.</p>
      </div>

      <div role="tablist" aria-label="How to add the booking" className="grid gap-3 sm:grid-cols-3">
        {TABS.map((t, i) => {
          const on = tab === t.id;
          return (
            <button key={t.id} ref={(el) => { tabRefs.current[i] = el; }} id={`tab-${t.id}`} role="tab" type="button"
              aria-selected={on} aria-controls="method-panel" tabIndex={on ? 0 : -1}
              onClick={() => choose(t.id)} onKeyDown={(e) => onKey(e, i)}
              className={`group relative flex items-center gap-3 rounded-xl p-3 text-left sm:items-start sm:p-4 transition duration-150 ${on
                ? "bg-white shadow-md ring-2 ring-slate-900"
                : "lift bg-white/70 ring-1 ring-slate-200 hover:bg-white"}`}>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors ${on ? "bg-sky-500 text-slate-900" : "bg-slate-100 text-slate-700 group-hover:bg-sky-50"}`}>
                <t.Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-bold tracking-tight text-slate-900">{t.label}</span>
                <span className="mt-0.5 hidden text-sm text-slate-600 sm:block">{t.blurb}</span>
                <span className={`mt-1 inline-block rounded-full sm:mt-2 px-2.5 py-0.5 text-xs font-medium ${on ? "bg-sky-50 text-sky-800" : "bg-slate-100 text-slate-600"}`}>{t.best}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section id="method-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}
        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="sr-only">{current.label}</h2>
        {tab === "chat" && <Chat />}
        {tab === "form" && (
          <BookingForm samples initial={toFormValues(null)} submitLabel="Create booking and check" onSubmit={async (booking, email) => {
            const r = await postJson<{ id: string }>("/api/shipments", { booking, seller_email: email });
            router.push(`/shipments/${r.id}`);
          }} />
        )}
        {tab === "excel" && <ExcelUpload />}
      </section>

      <section aria-labelledby="after-heading" className="rounded-2xl bg-slate-100 p-5 sm:p-6">
        <h2 id="after-heading" className="text-lg font-bold tracking-tight">What happens after you send it</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {NEXT.map((s) => (
            <li key={s.title} className="flex gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-slate-900 ring-1 ring-slate-200">
                <s.Icon className="h-4 w-4" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">{s.title}</span>
                <span className="block text-sm text-slate-600">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
