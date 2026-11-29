// Demo sandbox: every visitor (browser) gets their own id in a cookie (set by src/middleware.ts).
// Bookings they create carry that id and are only listed for them; the curated sample shipments
// (sandbox NULL) are shared. So one reviewer's test bookings never show up for the next one.
import { cookies } from "next/headers";
import { isSandboxId, SANDBOX_COOKIE } from "./sandbox-id";

/**
 * The visitor's sandbox id. `undefined` outside a request (scripts, seed, tests): no filtering.
 * `null` in a request without a valid cookie: only the shared samples.
 */
export async function currentSandbox(): Promise<string | null | undefined> {
  let jar;
  try { jar = await cookies(); } catch { return undefined; }
  const v = jar.get(SANDBOX_COOKIE)?.value;
  return isSandboxId(v) ? v : null;
}

/**
 * SQL condition: the shipment (table alias `alias`) is visible to this visitor.
 * The id is checked against a strict pattern, so it is safe to inline.
 */
export async function visibleSql(alias = "s") {
  const sb = await currentSandbox();
  if (sb === undefined) return "TRUE";
  const col = alias ? `${alias}.sandbox` : "sandbox";
  return sb ? `(${col} IS NULL OR ${col} = '${sb}')` : `${col} IS NULL`;
}
