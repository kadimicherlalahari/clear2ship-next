"use client";
import { Download, FileSpreadsheet, Sparkles, UploadCloud, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckView, type CheckLike } from "./CheckView";
import { api, Button, ErrorNote, LevelBadge } from "./ui";

type Result = { id: string; skipped?: string; note?: string } & Partial<CheckLike>;
type Resp = { results: Result[]; warnings: string[]; errors: string[] };

/** Excel upload of the Bookings and Items sheets (a sub-tab of New booking). */
export function ExcelUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resp, setResp] = useState<Resp | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const router = useRouter();

  const [drag, setDrag] = useState(false);

  async function upload(f: File | null = file) {
    if (!f) return;
    setBusy(true); setErr(null); setResp(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await api<Resp>("/api/upload-excel", { method: "POST", body: fd });
      // One booking: go straight to it. Several: show the list, each with its own link.
      const saved = r.results.filter((x) => !x.skipped);
      if (saved.length === 1 && r.results.length === 1 && !r.errors.length) { router.push(`/shipments/${saved[0].id}`); return; }
      setResp(r);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  /** Fetch the filled-in sample workbook and upload it, so a first-timer sees results without making a file. */
  async function trySample() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/sample-workbook");
      if (!r.ok) throw new Error("Couldn't load the sample file. Please try again.");
      const f = new File([await r.blob()], "clear2ship_sample.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      setFile(f);
      await upload(f);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  function pick(f: File | null | undefined) {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".xlsx")) { setErr("Please choose an Excel file ending in .xlsx."); return; }
    setErr(null); setResp(null); setFile(f);
  }

  const counts = { RED: 0, AMBER: 0, GREEN: 0 };
  for (const r of resp?.results ?? []) if (!r.skipped && r.overall) counts[r.overall]++;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          className={`flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition ${drag
            ? "border-sky-500 bg-sky-50" : file ? "border-slate-300 bg-white" : "border-slate-300 bg-slate-50 hover:border-slate-900 hover:bg-white"}`}>
          <input type="file" accept=".xlsx" aria-label="Excel file" className="sr-only"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          {file ? (
            <>
              <FileSpreadsheet className="h-9 w-9 text-green-700" aria-hidden />
              <span className="text-sm font-semibold text-slate-900">{file.name}</span>
              <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · click to choose a different file</span>
            </>
          ) : (
            <>
              <span className="grid h-12 w-12 place-items-center rounded-full bg-white ring-1 ring-slate-200"><UploadCloud className="h-6 w-6 text-slate-700" aria-hidden /></span>
              <span className="text-sm font-semibold text-slate-900">Drop your Excel file here, or <span className="underline decoration-sky-500 decoration-2 underline-offset-4">browse</span></span>
              <span className="text-xs text-slate-500">The Clear2Ship template (.xlsx) with Bookings and Items sheets</span>
            </>
          )}
        </label>

        <div className="space-y-3">
          <button type="button" onClick={trySample} disabled={busy}
            className="lift flex w-full items-start gap-3 rounded-xl bg-white p-4 text-left ring-1 ring-slate-200 hover:ring-slate-900 disabled:opacity-60">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sky-500 text-slate-900"><Sparkles className="h-4 w-4" aria-hidden /></span>
            <span>
              <span className="block text-sm font-semibold text-slate-900">New here? Try our sample file</span>
              <span className="block text-xs text-slate-500">Uploads 3 bookings in one click: one passes, one has mistakes, one needs a check.</span>
            </span>
          </button>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">Making your own?</p>
            <p className="text-xs text-slate-500">Start from the template so the columns match. One row per booking, one row per item.</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href="/bookings_template.xlsx" className="inline-flex items-center gap-1 font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline"><Download className="h-4 w-4" aria-hidden />Blank template</a>
              <a href="/api/sample-workbook" className="inline-flex items-center gap-1 font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline"><Download className="h-4 w-4" aria-hidden />Filled-in sample</a>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!file || busy} onClick={() => upload()}>{busy ? "Checking…" : file ? "Upload and check" : "Choose a file first"}</Button>
        {file && !busy && (
          <Button variant="ghost" onClick={() => { setFile(null); setResp(null); setErr(null); }}><X className="h-4 w-4" aria-hidden />Clear</Button>
        )}
        <span className="text-xs text-slate-500">Each booking is checked and saved as a draft. Nothing is booked.</span>
      </div>
      <ErrorNote text={err} />

      {resp && (
        <div className="border-t border-slate-200 pt-5">
          <h3 className="mb-3 text-lg font-bold tracking-tight">{`${resp.results.length} booking${resp.results.length === 1 ? "" : "s"} checked: ${counts.RED} red, ${counts.AMBER} amber, ${counts.GREEN} green`}</h3>
          {resp.errors.map((e) => <ErrorNote key={e} text={e} />)}
          {resp.warnings.map((w) => (
            <p key={w} className="mb-2 flex items-start gap-2 text-sm"><LevelBadge level="WARNING" /> {w}</p>
          ))}
          <ul className="divide-y divide-slate-100">
            {resp.results.map((r) => (
              <li key={r.id} className="py-2">
                {r.skipped ? (
                  <p className="text-sm text-slate-600"><b>{r.id}</b>: {r.skipped}</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <LevelBadge level={r.overall ?? ""} />
                      <Link href={`/shipments/${r.id}`} className="font-semibold text-slate-900 decoration-sky-500 decoration-2 underline-offset-4 hover:underline focus-visible:underline">{r.id}</Link>
                      <span className="flex-1 text-sm text-slate-700">{r.headline}</span>
                      <Button variant="ghost" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                        {open === r.id ? "Hide details" : "Details"}
                      </Button>
                    </div>
                    {r.note && <p className="mt-1 text-sm text-slate-600">{r.note}</p>}
                    {open === r.id && <div className="mt-2"><CheckView check={r as CheckLike} /></div>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
