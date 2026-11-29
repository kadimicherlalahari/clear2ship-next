"use client";
import { ArrowUp, Check, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { sampleChatMessages } from "@/lib/sampleBooking";
import { BookingForm, toFormValues, type FormBooking } from "./BookingForm";
import { CheckView, type CheckLike } from "./CheckView";
import { api, ErrorNote, postJson } from "./ui";

type Msg = { role: "seller" | "app"; content: string };
type Reply = { shipmentId: string; reply: string; fallback?: boolean; complete: boolean; result?: CheckLike };

export function Chat({ shipmentId: initialId = null, initialMessages = [], onReply, side = false }: { shipmentId?: string | null; initialMessages?: Msg[]; onReply?: () => void; side?: boolean }) {
  const [shipmentId, setShipmentId] = useState<string | null>(initialId);
  const [messages, setMessages] = useState<Msg[]>(initialMessages.length ? initialMessages : [{
    role: "app",
    content: "Hi! Tell me about your shipment in your own words: where it's going, when it's ready, how many pallets and cartons, and what's in it. I'll only ask for what's missing.",
  }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<CheckLike | null>(null);
  const [fallback, setFallback] = useState<FormBooking | null>(null);
  const [fallbackEmail, setFallbackEmail] = useState("");
  const box = useRef<HTMLDivElement>(null);
  // Keep the newest message in view inside the chat box (without scrolling the page).
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [messages, busy]);

  async function send(sample?: string) {
    const message = (sample ?? text).trim();
    if (!message || busy) return;
    setText(""); setErr(null); setBusy(true);
    setMessages((m) => [...m, { role: "seller", content: message }]);
    try {
      const r = await postJson<Reply>("/api/chat", { shipmentId, message });
      setShipmentId(r.shipmentId);
      setMessages((m) => [...m, { role: "app", content: r.reply }]);
      if (r.result) setResult(r.result);
      onReply?.();
      if (r.fallback) {
        const b = await api<{ shipment: Record<string, unknown>; items: Record<string, unknown>[] }>(`/api/shipments/${r.shipmentId}`);
        setFallback(toFormValues(b.shipment, b.items));
        setFallbackEmail(String(b.shipment.seller_email ?? ""));
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const fresh = !side && !shipmentId && messages.length === 1;

  return (
    <div className="space-y-4">
      <div ref={box} aria-live="polite" className={`${side ? "max-h-[50vh] min-h-40 rounded-xl border border-slate-200 bg-white" : "max-h-[60vh] rounded-xl bg-slate-50"} space-y-3 overflow-y-auto p-4`}>
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "seller" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${m.role === "seller" ? "rounded-br-md bg-slate-900 text-white" : "rounded-bl-md bg-white text-slate-900 ring-1 ring-slate-200"}`}>
              {m.content}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start" role="status">
            <span className="sr-only">Reading your message…</span>
            <span aria-hidden className="inline-flex gap-1 rounded-2xl rounded-bl-md bg-white px-3.5 py-3 ring-1 ring-slate-200">
              {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />)}
            </span>
          </div>
        )}
      </div>

      {fresh && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Mention these and you&apos;re done</h3>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm text-slate-700">
              {["Where it's going", "When it's ready", "Pallets and cartons", "What's inside"].map((x) => (
                <li key={x} className="flex items-center gap-1.5"><Check className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />{x}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Forget something? It will ask. Write it however you like.</p>
          </div>
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Sparkles className="h-4 w-4 text-sky-600" aria-hidden />Or send a sample in one click</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {sampleChatMessages().map((m) => (
                <button key={m.label} type="button" disabled={busy} onClick={() => send(m.text)}
                  className="lift group rounded-xl bg-white p-3 text-left ring-1 ring-slate-200 hover:ring-slate-900 disabled:opacity-60">
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">
                    {m.label}
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 group-hover:bg-sky-500"><ArrowUp className="h-3.5 w-3.5" aria-hidden /></span>
                  </span>
                  <span className="mt-1 line-clamp-2 text-xs text-slate-500">&ldquo;{m.text}&rdquo;</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label htmlFor="chat-input" className="sr-only">Message</label>
        <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 transition focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500">
          <textarea
            id="chat-input"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={shipmentId ? "Type your answer…" : 'e.g. "3 pallets of mugs to Frankfurt…"'}
            className="min-h-11 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm placeholder:text-slate-500 focus:outline-none"
          />
          <button type="submit" disabled={busy || !text.trim()} aria-label="Send"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900 text-white transition hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500">
            <ArrowUp className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {!side && <p className="mt-1.5 px-2 text-xs text-slate-500">Enter to send, Shift + Enter for a new line.</p>}
      </form>
      <ErrorNote text={err} />

      {shipmentId && !onReply && (
        <p className="text-sm text-slate-600">
          Saved as draft <Link className="font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline" href={`/shipments/${shipmentId}`}>{shipmentId}</Link>. Upload documents and submit from the shipment page.
        </p>
      )}

      {result && !onReply && (
        <div className="rounded-xl bg-slate-50 p-4">
          <h3 className="mb-2 text-sm font-semibold">Latest check</h3>
          <CheckView check={result} />
        </div>
      )}

      {fallback && shipmentId && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h3 className="mb-1 text-sm font-semibold">Step-by-step form</h3>
          <p className="mb-3 text-sm text-slate-700">The chat couldn&apos;t read your message, so fill in the details here instead.</p>
          <BookingForm initial={fallback} initialEmail={fallbackEmail} submitLabel="Save and check" onSubmit={async (booking, email) => {
            await postJson(`/api/shipments/${shipmentId}`, { booking, seller_email: email }, "PUT");
            window.location.href = `/shipments/${shipmentId}`;
          }} />
        </div>
      )}
    </div>
  );
}
