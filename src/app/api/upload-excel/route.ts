import { currentActor, handler, HttpError, requireRole } from "@/lib/api";
import { q } from "@/lib/db";
import { parseBookingsWorkbook } from "@/lib/excel";
import { currentSandbox } from "@/lib/sandbox";
import { createShipment, logEvent, recheck, runAllChecks, getShipment, storeBooking } from "@/lib/shipments";

/** Excel upload: every booking is checked with the same rules (no AI) and saved as a Draft. */
export const POST = handler(async (req) => {
  const actor = await currentActor();
  requireRole(actor, "seller", "admin");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Please choose an Excel file.");
  if (!/\.xlsx$/i.test(file.name)) throw new HttpError(400, "Please upload an .xlsx file in the Clear2Ship template format.");
  let parsed;
  try {
    parsed = await parseBookingsWorkbook(await file.arrayBuffer());
  } catch {
    throw new HttpError(400, "We couldn't open that file. Please upload an .xlsx file in the Clear2Ship template format.");
  }
  if (parsed.errors.length && !parsed.bookings.length) return { results: [], warnings: parsed.warnings, errors: parsed.errors };

  const sandbox = (await currentSandbox()) ?? null;
  const results = [];
  for (const raw of parsed.bookings) {
    let id = String(raw.id);
    let note: string | undefined;
    let existing: { status?: string; sandbox?: string | null } | undefined = (await q("SELECT status, sandbox FROM shipments WHERE id = $1", [id]))[0];
    // Someone else's booking (a shared sample, or another visitor's) is never replaced either.
    const othersDraft = !!existing && existing.status === "Draft" && (existing.sandbox ?? null) !== sandbox;
    if (existing && (existing.status !== "Draft" || othersDraft)) {
      // A submitted shipment is never changed by an upload, but the uploaded booking is still checked:
      // it's saved under the next free id (BK-001 → BK-001-2) and the seller is told.
      const taken = new Set((await q("SELECT id FROM shipments WHERE id LIKE $1", [`${id}-%`])).map((r) => r.id));
      let n = 2;
      while (taken.has(`${id}-${n}`)) n++;
      note = othersDraft
        ? `${id} is already used by another booking, so this upload was saved as ${id}-${n}. The other one wasn't changed.`
        : `${id} is already a submitted shipment (${existing.status}), so this upload was saved as ${id}-${n}. The submitted one wasn't changed.`;
      id = `${id}-${n}`;
      raw.id = id;
      existing = undefined;
    }
    if (existing) {
      await storeBooking(id, raw);
      await logEvent(id, actor, `Replaced from Excel upload (${file.name})`);
    } else {
      await createShipment(actor, raw);
      await logEvent(id, actor, `Imported from Excel upload (${file.name})`);
    }
    await recheck(id, actor);
    const check = runAllChecks((await getShipment(id))!);
    results.push({
      id, note, overall: check.overall, headline: check.headline, issues: check.issues, notes: check.notes,
      carrier: check.carrier, docIssues: check.docIssues, disclaimer: check.disclaimer,
    });
  }
  return { results, warnings: parsed.warnings, errors: parsed.errors };
});
