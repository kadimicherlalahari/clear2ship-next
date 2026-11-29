// Gemini only READS text and documents into fields, and explains results in plain words.
// It never decides a rule, picks a carrier or changes a number. Every call has a guard in code.
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { DOC_FIELDS } from "./rules/docs";
import type { CheckResult, DocKind, ExtractedDoc } from "./rules/types";

export class GeminiUnavailable extends Error {}

function client() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new GeminiUnavailable("GEMINI_API_KEY is not set");
  return new GoogleGenAI({ apiKey, httpOptions: { timeout: Number(process.env.GEMINI_TIMEOUT_MS ?? 25000) } });
}

const model = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

/**
 * At busy times one Gemini model can stall (504) or say it's overloaded (503) while the others answer
 * in seconds. So each call tries the main model, then the backups, instead of waiting on the same one.
 */
const models = () =>
  [...new Set([model(), ...(process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.1-flash-lite,gemini-3.5-flash").split(",").map((m) => m.trim()).filter(Boolean)])].slice(0, 3);

async function generateJson<T>(contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"], schema: Schema, system: string, startAt = 0): Promise<T> {
  const start = Date.now();
  const tried: string[] = [];
  const all = models();
  let list = [...all.slice(startAt % all.length), ...all.slice(0, startAt % all.length)];
  // "High demand" refusals come back in a second or two, so a second round after a short pause is cheap.
  // A model that doesn't exist (404) or a stall (timeout) isn't tried again.
  for (let round = 1; round <= 2 && list.length; round++) {
    if (round === 2) {
      if (Date.now() - start > 45000) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    const again: string[] = [];
    for (const m of list) {
      try {
        const res = await client().models.generateContent({
          model: m,
          contents,
          config: { systemInstruction: system, responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
        });
        return JSON.parse(res.text ?? "{}") as T;
      } catch (e) {
        if (e instanceof GeminiUnavailable) throw e;
        const reason = e instanceof Error ? e.message.slice(0, 200) : String(e);
        console.error(`Gemini ${m} failed (round ${round}): ${reason}`);
        tried.push(`${m}: ${reason}`);
        if (/"code":\s*(429|503)|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(reason)) again.push(m);
      }
    }
    list = again;
  }
  throw new GeminiUnavailable(tried.join(" | ").slice(0, 600));
}

const NO_GUESS = `Rules you must follow:
- Only return values that are written in the input. If something is not stated, return null. Never guess, infer, calculate or fill in a typical value.
- For every value you return, put the exact words it came from in "source" (copied character for character).
- Do not convert or round numbers. Copy them as written (e.g. "£5,400", "620 kg").`;

const field = (description: string): Schema => ({
  type: Type.OBJECT,
  description,
  properties: { value: { type: Type.STRING, nullable: true }, source: { type: Type.STRING, nullable: true } },
  required: ["value", "source"],
});

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Keep only fields whose source words really appear in the text. Anything else becomes null. */
function guardFields(obj: Record<string, { value: string | null; source: string | null } | undefined>, text: string) {
  const hay = norm(text);
  const out: Record<string, { value: string; source: string }> = {};
  for (const [k, f] of Object.entries(obj)) {
    if (!f || f.value === null || f.value === undefined || String(f.value).trim() === "") continue;
    if (!f.source || !hay.includes(norm(f.source))) continue;
    // A priority must be said in words ("cheapest", "most reliable"…), not read into a deadline like "7 days max".
    if (k === "seller_priority" && !norm(f.source).includes(norm(String(f.value)).replace(/^most /, "").slice(0, 4))) continue;
    out[k] = { value: String(f.value), source: f.source };
  }
  return out;
}

// ---------------------------------------------------------------- chat message → field updates

export const CHAT_BOOKING_FIELDS = [
  "seller_name", "origin_city", "destination_city", "destination_country", "destination_type",
  "ready_date", "seller_priority", "pallets", "cartons", "declared_value", "gross_weight_kg",
  "appointment_booked", "preferred_carrier",
] as const;
export const CHAT_ITEM_FIELDS = [
  "sku", "description", "hs_code", "quantity", "units_per_carton", "cartons", "unit_price",
  "unit_weight_kg", "country_of_origin",
] as const;

export type ChatExtraction = {
  booking: Record<string, { value: string; source: string }>;
  items: Record<string, { value: string; source: string }>[];
  unknown: string[]; // fields the seller said they don't know
};

const chatSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    booking: {
      type: Type.OBJECT,
      properties: Object.fromEntries(CHAT_BOOKING_FIELDS.map((f) => [f, field(f)])),
    },
    items: {
      type: Type.ARRAY,
      items: { type: Type.OBJECT, properties: Object.fromEntries(CHAT_ITEM_FIELDS.map((f) => [f, field(f)])) },
    },
    unknown_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["booking", "items", "unknown_fields"],
};

export async function extractFromChat(message: string, lastQuestion: string | null, knownSkus: string[]): Promise<ChatExtraction> {
  const system = `You read a seller's chat message about an export shipment and return the shipment details it states.
${NO_GUESS}
- "source" must be copied from the SELLER MESSAGE only, never from the app's question.
- The app's question may list the allowed choices (e.g. "the destination city (Amsterdam, Rotterdam)"). If the seller's message
  names one of them, return it: it's the seller's answer, with the seller's words as the source.
- Booking fields: seller_name, origin_city, destination_city, destination_country, destination_type ("Warehouse" or "Business address"),
  ready_date (as written), seller_priority (Cheapest/Fastest/Most reliable/Balanced, only if the seller says it), pallets, cartons (total for the shipment),
  declared_value (total value), gross_weight_kg, appointment_booked ("Yes"/"No", delivery slot at the warehouse), preferred_carrier.
- Items: one entry per product mentioned, with sku, description, hs_code, quantity (units), units_per_carton, cartons (for that item), unit_price, unit_weight_kg, country_of_origin.
  If the message changes an existing item, include its sku. Existing SKUs: ${knownSkus.join(", ") || "none"}.
- unknown_fields: names of fields the seller explicitly says they don't know or don't have (e.g. "I don't know the HS code" → ["hs_code"]). Otherwise [].
- If the seller answers the app's question with bare values (e.g. "3, 90"), map them in the order the question asked for them.`;
  const contents = `APP'S LAST QUESTION: ${lastQuestion ?? "(none)"}\n\nSELLER MESSAGE:\n${message}`;
  type Raw = {
    booking?: Record<string, { value: string | null; source: string | null }>;
    items?: Record<string, { value: string | null; source: string | null }>[];
    unknown_fields?: string[];
  };
  // A single reading sometimes leaves out details the message clearly states (then the seller is asked again).
  // So two models read it at the same time and their readings are combined: the first one wins where both
  // found a value, the second fills what the first left out. Every value still has to quote the message.
  const readings = await Promise.allSettled([0, 1].map((n) => generateJson<Raw>(contents, chatSchema, system, n)));
  const ok = readings.filter((r): r is PromiseFulfilledResult<Raw> => r.status === "fulfilled").map((r) => r.value);
  if (!ok.length) throw (readings[0] as PromiseRejectedResult).reason;
  const raw = ok.reduce(mergeReadings);
  return {
    booking: guardFields(raw.booking ?? {}, message),
    items: (raw.items ?? []).map((it) => guardFields(it, message)).filter((it) => Object.keys(it).length > 0),
    unknown: (raw.unknown_fields ?? []).filter((f) => ([...CHAT_BOOKING_FIELDS, ...CHAT_ITEM_FIELDS] as readonly string[]).includes(f)),
  };
}

type Reading = { value: string | null; source: string | null };
const has = (f?: Reading) => !!f && f.value !== null && f.value !== undefined && String(f.value).trim() !== "";
const fillMissing = (a: Record<string, Reading> = {}, b: Record<string, Reading> = {}) => {
  const out = { ...a };
  for (const [k, f] of Object.entries(b)) if (!has(out[k]) && has(f)) out[k] = f;
  return out;
};
/** Combine two readings of one message: `a` wins, `b` fills its gaps. Items are paired by SKU, else by position. */
export function mergeReadings<R extends { booking?: Record<string, Reading>; items?: Record<string, Reading>[]; unknown_fields?: string[] }>(a: R, b: R): R {
  const sku = (it: Record<string, Reading>) => (has(it.sku) ? String(it.sku.value).trim().toLowerCase() : null);
  const items = (a.items ?? []).map((it) => ({ ...it }));
  const used = new Set<number>();
  (b.items ?? []).forEach((bi, n) => {
    let i = sku(bi) ? items.findIndex((ai) => sku(ai) === sku(bi)) : -1;
    if (i < 0 && !sku(bi) && n < items.length) i = n;
    if (i < 0 && sku(bi)) i = items.findIndex((ai, k) => !sku(ai) && !used.has(k));
    if (i >= 0) { items[i] = fillMissing(items[i], bi); used.add(i); } else items.push({ ...bi });
  });
  return { ...a, booking: fillMissing(a.booking, b.booking), items, unknown_fields: [...new Set([...(a.unknown_fields ?? []), ...(b.unknown_fields ?? [])])] };
}

// ---------------------------------------------------------------- documents → fields


export async function extractDocument(kind: DocKind, data: Buffer, mimeType: string): Promise<ExtractedDoc> {
  const spec = DOC_FIELDS[kind];
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      ...Object.fromEntries(spec.totals.map((f) => [f, field(f)])),
      items: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: Object.fromEntries(spec.item.map((f) => [f, field(f)])) } },
    },
    required: [...spec.totals, "items"],
  };
  const label = kind === "commercial_invoice" ? "commercial invoice" : "packing list";
  const system = `You read a ${label} for an export shipment and return its fields.\n${NO_GUESS}\n- Do not add up lines to make a total: only return a total if the document prints it.`;
  const isText = mimeType.startsWith("text/") || mimeType === "application/json";
  const contents = isText
    ? [{ text: `${label.toUpperCase()}:\n${data.toString("utf8")}` }]
    : [{ inlineData: { mimeType, data: data.toString("base64") } }, { text: `Read this ${label}.` }];
  const raw = await generateJson<Record<string, unknown>>(contents, schema, system);

  // Guard: for text documents we can check every source; for PDFs/images the seller reviews each value.
  const clean = (o: Record<string, { value: string | null; source: string | null }>) => {
    const out: Record<string, { value: string | null; source: string | null }> = {};
    for (const [k, f] of Object.entries(o)) {
      const ok = f && f.value !== null && String(f.value).trim() !== "" && (!isText || (f.source && norm(data.toString("utf8")).includes(norm(f.source))));
      out[k] = ok ? { value: String(f.value), source: f.source } : { value: null, source: null };
    }
    return out;
  };
  const { items, ...totals } = raw as { items?: Record<string, { value: string | null; source: string | null }>[] };
  return { ...clean(totals as Record<string, { value: string | null; source: string | null }>), items: (items ?? []).map(clean) } as ExtractedDoc;
}

// ---------------------------------------------------------------- customs email → suggested status

export type CustomsSuggestion = {
  status: "Cleared" | "On hold" | "Rejected" | null;
  reason: string | null;           // exact words from the email, or null if not found
  reasonFoundInEmail: boolean;
  next_steps: string | null;
  responsible: "seller" | "warehouse" | "forwarder" | "admin" | null;
};

export async function readCustomsEmail(text: string): Promise<CustomsSuggestion> {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      status: { type: Type.STRING, enum: ["Cleared", "On hold", "Rejected"], nullable: true },
      reason_exact_words: { type: Type.STRING, nullable: true },
      next_steps: { type: Type.STRING, nullable: true },
      responsible: { type: Type.STRING, enum: ["seller", "warehouse", "forwarder", "admin"], nullable: true },
    },
    required: ["status", "reason_exact_words", "next_steps", "responsible"],
  };
  const system = `You read an email from customs or a freight forwarder about one shipment.
- status: "Cleared", "On hold" or "Rejected" only if the email clearly says so; otherwise null.
- reason_exact_words: copy the sentence(s) giving the reason, character for character. Do not reword. null if no reason is given.
- next_steps: what the email asks someone to do, in short plain words. Only what the email says; null if nothing.
- responsible: who has to act according to the email (seller = the exporter/shipper/supplier documents, warehouse, forwarder, admin). null if unclear.`;
  const raw = await generateJson<{ status: CustomsSuggestion["status"]; reason_exact_words: string | null; next_steps: string | null; responsible: CustomsSuggestion["responsible"] }>(
    `EMAIL:\n${text}`, schema, system);
  const found = !!raw.reason_exact_words && norm(text).includes(norm(raw.reason_exact_words));
  return {
    status: raw.status ?? null,
    reason: found ? raw.reason_exact_words : null,
    reasonFoundInEmail: found,
    next_steps: raw.next_steps ?? null,
    responsible: raw.responsible ?? null,
  };
}

// ---------------------------------------------------------------- plain-words summary of a code result

/** Short friendly summary of a result made by code. Discarded if it mentions any number code didn't produce. */
export async function explainResult(result: CheckResult): Promise<string | null> {
  const facts = {
    headline: result.headline,
    issues: result.issues.map((i) => ({ rule: i.code, level: i.kind, problem: i.message, fix: i.fix, who: i.owner })),
    notes: result.notes,
    carrier: result.carrier && {
      pick: result.carrier.pick, reason: result.carrier.reason, removed: result.carrier.removed,
      others: result.carrier.alternatives.map((a) => ({ name: a.name, price: a.price, days: a.transitDays, onTime: a.onTimePct })),
    },
  };
  const schema: Schema = { type: Type.OBJECT, properties: { summary: { type: Type.STRING } }, required: ["summary"] };
  const system = `Explain this shipment check result to a small business seller in 2-4 short, friendly sentences.
Use only the facts given. Do not change any number, rule result or carrier. Do not add advice that isn't in the facts.
Never say the shipment is "compliant", "cleared" or "booked".`;
  try {
    const { summary } = await generateJson<{ summary: string }>(JSON.stringify(facts), schema, system);
    const allowed = new Set((JSON.stringify(facts).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, "")));
    const used = (summary.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));
    if (used.some((n) => !allowed.has(n))) return null;
    if (/\b(compliant|cleared|booked)\b/i.test(summary)) return null;
    return summary;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- questions about one shipment

/** Answer a seller's question using only the shipment facts code gives it. Null if it can't (or breaks the guard). */
export async function answerAboutShipment(question: string, facts: object): Promise<string | null> {
  const schema: Schema = { type: Type.OBJECT, properties: { answer: { type: Type.STRING } }, required: ["answer"] };
  const system = `You answer a seller's question about ONE export shipment, in 1-3 short, friendly sentences.
Use only the FACTS. If the facts don't contain the answer, say you don't have that information and suggest who to ask.
Never invent dates, prices, references or statuses. Never say the shipment is "compliant".
Only say something is booked or confirmed if the facts say it was confirmed by the carrier or warehouse.`;
  try {
    const factsText = JSON.stringify(facts);
    const { answer } = await generateJson<{ answer: string }>(`FACTS:\n${factsText}\n\nQUESTION:\n${question}`, schema, system);
    const allowed = new Set((`${factsText} ${question}`.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, "")));
    const used = (answer.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));
    if (used.some((n) => !allowed.has(n)) || /\bcompliant\b/i.test(answer)) return null;
    return answer;
  } catch {
    return null;
  }
}
