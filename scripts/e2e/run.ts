// End-to-end check against a running app (local or deployed), following the Case 2 brief:
//   Part 0  the link works with no login (pages + template download)
//   Part 1  Upload Excel: the judges' template format with one planted mistake per rule (R-01..R-10)
//   Part 2  Form: create, read back, edit (add a pallet), one-click fix, change priority
//   Part 3  Chat: describe a shipment in plain words, answer only what's asked, confirm, change a detail mid-chat
// For every booking it checks: what's wrong + severity + fix, a carrier with a reason, a headline with the next step.
//
// Usage:
//   npm run test:e2e                                   # http://localhost:3100
//   BASE_URL=https://your-app.vercel.app npm run test:e2e
//   npm run test:e2e -- --no-chat                      # skip the Gemini chat part
//   npm run test:e2e -- --only=upload,form             # parts: pages, upload, template, form, chat
//
// Expected values come from the brief's rulebook and rate card (written out here, not imported from src/),
// so this is an independent check of the app.
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const NO_CHAT = args.includes("--no-chat");
const VERBOSE = args.includes("--verbose");
const want = (part: string) => (only ? only.includes(part) : part !== "chat" || !NO_CHAT);
const RUN = `E2E${Date.now().toString(36).slice(-5).toUpperCase()}`;

// ---------------------------------------------------------------- tiny test harness

type Outcome = { part: string; name: string; ok: boolean; detail?: string; skipped?: boolean };
const outcomes: Outcome[] = [];
let part = "";
const c = { g: (s: string) => `\x1b[32m${s}\x1b[0m`, r: (s: string) => `\x1b[31m${s}\x1b[0m`, y: (s: string) => `\x1b[33m${s}\x1b[0m`, d: (s: string) => `\x1b[2m${s}\x1b[0m`, b: (s: string) => `\x1b[1m${s}\x1b[0m` };

class Fail extends Error {}
function expect(cond: unknown, msg: string): asserts cond { if (!cond) throw new Fail(msg); }
function eq<T>(actual: T, expected: T, what: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Fail(`${what}: expected ${e}, got ${a}`);
}

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    outcomes.push({ part, name, ok: true });
    console.log(`  ${c.g("✓")} ${name}`);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    outcomes.push({ part, name, ok: false, detail });
    console.log(`  ${c.r("✗")} ${name}\n      ${c.r(detail.split("\n").join("\n      "))}`);
  }
}
function skip(name: string, why: string) {
  outcomes.push({ part, name, ok: true, skipped: true, detail: why });
  console.log(`  ${c.y("○")} ${name} ${c.d(`(skipped: ${why})`)}`);
}
function section(title: string) { part = title; console.log(`\n${c.b(title)}`); }

// ---------------------------------------------------------------- HTTP

const COOKIE = "c2s_role=seller; c2s_name=E2E%20test; c2s_sandbox=e2etestsandbox0000"; // its bookings stay out of reviewers' lists
async function http(method: string, p: string, body?: unknown, timeoutMs = 60_000) {
  const init: RequestInit = { method, headers: { cookie: COOKIE }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); (init.headers as Record<string, string>)["content-type"] = "application/json"; }
  const res = await fetch(BASE + p, init);
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* page */ }
  return { status: res.status, json, text, url: res.url };
}
async function api(method: string, p: string, body?: unknown, timeoutMs?: number) {
  const r = await http(method, p, body, timeoutMs);
  if (r.status >= 400 || !r.json) throw new Fail(`${method} ${p} → ${r.status}: ${r.json?.error ?? r.text.slice(0, 200)}`);
  return r.json;
}

// ---------------------------------------------------------------- the rulebook and rate card (from the brief)

const RATES = {
  "Carrier A": { Germany: 180, France: 170, Netherlands: 160, days: 5, onTime: 92, maxKg: 500 },
  "Carrier B": { Germany: 220, France: 210, Netherlands: 200, days: 3, onTime: 95, maxKg: 750 },
  "Carrier C": { Germany: 340, France: 330, Netherlands: 320, days: 2, onTime: 98, maxKg: 400 },
} as const;
type CarrierName = keyof typeof RATES;
const price = (carrier: CarrierName, country: "Germany" | "France" | "Netherlands", pallets: number) => RATES[carrier][country] * pallets;

const dmy = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
const FUTURE = dmy(new Date(Date.now() + 14 * 864e5));
const PAST = "01-01-2026";

type Booking = {
  id?: string; seller_name: string; origin_city: string; origin_country: string; destination_city: string;
  destination_country: string; destination_type: string; ready_date: string | Date; seller_priority: string;
  pallets: number | string; cartons: number | string; declared_value: number | string; currency: string;
  gross_weight_kg: number | string; appointment_booked: string; items: Item[];
};
type Item = {
  sku: string; description: string; hs_code: number | string | null; quantity: number; unit_price: number;
  units_per_carton: number; cartons: number; unit_weight_kg: number; country_of_origin: string | null;
};

const MUG: Item = { sku: "MUG-01", description: "Ceramic coffee mug, 350 ml", hs_code: 691200, quantity: 1080, unit_price: 5, units_per_carton: 12, cartons: 90, unit_weight_kg: 0.5, country_of_origin: "United Kingdom" };
const TEE: Item = { sku: "TEE-02", description: "Cotton t-shirt, crew neck", hs_code: 610910, quantity: 600, unit_price: 8, units_per_carton: 20, cartons: 30, unit_weight_kg: 0.2, country_of_origin: "India" };
const base = (over: Partial<Booking> = {}, items: Item[] = [{ ...MUG }]): Booking => ({
  seller_name: "Northfield Goods", origin_city: "Manchester", origin_country: "United Kingdom", destination_city: "Frankfurt",
  destination_country: "Germany", destination_type: "Warehouse", ready_date: FUTURE, seller_priority: "Cheapest",
  pallets: 3, cartons: 90, declared_value: 5400, currency: "GBP", gross_weight_kg: 620, appointment_booked: "Yes", items, ...over,
});
const withItem = (over: Partial<Item>, b: Partial<Booking> = {}) => base(b, [{ ...MUG, ...over }]);

type Expect = {
  overall: "GREEN" | "AMBER" | "RED";
  codes: string[];                       // issue codes with severity, e.g. "R-02/RED", order-insensitive
  carrier?: { name: CarrierName; price: number; days?: number } | null;  // null = no carrier can take it
  removed?: CarrierName[];
  inputBlocked?: boolean;
};
type Case = { key: string; title: string; booking: Booking; expect: Expect };

const CASES: Case[] = [
  // Carrier choice by priority (rate card, sheet 3)
  { key: "C01", title: "Clean booking, Cheapest → GREEN, Carrier A", booking: base(),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier A", price: 540, days: 5 } } },
  { key: "C02", title: "Fastest → Carrier C (2 days)", booking: base({ seller_priority: "Fastest" }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier C", price: 1020, days: 2 } } },
  { key: "C03", title: "Most reliable → Carrier C (98% on time)", booking: base({ seller_priority: "Most reliable" }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier C", price: 1020 } } },
  { key: "C04", title: "Balanced → Carrier B (best trade-off)", booking: base({ seller_priority: "Balanced" }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier B", price: 660, days: 3 } } },
  { key: "C05", title: "France, business address, no slot needed → Carrier A £510",
    booking: base({ destination_city: "Paris", destination_country: "France", destination_type: "Business address", appointment_booked: "No", origin_city: "London" }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier A", price: price("Carrier A", "France", 3) } } },
  { key: "C06", title: "Netherlands, Most reliable → Carrier C £960",
    booking: base({ destination_city: "Rotterdam", destination_country: "Netherlands", seller_priority: "Most reliable", origin_city: "Leeds" }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier C", price: price("Carrier C", "Netherlands", 3) } } },
  { key: "C07", title: "Two items, all consistent → GREEN",
    booking: base({ origin_city: "Birmingham", cartons: 120, declared_value: 10200, gross_weight_kg: 800 }, [{ ...MUG }, { ...TEE }]),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier A", price: 540 } } },

  // One planted mistake per rule (sheet 4)
  { key: "R01a", title: "R-01 HS code blank → RED", booking: withItem({ hs_code: null }),
    expect: { overall: "RED", codes: ["R-01/RED"] } },
  { key: "R01b", title: "R-01 HS code 5 digits (lost leading zero) → RED + hint", booking: withItem({ hs_code: 90111 }),
    expect: { overall: "RED", codes: ["R-01/RED", "INPUT/WARNING"] } },
  { key: "R02a", title: "R-02 declared £6,000 vs items £5,400 → RED", booking: base({ declared_value: 6000 }),
    expect: { overall: "RED", codes: ["R-02/RED"] } },
  { key: "R02b", title: "R-02 within 1% (£5,450) → passes", booking: base({ declared_value: 5450 }),
    expect: { overall: "GREEN", codes: [] } },
  { key: "R03", title: "R-03 12 × 85 cartons ≠ 1,080 units → RED",
    booking: base({ cartons: 85 }, [{ ...MUG, cartons: 85 }]), expect: { overall: "RED", codes: ["R-03/RED"] } },
  { key: "R04", title: "R-04 booking says 95 cartons, items add to 90 → RED", booking: base({ cartons: 95 }),
    expect: { overall: "RED", codes: ["R-04/RED"] } },
  { key: "R05a", title: "R-05 1,600 kg on 2 pallets (800 kg/pallet, over every limit) → RED",
    booking: base({ gross_weight_kg: 1600, pallets: 2 }), expect: { overall: "RED", codes: ["R-05/RED"], carrier: null } },
  { key: "R05b", title: "R-05 1,300 kg on 2 pallets → A and C ruled out, Carrier B",
    booking: base({ gross_weight_kg: 1300, pallets: 2 }),
    expect: { overall: "GREEN", codes: [], carrier: { name: "Carrier B", price: 440 }, removed: ["Carrier A", "Carrier C"] } },
  { key: "R06a", title: "R-06 lithium power bank → RED", booking: withItem({ description: "Lithium-ion power bank 10000mAh" }),
    expect: { overall: "RED", codes: ["R-06/RED"] } },
  { key: "R06b", title: "R-06 aerosol → RED", booking: withItem({ description: "Aerosol deodorant spray, 150 ml" }),
    expect: { overall: "RED", codes: ["R-06/RED"] } },
  { key: "R06c", title: "R-06 flammable liquid → RED", booking: withItem({ description: "Flammable liquid lamp oil, 1 L" }),
    expect: { overall: "RED", codes: ["R-06/RED"] } },
  { key: "R07", title: "R-07 gross 500 kg < goods 540 kg → AMBER", booking: base({ gross_weight_kg: 500 }),
    expect: { overall: "AMBER", codes: ["R-07/AMBER"] } },
  { key: "R08", title: "R-08 warehouse with no delivery slot → AMBER", booking: base({ appointment_booked: "No" }),
    expect: { overall: "AMBER", codes: ["R-08/AMBER"], carrier: { name: "Carrier A", price: 540 } } },
  { key: "R09", title: "R-09 country of origin blank → AMBER", booking: withItem({ country_of_origin: null }),
    expect: { overall: "AMBER", codes: ["R-09/AMBER"] } },
  { key: "R10", title: "R-10 ready date in the past → AMBER", booking: base({ ready_date: PAST }),
    expect: { overall: "AMBER", codes: ["R-10/AMBER"] } },

  // Several mistakes at once, and bad input
  { key: "M01", title: "Many mistakes: R-01, R-02, R-08, R-09 together",
    booking: base({ origin_city: "Birmingham", cartons: 120, declared_value: 9000, gross_weight_kg: 800, appointment_booked: "No" },
      [{ ...MUG }, { ...TEE, hs_code: null, country_of_origin: null }]),
    expect: { overall: "RED", codes: ["R-01/RED", "R-02/RED", "R-08/AMBER", "R-09/AMBER"] } },
  { key: "M02", title: "R-02 caused by R-03 (quantity typo) → both RED",
    booking: withItem({ quantity: 1000 }), expect: { overall: "RED", codes: ["R-02/RED", "R-03/RED"] } },
  { key: "D01", title: "Ready date typed as a real Excel date cell → read correctly",
    booking: base({ ready_date: new Date(Date.now() + 10 * 864e5) }), expect: { overall: "GREEN", codes: [] } },
];

// ---------------------------------------------------------------- checks every booking must pass (the brief's "for every booking")

function checkResult(r: any, x: Expect, label: string) {
  expect(r, `${label}: no result`);
  eq(r.overall, x.overall, `${label} overall`);
  const got = (r.issues as any[]).map((i) => `${i.code}/${i.kind}`).sort();
  eq(got, [...x.codes].sort(), `${label} issues`);
  if (x.inputBlocked !== undefined) eq(!!r.inputBlocked, x.inputBlocked, `${label} inputBlocked`);

  // What is wrong, how serious, how to fix
  for (const i of r.issues) {
    expect(["RED", "AMBER"].includes(i.severity), `${label}: ${i.code} has no RED/AMBER severity`);
    expect(typeof i.message === "string" && i.message.length > 5, `${label}: ${i.code} has no message`);
    expect(typeof i.fix === "string" && i.fix.length > 5, `${label}: ${i.code} has no fix`);
  }
  // Headline the seller understands, with what happens next
  expect(typeof r.headline === "string" && r.headline.length > 10, `${label}: no headline`);
  if (x.overall === "RED") expect(/not ready/i.test(r.headline), `${label}: RED headline should say it's not ready: "${r.headline}"`);
  if (x.overall === "GREEN") expect(/next/i.test(r.headline), `${label}: GREEN headline should say what happens next: "${r.headline}"`);
  expect(/not a customs clearance/i.test(r.disclaimer ?? ""), `${label}: disclaimer missing`);

  // Recommended carrier with the reason
  if (x.carrier === null) {
    expect(!r.carrier?.pick, `${label}: expected no carrier to fit, got ${r.carrier?.pick?.name}`);
    expect(/at least \d+ pallets/i.test(r.carrier?.reason ?? ""), `${label}: should say how many pallets are needed`);
  } else if (!r.inputBlocked) {
    expect(r.carrier?.pick, `${label}: no carrier recommended`);
    expect((r.carrier.reason ?? "").length > 10, `${label}: carrier has no reason`);
    if (x.carrier) {
      eq(r.carrier.pick.name, x.carrier.name, `${label} carrier`);
      eq(r.carrier.pick.price, x.carrier.price, `${label} carrier price`);
      if (x.carrier.days) eq(r.carrier.pick.transitDays, x.carrier.days, `${label} transit days`);
    }
  }
  if (x.removed) {
    for (const n of x.removed) expect((r.carrier?.removed ?? []).some((s: string) => s.startsWith(n)), `${label}: ${n} should be ruled out (over weight)`);
  }
}

// ---------------------------------------------------------------- workbook in the judges' format

const TEMPLATE = ["temp/Case2_Shipment_Booking_Test_Data_Format.xlsx", "public/bookings_template.xlsx", "fixtures/bookings_template.xlsx"]
  .find((f) => fs.existsSync(f))!;

async function workbook(cases: { id: string; booking: Booking }[], extraItems: (string | number | null)[][] = []) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE);
  const bs = wb.getWorksheet("Bookings")!, is = wb.getWorksheet("Items")!;
  let br = 3, ir = 3; // replace the grey example row too
  for (const { id, booking: b } of cases) {
    bs.getRow(br++).values = [id, b.seller_name, b.origin_city, b.origin_country, b.destination_city, b.destination_country,
      b.destination_type, b.ready_date, b.seller_priority, b.pallets, b.cartons, b.declared_value, b.currency, b.gross_weight_kg, b.appointment_booked] as any;
    for (const i of b.items) {
      is.getRow(ir++).values = [id, i.sku, i.description, i.hs_code, i.quantity, i.unit_price, i.units_per_carton, i.cartons, i.unit_weight_kg, i.country_of_origin] as any;
    }
  }
  for (const row of extraItems) is.getRow(ir++).values = row as any;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function upload(buf: Buffer, name = "e2e.xlsx") {
  const fd = new FormData();
  fd.append("file", new Blob([new Uint8Array(buf)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name);
  return api("POST", "/api/upload-excel", fd, 180_000);
}

// ---------------------------------------------------------------- Part 0: the link works without a login

async function partPages() {
  section("Part 0 · Link works with no login");
  for (const p of ["/", "/new", "/new?tab=excel", "/upload", "/alerts"]) {
    await test(`GET ${p} → 200, no login wall`, async () => {
      const r = await http("GET", p);
      eq(r.status, 200, `status of ${p}`);
      expect(!/vercel\.com\/login|sign in to vercel|authentication required/i.test(r.text), `${p} shows a login page`);
    });
  }
  await test("Template download /bookings_template.xlsx is a real workbook", async () => {
    const res = await fetch(BASE + "/bookings_template.xlsx");
    eq(res.status, 200, "status");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    for (const s of ["Bookings", "Items", "Carrier options", "Rulebook"]) expect(wb.getWorksheet(s), `sheet ${s} missing`);
  });
}

// ---------------------------------------------------------------- Part 1: Upload Excel

const createdIds: string[] = [];

async function partUpload() {
  section(`Part 1 · Upload Excel (judges' format, ${CASES.length} bookings with planted mistakes; ids ${RUN}-*)`);
  const rows = CASES.map((k) => ({ id: `${RUN}-${k.key}`, booking: k.booking }));
  const orphan = [`${RUN}-NOPE`, "LOST-01", "Item for a booking that isn't there", 691200, 10, 1, 10, 1, 0.1, "China"];
  const badInput = { id: `${RUN}-ERR`, booking: base({ destination_city: "Munich", pallets: 2.5 }) };
  let res: any;
  await test("Upload is accepted and returns one result per booking", async () => {
    res = await upload(await workbook([...rows, badInput], [orphan]));
    eq(res.errors ?? [], [], "upload errors");
    eq(res.results.length, rows.length + 1, "number of results");
  });
  if (!res?.results) return;
  const byId = new Map<string, any>(res.results.map((r: any) => [r.id, r]));
  for (const k of CASES) {
    await test(`${k.key} ${k.title}`, async () => {
      const r = byId.get(`${RUN}-${k.key}`);
      expect(r, "no result for this booking");
      expect(!r.skipped, `skipped: ${r.skipped}`);
      checkResult(r, k.expect, k.key);
      createdIds.push(r.id);
    });
  }
  await test("Bad input (city Munich, 2.5 pallets) → clear errors, rules wait for the fix", async () => {
    const r = byId.get(badInput.id);
    expect(r, "no result");
    eq(r.overall, "RED", "overall");
    const msgs = r.issues.map((i: any) => i.message).join(" | ");
    expect(/Munich isn't supported/.test(msgs), `no Munich message: ${msgs}`);
    expect(/whole number/.test(msgs), `no whole-number message: ${msgs}`);
  });
  await test("Item pointing at a booking that doesn't exist → warning, not a crash", async () => {
    expect((res.warnings ?? []).some((w: string) => w.includes(`${RUN}-NOPE`)), `warnings: ${JSON.stringify(res.warnings)}`);
  });
  await test("Uploaded bookings open as shipment pages with the same result", async () => {
    const id = `${RUN}-R02a`;
    const page = await http("GET", `/shipments/${id}`);
    eq(page.status, 200, "page status");
    const b = await api("GET", `/api/shipments/${id}`);
    expect(b.check.issues.some((i: any) => i.code === "R-02"), "R-02 not on the shipment");
  });
  await test("Re-uploading the same draft replaces it (judges re-upload a fixed file)", async () => {
    const fixed = { id: `${RUN}-R04`, booking: base() };
    const again = await upload(await workbook([fixed]));
    const r = again.results.find((x: any) => x.id === fixed.id);
    expect(r && !r.skipped, `skipped: ${r?.skipped}`);
    eq(r.overall, "GREEN", "overall after fix");
  });
  await test("Wrong file type is refused with a clear message", async () => {
    const fd = new FormData();
    fd.append("file", new Blob(["a,b"], { type: "text/csv" }), "bookings.csv");
    const r = await http("POST", "/api/upload-excel", fd);
    eq(r.status, 400, "status");
    expect(/xlsx/i.test(r.json?.error ?? ""), `message: ${r.json?.error}`);
  });
}

// The judges will likely use the template's own ids (BK-001, BK-002, ...). They must be checked, not skipped.
async function partTemplate() {
  section("Part 1b · Judges' file with the template's own ids (BK-001…)");
  await test("Official template uploaded unchanged → BK-001 is checked, not skipped", async () => {
    const res = await upload(fs.readFileSync(TEMPLATE), path.basename(TEMPLATE));
    // On a database with the sample data, BK-001 is already submitted: the upload is saved as BK-001-n instead.
    const r = res.results.find((x: any) => x.id === "BK-001" || /^BK-001-\d+$/.test(x.id));
    expect(r, `no BK-001 result: ${JSON.stringify(res).slice(0, 300)}`);
    if (r.id !== "BK-001") expect(/already a submitted shipment/.test(r.note ?? ""), `saved as ${r.id} without saying why`);
    expect(!r.skipped, `BK-001 was SKIPPED, judges would see no checks: "${r.skipped}"`);
    // 05-11-2026 is the template's example date: R-10 once that date has passed.
    expect(["GREEN", "AMBER"].includes(r.overall), `overall ${r.overall}: ${r.headline}`);
    eq(r.carrier?.pick?.name, "Carrier A", "carrier");
  });
}

// ---------------------------------------------------------------- Part 2: Form

const formBody = (b: Booking) => ({ booking: { ...b, ready_date: typeof b.ready_date === "string" ? b.ready_date : dmy(b.ready_date) } });

async function partForm() {
  section("Part 2 · Form (New booking → Form)");
  const formCases = CASES.filter((k) => ["C01", "C05", "R01b", "R02a", "R05a", "R06a", "R08", "R10", "M01"].includes(k.key));
  const ids: Record<string, string> = {};
  for (const k of formCases) {
    await test(`${k.key} ${k.title}`, async () => {
      const r = await api("POST", "/api/shipments", formBody(k.booking));
      expect(r.id, "no id");
      ids[k.key] = r.id;
      createdIds.push(r.id);
      const b = await api("GET", `/api/shipments/${r.id}`);
      checkResult(b.check, k.expect, k.key);
    });
  }

  await test("Change a detail: 3 → 4 pallets → price and checks update (A £540 → £720), change logged", async () => {
    const id = ids.C01; expect(id, "C01 not created");
    const before = await api("GET", `/api/shipments/${id}`);
    eq(before.check.carrier.pick.price, 540, "price before");
    const r = await api("PUT", `/api/shipments/${id}`, formBody(base({ pallets: 4 })));
    expect((r.changes ?? []).some((s: string) => /Pallets: 3 → 4/.test(s)), `changes: ${JSON.stringify(r.changes)}`);
    const after = await api("GET", `/api/shipments/${id}`);
    eq(after.check.carrier.pick.price, 720, "price after");
    eq(after.check.overall, "GREEN", "overall after");
    expect(after.events.some((e: any) => /Pallets: 3 → 4/.test(e.action)), "change not on the timeline");
  });

  await test("Change makes it worse: gross weight 620 → 2,000 kg on 4 pallets → R-05 RED appears", async () => {
    const id = ids.C01;
    await api("PUT", `/api/shipments/${id}`, formBody(base({ pallets: 4, gross_weight_kg: 4000 })));
    const after = await api("GET", `/api/shipments/${id}`);
    expect(after.check.issues.some((i: any) => i.code === "R-05" && i.severity === "RED"), `issues: ${after.check.issues.map((i: any) => i.code)}`);
    await api("PUT", `/api/shipments/${id}`, formBody(base({ pallets: 4 })));
  });

  await test("One-click fix: R-02 'Set value to £5,400' → GREEN", async () => {
    const id = ids.R02a; expect(id, "R02a not created");
    const b = await api("GET", `/api/shipments/${id}`);
    const s = b.check.issues.find((i: any) => i.code === "R-02")?.suggestion;
    expect(s, "R-02 has no suggested fix");
    await api("POST", `/api/shipments/${id}/apply-fix`, s);
    const after = await api("GET", `/api/shipments/${id}`);
    eq(after.check.overall, "GREEN", "overall after fix");
  });

  await test("One-click fix: HS 90111 → 090111 clears R-01", async () => {
    const id = ids.R01b; expect(id, "R01b not created");
    const b = await api("GET", `/api/shipments/${id}`);
    const s = b.check.issues.find((i: any) => i.suggestion?.field === "hs_code")?.suggestion;
    expect(s, "no HS suggestion");
    await api("POST", `/api/shipments/${id}/apply-fix`, s);
    const after = await api("GET", `/api/shipments/${id}`);
    expect(!after.check.issues.some((i: any) => i.code === "R-01"), "R-01 still there");
  });

  await test("One-click fix: R-05 'Set pallets to N' → carrier found", async () => {
    const id = ids.R05a; expect(id, "R05a not created");
    const b = await api("GET", `/api/shipments/${id}`);
    const s = b.check.issues.find((i: any) => i.code === "R-05")?.suggestion;
    expect(s, "no R-05 suggestion");
    await api("POST", `/api/shipments/${id}/apply-fix`, s);
    const after = await api("GET", `/api/shipments/${id}`);
    expect(after.check.carrier?.pick, "still no carrier");
    expect(!after.check.issues.some((i: any) => i.code === "R-05"), "R-05 still there");
  });

  await test("Regenerate for another priority: Cheapest → Fastest switches to Carrier C", async () => {
    const id = ids.R08; expect(id, "R08 not created");
    await api("POST", `/api/shipments/${id}/actions`, { action: "priority", priority: "Fastest" });
    const after = await api("GET", `/api/shipments/${id}`);
    eq(after.check.carrier.pick.name, "Carrier C", "carrier");
  });

  await test("Seller can choose a carrier; submit checklist lists what's still needed", async () => {
    const id = ids.C05; expect(id, "C05 not created");
    await api("POST", `/api/shipments/${id}/actions`, { action: "select-carrier", carrier: "Carrier A" });
    const after = await api("GET", `/api/shipments/${id}`);
    eq(after.shipment.selected_carrier, "Carrier A", "selected carrier");
    expect(Array.isArray(after.readiness?.items) && after.readiness.items.length > 0, "no submit checklist");
    expect(after.readiness.items.every((i: any) => i.label && (i.ok || i.action || i.detail)), "checklist item without a next step");
  });

  await test("Missing required field (no seller name) → clear message", async () => {
    const r = await api("POST", "/api/shipments", formBody(base({ seller_name: "" })));
    createdIds.push(r.id);
    const b = await api("GET", `/api/shipments/${r.id}`);
    expect(b.check.issues.some((i: any) => /Seller name is missing/.test(i.message)), "no missing-name message");
  });
}

// ---------------------------------------------------------------- Part 3: Chat

type Turn = { reply: string; shipmentId: string; complete: boolean; fallback?: boolean; result?: any };

/** Fields the app may ask for, recognised from its question text. */
const ASK_KEYS: [RegExp, string][] = [
  [/business name/i, "seller_name"], [/ships from/i, "origin_city"], [/destination city/i, "destination_city"],
  [/warehouse or a business address/i, "destination_type"], [/delivery slot is booked/i, "appointment_booked"],
  [/ready to ship/i, "ready_date"], [/what matters most/i, "seller_priority"], [/how many pallets/i, "pallets"],
  [/cartons in total/i, "cartons"], [/gross weight/i, "gross_weight_kg"], [/declared value/i, "declared_value"],
  [/what you're shipping/i, "items"],
  [/: the SKU/i, "item.sku"], [/: a short description/i, "item.description"], [/: the quantity/i, "item.quantity"],
  [/: units per carton/i, "item.units_per_carton"], [/: how many cartons/i, "item.cartons"], [/: the unit price/i, "item.unit_price"],
  [/: the unit weight/i, "item.unit_weight_kg"], [/: the HS code/i, "item.hs_code"], [/: the country of origin/i, "item.country_of_origin"],
];
const askedKeys = (reply: string) => {
  const lines = reply.split("\n").filter((l) => /Could you tell me|^\s*\d\)/.test(l));
  return [...new Set(lines.flatMap((l) => ASK_KEYS.filter(([re]) => re.test(l)).map(([, k]) => k)))];
};

async function chat(shipmentId: string | null, message: string): Promise<Turn> {
  const r = await api("POST", "/api/chat", { shipmentId, message }, 150_000);
  if (VERBOSE) console.log(c.d(`      > ${message}\n      < ${String(r.reply).split("\n").join("\n        ")}`));
  return r;
}

/** Answer whatever the app asked, labelled so the reader can't mix values up. */
function answer(reply: string, facts: Record<string, string>) {
  const keys = askedKeys(reply);
  return keys.map((k) => facts[k] ?? "").filter(Boolean).join(". ");
}

async function talkUntilSummary(id: string, first: Turn, facts: Record<string, string>, given: string[], maxTurns = 8) {
  let t = first;
  const asked: string[] = [];
  for (let n = 0; n < maxTurns && !/Is this correct\?/.test(t.reply); n++) {
    const keys = askedKeys(t.reply);
    expect(keys.length > 0, `app neither asked a question nor showed a summary: "${t.reply.slice(0, 300)}"`);
    expect(keys.length <= 3, `asked ${keys.length} things at once (max 3): ${keys}`);
    const repeat = keys.filter((k) => given.includes(k));
    expect(repeat.length === 0, `asked again for something already given: ${repeat.join(", ")}\n${t.reply}`);
    asked.push(...keys);
    const msg = answer(t.reply, facts);
    expect(msg, `no scripted answer for: ${keys.join(", ")}`);
    given.push(...keys.filter((k) => !k.startsWith("item.")));
    t = await chat(id, msg);
  }
  expect(/Is this correct\?/.test(t.reply), `no summary after ${maxTurns} turns. Last reply: ${t.reply.slice(0, 300)}`);
  return { t, asked };
}

async function partChat() {
  section("Part 3 · Chat (plain-language booking; needs Gemini)");
  let alive = true;

  // 3.1 Everything in one message → straight to a summary, confirm, carrier, then add a pallet.
  let id1 = "";
  await test("3.1 Full description in one message → summary with no questions", async () => {
    const t = await chat(null,
      `Hi, this is Northfield Goods. I'm sending 3 pallets, 90 cartons from Manchester to a warehouse in Frankfurt, ready on ${FUTURE}. ` +
      `It's 1,080 ceramic coffee mugs (SKU MUG-01), 12 per carton in 90 cartons, £5 each, 0.5 kg each, made in the United Kingdom, HS code 691200. ` +
      `Total gross weight 620 kg, declared value £5,400. The delivery slot is booked. Cheapest option please.`);
    if (t.fallback) { alive = false; throw new Fail(`Gemini unavailable, the chat fell back to the form: ${t.reply}`); }
    id1 = t.shipmentId; createdIds.push(id1);
    const b = await api("GET", `/api/shipments/${id1}`);
    const s = b.shipment;
    eq([s.seller_name, s.origin_city, s.destination_city, s.destination_type, Number(s.pallets), Number(s.cartons)],
      ["Northfield Goods", "Manchester", "Frankfurt", "Warehouse", 3, 90], "stored booking");
    eq(b.items.length, 1, "items");
    expect(/Is this correct\?/.test(t.reply), `expected a summary, got questions: ${t.reply.slice(0, 300)}`);
  });

  if (!alive) { skip("rest of the chat tests", "Gemini unavailable (check GEMINI_API_KEY)"); return; }

  await test("3.1 'yes' → checks + recommended carrier with a reason + next steps", async () => {
    expect(id1, "no shipment from the previous step");
    const t = await chat(id1, "Yes, that's correct");
    expect(t.result, "no check result after confirming");
    checkResult(t.result, { overall: "GREEN", codes: [], carrier: { name: "Carrier A", price: 540 } }, "chat confirm");
    expect(/Carrier A/.test(t.reply) && /Picked for|cheapest|lowest price/i.test(t.reply), "reply doesn't explain the carrier");
    expect(/Next:/i.test(t.reply), "reply doesn't say what happens next");
  });

  await test("3.1 Mid-conversation change: 'add a pallet' → 4 pallets, A £720, checks re-run", async () => {
    expect(id1, "no shipment");
    const t = await chat(id1, "Actually, we need to add one more pallet, so it's 4 pallets now.");
    const b = await api("GET", `/api/shipments/${id1}`);
    eq(Number(b.shipment.pallets), 4, "stored pallets");
    eq(b.check.carrier.pick.price, 720, "new price");
    expect(/720/.test(t.reply), `reply doesn't show the new price: ${t.reply.slice(0, 300)}`);
    expect(b.events.some((e: any) => /Pallets: 3 → 4/.test(e.action)), "change not logged on the timeline");
  });

  await test("3.1 Change that breaks a rule: 'value is actually £6,000' → R-02 RED appears", async () => {
    expect(id1, "no shipment");
    await chat(id1, "Sorry, correction: the total declared value is £6,000.");
    const b = await api("GET", `/api/shipments/${id1}`);
    expect(b.check.issues.some((i: any) => i.code === "R-02" && i.severity === "RED"), `issues: ${b.check.issues.map((i: any) => i.code)}`);
  });

  await test("3.1 A question after booking is answered from the shipment's facts", async () => {
    expect(id1, "no shipment");
    const t = await chat(id1, "Which carrier did you recommend and how long will it take?");
    expect(/Carrier [ABC]/.test(t.reply), `answer doesn't name a carrier: ${t.reply.slice(0, 300)}`);
  });

  // 3.2 Sparse description → asks only what's missing, never what was given, ends complete.
  const facts: Record<string, string> = {
    seller_name: "Business name: Loom & Thread",
    origin_city: "Ships from Leeds",
    destination_city: "Destination city: Paris",
    destination_type: "It's going to a business address",
    appointment_booked: "Delivery slot booked: yes",
    ready_date: `Ready to ship on ${FUTURE}`,
    seller_priority: "Fastest please",
    pallets: "2 pallets",
    cartons: "30 cartons in total",
    gross_weight_kg: "Total gross weight 260 kg",
    declared_value: "Total declared value £4,800",
    items: "One product: SKU TEE-02, cotton t-shirt crew neck, 600 units, 20 units per carton, 30 cartons, £8 per unit, 0.2 kg each, HS code 610910, made in India",
    "item.sku": "SKU TEE-02", "item.description": "description: cotton t-shirt, crew neck", "item.quantity": "quantity 600 units",
    "item.units_per_carton": "20 units per carton", "item.cartons": "30 cartons of this item", "item.unit_price": "unit price £8",
    "item.unit_weight_kg": "unit weight 0.2 kg", "item.hs_code": "HS code 610910", "item.country_of_origin": "made in India",
  };
  let id2 = "";
  await test("3.2 Sparse message → asks only for what's missing (≤3 at a time, never repeats) → complete", async () => {
    const first = await chat(null, "Hi, I need to ship 2 pallets of t-shirts from Leeds to Paris.");
    id2 = first.shipmentId; createdIds.push(id2);
    const given = ["pallets", "origin_city", "destination_city"];
    const firstAsk = askedKeys(first.reply);
    expect(firstAsk.includes("seller_name"), `first question should ask for the business name: ${first.reply}`);
    const { asked } = await talkUntilSummary(id2, first, facts, given);
    expect(!asked.includes("appointment_booked"), "asked about a delivery slot for a business address");
    const b = await api("GET", `/api/shipments/${id2}`);
    eq([b.shipment.seller_name, b.shipment.destination_country, b.shipment.destination_type, Number(b.shipment.pallets)],
      ["Loom & Thread", "France", "Business address", 2], "stored booking");
  });

  await test("3.2 'yes' → GREEN, Fastest → Carrier C £660 (2 × £330)", async () => {
    expect(id2, "no shipment");
    const t = await chat(id2, "yes");
    expect(t.result, "no result");
    checkResult(t.result, { overall: "GREEN", codes: [], carrier: { name: "Carrier C", price: 660 } }, "chat 3.2");
  });

  // 3.3 Planted mistakes in plain words.
  await test("3.3 Mistakes said in plain words (HS 5 digits, no slot, past date) → RED/AMBER with fixes", async () => {
    let t = await chat(null,
      `Harbour Home here. 1 pallet, 20 cartons from London to a warehouse in Rotterdam, no delivery slot booked yet, ready on ${PAST}. ` +
      `240 glass vases, SKU VAS-02, 12 per carton in 20 cartons, £15 each, 1.5 kg each, made in China, HS code 70139. ` +
      `Gross weight 400 kg, declared value £3,600. Most reliable carrier please.`);
    createdIds.push(t.shipmentId);
    // Everything was in the message, so the app should go straight to the summary.
    // (Asking again here means Gemini dropped fields it was given.)
    expect(/Is this correct\?/.test(t.reply), `asked for details that were already given: ${t.reply.slice(0, 300)}`);
    t = await chat(t.shipmentId, "yes");
    expect(t.result, "no result");
    const codes = t.result.issues.map((i: any) => `${i.code}/${i.kind}`);
    for (const want of ["R-01/RED", "R-08/AMBER", "R-10/AMBER"]) expect(codes.includes(want), `missing ${want}; got ${codes}`);
    eq(t.result.overall, "RED", "overall");
    expect(/Fix:/.test(t.reply), "reply doesn't give fixes");
  });

  await test("3.4 A city outside the list (Munich) is refused with the allowed choices", async () => {
    const t = await chat(null, "Kettle & Co, shipping 2 pallets from London to Munich, Germany.");
    createdIds.push(t.shipmentId);
    expect(/Munich isn't supported/i.test(t.reply) && /Berlin/.test(t.reply), `reply: ${t.reply.slice(0, 300)}`);
    const b = await api("GET", `/api/shipments/${t.shipmentId}`);
    expect(b.shipment.destination_city !== "Munich", "Munich was saved");
  });
}

// ---------------------------------------------------------------- run

(async () => {
  console.log(c.b(`Clear2Ship end-to-end check → ${BASE}`) + c.d(`  (run ${RUN}, template ${TEMPLATE})`));
  try {
    const r = await fetch(BASE + "/", { signal: AbortSignal.timeout(20_000) });
    if (r.status >= 500) throw new Error(`status ${r.status}`);
  } catch (e) {
    console.error(c.r(`\nCan't reach ${BASE}: ${(e as Error).message}\nStart the app (npm run dev -- -p 3100) or set BASE_URL.`));
    process.exit(2);
  }
  if (want("pages")) await partPages();
  if (want("upload")) await partUpload();
  if (want("form")) await partForm();
  if (want("chat")) await partChat();
  // Last, because on a fresh database it creates BK-001.
  if (want("template")) await partTemplate();

  const failed = outcomes.filter((o) => !o.ok);
  const skipped = outcomes.filter((o) => o.skipped);
  const passed = outcomes.length - failed.length - skipped.length;
  console.log(`\n${c.b("Summary")}`);
  const parts = [...new Set(outcomes.map((o) => o.part))];
  for (const p of parts) {
    const os = outcomes.filter((o) => o.part === p);
    const f = os.filter((o) => !o.ok).length;
    console.log(`  ${f ? c.r("✗") : c.g("✓")} ${p}: ${os.length - f}/${os.length} passed`);
  }
  console.log(`\n  ${passed} passed, ${failed.length} failed, ${skipped.length} skipped`);
  console.log(c.d(`  Test bookings left in the app: ids starting ${RUN}- plus ${createdIds.filter((i) => !i.startsWith(RUN)).length} chat/form bookings.`));
  if (failed.length) {
    console.log(c.r(`\nNOT READY: ${failed.length} check(s) failed:`));
    for (const f of failed) console.log(c.r(`  • [${f.part}] ${f.name}\n      ${f.detail}`));
    process.exit(1);
  }
  console.log(c.g(`\nEND TO END OK: every part of the brief checked against ${BASE}.`));
})();
