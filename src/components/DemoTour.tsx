"use client";
import { ArrowLeft, ArrowRight, Compass, RotateCcw, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { switchRole, useRole } from "./RoleSwitcher";
import { postJson } from "./ui";

/**
 * The reviewer tour: a welcome card on the seller home, then a slim bar that walks through one
 * booking's journey across every role. Progress is kept in this browser only.
 */
const STEPS = [
  { role: "seller", path: "/new?tab=form", who: "Seller", title: "Book a shipment with mistakes",
    hint: "Press “Fill sample: has 3 mistakes to fix”, then “Create booking and check”. Every problem gets a fix right below it: try one." },
  { role: "carrier", path: "/", who: "Carrier", title: "Confirm a collection",
    hint: "Collection requests wait here (BK-113 is one). Confirm or decline: the seller is alerted straight away." },
  { role: "warehouse", path: "/", who: "Warehouse", title: "Book a delivery slot and check the goods",
    hint: "Accept a slot request, propose another time, or accept or reject goods that arrived." },
  { role: "forwarder", path: "/", who: "Freight forwarder", title: "Read a customs email",
    hint: "Open BK-108 under “Emails to confirm”: AI suggests the status, a person confirms it. On BK-107 you can paste a sample email." },
  { role: "seller", path: "/alerts", who: "Seller", title: "See what the seller was told",
    hint: "Every update arrives here (and by email and Telegram), with one-click actions, e.g. BK-114: book the next carrier." },
  { role: "admin", path: "/", who: "Admin", title: "The whole operation at a glance",
    hint: "Every booking across all roles: what's stuck, which checks fail most, and who has to act." },
] as const;

const KEY = "c2s_tour";
type State = { step: number; hidden: boolean }; // step 0 = not started

export function DemoTour() {
  const router = useRouter();
  const path = usePathname();
  const role = useRole();
  const [st, setSt] = useState<State | null>(null);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    try { setSt({ step: 0, hidden: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }); } catch { setSt({ step: 0, hidden: false }); }
  }, []);
  if (!st) return null;

  const save = (next: State) => { setSt(next); localStorage.setItem(KEY, JSON.stringify(next)); };
  const go = (step: number) => {
    const s = STEPS[step - 1];
    save({ step, hidden: false });
    switchRole(s.role);
    router.push(s.path);
    router.refresh();
  };
  const reset = async () => {
    if (!confirm("Put every sample shipment back to its starting state and remove the bookings you created?")) return;
    setResetting(true);
    try { await postJson("/api/admin/reset", {}); router.refresh(); } catch (e) { alert((e as Error).message); } finally { setResetting(false); }
  };

  if (st.hidden) {
    return (
      <button type="button" onClick={() => save({ ...st, hidden: false })}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg hover:bg-slate-800">
        <Compass aria-hidden className="h-4 w-4" /> Reviewer tour
      </button>
    );
  }

  // Not started: the welcome card, on the seller's home page only.
  if (st.step === 0) {
    if (path !== "/" || (role !== "seller")) return null;
    return (
      <section aria-labelledby="welcome-title" className="mb-5 rounded-[2rem] bg-slate-900 p-6 text-white shadow-md sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <p className="hand text-2xl text-sky-300">Welcome, reviewer!</p>
          <button type="button" onClick={() => save({ ...st, hidden: true })} aria-label="Hide the tour" className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white">
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        <h2 id="welcome-title" className="mt-1 max-w-3xl text-2xl font-extrabold leading-tight [font-stretch:115%] sm:text-3xl">
          Clear2Ship catches export paperwork mistakes before they reach customs.
        </h2>
        <p className="mt-3 max-w-3xl text-sm text-slate-300 sm:text-base">
          A wrong HS code, a value that doesn&apos;t add up, or a missing packing list can hold goods at the border for days.
          Here, <b className="text-white">AI reads</b> the chat, invoices and customs emails, <b className="text-white">fixed rules check</b> every booking (R-01 to R-10),
          and <b className="text-white">people confirm</b> each step: seller, carrier, warehouse and forwarder. Nothing is ever sent to customs automatically.
        </p>
        <ol className="mt-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((s, i) => (
            <li key={i}>
              <button type="button" onClick={() => go(i + 1)}
                className="h-full w-full rounded-2xl bg-white/5 p-3 text-left ring-1 ring-inset ring-white/10 transition hover:bg-white/10">
                <span className="text-xs font-semibold uppercase tracking-wide text-sky-300">{i + 1} · {s.who}</span>
                <span className="mt-1 block text-sm font-semibold">{s.title}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => go(1)}
            className="lift inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-sky-400">
            Start the 2-minute tour <ArrowRight aria-hidden className="h-4 w-4" />
          </button>
          <span className="text-xs text-slate-400">
            All data is sample data. Bookings you make are only visible in your browser.{" "}
            <button type="button" onClick={reset} disabled={resetting} className="font-semibold text-slate-200 underline underline-offset-2 hover:text-white">
              {resetting ? "Resetting…" : "Reset the demo"}
            </button>
          </span>
        </div>
      </section>
    );
  }

  // During the tour: a slim bar on every page.
  const cur = STEPS[st.step - 1];
  const here = role === cur.role;
  return (
    <section aria-label="Reviewer tour" className="mb-5 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-md sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-300">
            Tour · step {st.step} of {STEPS.length} · as {cur.who}
          </p>
          <p className="text-sm"><b>{cur.title}.</b> <span className="text-slate-300">{cur.hint}</span></p>
          {!here && (
            <button type="button" onClick={() => go(st.step)} className="mt-1 text-xs font-semibold text-sky-300 underline underline-offset-2">
              Switch to {cur.who} for this step
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => (st.step > 1 ? go(st.step - 1) : save({ step: 0, hidden: false }))} aria-label="Previous step"
            className="rounded-full p-2 text-slate-300 ring-1 ring-inset ring-white/15 hover:bg-white/10 hover:text-white">
            <ArrowLeft aria-hidden className="h-4 w-4" />
          </button>
          {st.step < STEPS.length ? (
            <button type="button" onClick={() => go(st.step + 1)}
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-sky-400">
              Next: {STEPS[st.step].who} <ArrowRight aria-hidden className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" onClick={() => { save({ step: 0, hidden: true }); switchRole("seller"); router.push("/"); router.refresh(); }}
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-sky-400">
              Finish the tour
            </button>
          )}
          <button type="button" onClick={reset} disabled={resetting} aria-label="Reset the demo" title="Reset the demo"
            className="rounded-full p-2 text-slate-300 ring-1 ring-inset ring-white/15 hover:bg-white/10 hover:text-white disabled:opacity-50">
            <RotateCcw aria-hidden className={`h-4 w-4 ${resetting ? "animate-spin" : ""}`} />
          </button>
          <button type="button" onClick={() => save({ ...st, hidden: true })} aria-label="Hide the tour"
            className="rounded-full p-2 text-slate-300 ring-1 ring-inset ring-white/15 hover:bg-white/10 hover:text-white">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
