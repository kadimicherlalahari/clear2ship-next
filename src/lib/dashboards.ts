// Data for the role dashboards (warehouse, forwarder, carrier). Read-only queries.
import { q, type Row } from "./db";
import { CARRIERS } from "./rules/constants";
import { visibleSql } from "./sandbox";

const transitDays = (carrier: string | null) => CARRIERS.find((c) => c.name === carrier)?.transitDays ?? 0;

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);

/** Expected arrival = confirmed (or requested) collection + the carrier's transit days. */
export function expectedArrival(s: Row): string | null {
  const from = iso(s.carrier_pickup_date) ?? iso(s.collection_date);
  if (!from) return null;
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + transitDays(s.selected_carrier));
  return d.toISOString().slice(0, 10);
}

const SHIPMENT_COLS = `s.id, s.seller_name, s.seller_email, s.origin_city, s.destination_city, s.destination_country, s.destination_type,
  s.status, s.pending_action, s.responsible_role, s.updated_at, s.submitted_at, s.ready_date, s.pallets, s.cartons, s.gross_weight_kg,
  s.declared_value, s.selected_carrier, s.collection_date, s.collection_window, s.carrier_status, s.carrier_ref, s.carrier_pickup_date,
  s.carrier_pickup_time, s.carrier_note, s.carrier_confirmed_at, s.appointment_status, s.appointment_date, s.appointment_time, s.appointment_ref, s.appointment_note,
  s.appointment_confirmed_at, s.warehouse_result, s.warehouse_note, s.goods_received_at, s.declaration_ref, s.declaration_date,
  s.customs_status, s.customs_reason, s.customs_next_steps, s.customs_responsible, s.customs_reply_at, s.appointment_booked,
  (SELECT string_agg(i.sku || ' × ' || i.quantity, ', ' ORDER BY i.position) FROM items i WHERE i.shipment_id = s.id) AS goods,
  (SELECT count(*)::int FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open' AND x.severity = 'RED') AS reds`;

const withArrival = (rows: Row[]): Row[] => rows.map((r) => ({ ...r, expected_arrival: expectedArrival(r) }));

/** Last email to the seller for each shipment (so the warehouse sees the seller was told). */
async function lastSellerEmail(ids: string[]) {
  if (!ids.length) return new Map<string, Row>();
  const rows = await q(
    `SELECT DISTINCT ON (shipment_id) shipment_id, subject, sent_at, provider_id
       FROM emails WHERE shipment_id = ANY($1) AND kind IN ('goods_result', 'appointment_confirmed', 'appointment_declined', 'appointment_proposed', 'issues')
      ORDER BY shipment_id, sent_at DESC`, [ids]);
  return new Map(rows.map((r) => [r.shipment_id, r]));
}

export async function warehouseDashboard() {
  const V = await visibleSql();
  const scheduled = withArrival(await q(
    `SELECT ${SHIPMENT_COLS} FROM shipments s
      WHERE ${V} AND s.destination_type = 'Warehouse' AND s.appointment_status IN ('confirmed', 'seller_booked') AND s.declaration_ref IS NULL
        AND s.status NOT IN ('Delivered')
      ORDER BY s.appointment_date NULLS LAST, s.appointment_time`));
  const pending = withArrival(await q(
    `SELECT ${SHIPMENT_COLS},
            (SELECT max(e.created_at) FROM events e WHERE e.shipment_id = s.id AND e.action LIKE '%delivery slot%') AS requested_at
       FROM shipments s WHERE ${V} AND s.appointment_status IN ('requested', 'proposed')
      ORDER BY (s.appointment_status = 'proposed'), s.carrier_pickup_date NULLS LAST`));
  const history = withArrival(await q(
    `SELECT ${SHIPMENT_COLS} FROM shipments s
      WHERE ${V} AND s.destination_type = 'Warehouse' AND (s.appointment_status IS NOT NULL OR s.warehouse_result IS NOT NULL)
      ORDER BY s.updated_at DESC`));
  const told = await lastSellerEmail(history.map((h) => h.id));
  return { scheduled, pending, history: history.map((h) => ({ ...h, seller_told: told.get(h.id) ?? null })) };
}

export async function forwarderDashboard() {
  const V = await visibleSql();
  const [ready, awaiting, exceptions, done, coming, toConfirm] = await Promise.all([
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s WHERE ${V} AND s.status = 'Ready for customs' ORDER BY s.updated_at`),
    q(`SELECT ${SHIPMENT_COLS},
              (SELECT count(*)::int FROM customs_messages m WHERE m.shipment_id = s.id AND m.confirmed_at IS NULL AND m.dismissed_at IS NULL) AS unconfirmed
         FROM shipments s WHERE ${V} AND s.status = 'Declaration submitted' ORDER BY s.declaration_date`),
    q(`SELECT ${SHIPMENT_COLS},
              (SELECT r.message FROM customs_replies r WHERE r.shipment_id = s.id ORDER BY r.created_at DESC LIMIT 1) AS last_reply,
              (SELECT max(m.confirmed_at) FROM customs_messages m WHERE m.shipment_id = s.id AND m.confirmed_status IN ('On hold', 'Rejected')) AS hold_since
         FROM shipments s WHERE ${V} AND s.status IN ('On hold', 'Rejected') ORDER BY s.customs_reply_at DESC NULLS LAST, s.updated_at`),
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s WHERE ${V} AND s.status IN ('Cleared', 'Delivered') ORDER BY s.status, s.updated_at DESC`),
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s
        WHERE ${V} AND s.submitted_at IS NOT NULL AND s.declaration_ref IS NULL AND s.status NOT IN ('Ready for customs')
        ORDER BY s.updated_at DESC`),
    q(`SELECT m.id, m.shipment_id, m.suggested_status, m.suggested_reason, m.created_at, s.seller_name
         FROM customs_messages m JOIN shipments s ON s.id = m.shipment_id
        WHERE ${V} AND m.confirmed_at IS NULL AND m.dismissed_at IS NULL ORDER BY m.created_at`),
  ]);
  return { ready, awaiting, exceptions, done, coming: withArrival(coming), toConfirm };
}

export async function carrierDashboard() {
  const V = await visibleSql();
  const [requests, scheduled, history] = await Promise.all([
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s WHERE ${V} AND s.carrier_status = 'requested' ORDER BY s.collection_date`),
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s WHERE ${V} AND s.carrier_status = 'confirmed' AND s.status NOT IN ('Delivered', 'Cleared')
         ORDER BY s.carrier_pickup_date, s.carrier_pickup_time`),
    q(`SELECT ${SHIPMENT_COLS} FROM shipments s WHERE ${V} AND s.carrier_status IS NOT NULL ORDER BY s.updated_at DESC`),
  ]);
  return { requests: withArrival(requests), scheduled: withArrival(scheduled), history: withArrival(history) };
}

/**
 * Bookings waiting on the seller (the hero's "Need you now" count): what to do, the main problem,
 * how long it has been waiting, and the numbers behind it. Most urgent first.
 */
export async function sellerTasks() {
  const V = await visibleSql();
  const rows = await q(
    `SELECT ${SHIPMENT_COLS},
            (SELECT count(*)::int FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open' AND x.severity = 'AMBER') AS ambers,
            (SELECT x.message FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open'
               ORDER BY (x.severity = 'RED') DESC, x.first_seen_at LIMIT 1) AS top_issue,
            (SELECT x.fix FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open'
               ORDER BY (x.severity = 'RED') DESC, x.first_seen_at LIMIT 1) AS top_fix,
            (SELECT count(*)::int FROM alerts a WHERE a.shipment_id = s.id AND a.resolved_at IS NULL
               AND a.actions IS NOT NULL AND a.severity IN ('warning', 'error')) AS open_alerts,
            COALESCE(
              CASE WHEN s.customs_status IN ('On hold', 'Rejected')
                THEN (SELECT max(m.confirmed_at) FROM customs_messages m WHERE m.shipment_id = s.id AND m.confirmed_status = s.customs_status) END,
              (SELECT min(x.first_seen_at) FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open' AND x.severity = 'RED'),
              (SELECT max(a.created_at) FROM alerts a WHERE a.shipment_id = s.id AND a.resolved_at IS NULL AND a.actions IS NOT NULL),
              s.updated_at
            ) AS waiting_since
       FROM shipments s
      WHERE ${V} AND s.responsible_role = 'seller' AND s.status <> 'Draft'
      ORDER BY (SELECT count(*) FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open' AND x.severity = 'RED') DESC, waiting_since`,
  );
  return rows;
}

/**
 * Admin bird's-eye view: everything across every role, as live counts. Read-only.
 * Nothing here is estimated: every number is counted from the tables.
 */
export async function adminOverview() {
  const V = await visibleSql();
  // Only the shipments this visitor can see (and the rows that belong to them).
  const S = `(SELECT * FROM shipments s WHERE ${V})`;
  const mine = (col: string) => `${col} IN (SELECT id FROM ${S} v)`;
  const [statuses, owners, issues, totals, activity, carriers, customs, lanes, alerts, channels, emails, stuck, recent] = await Promise.all([
    q(`SELECT status, count(*)::int AS n FROM ${S} s GROUP BY status`),
    q(`SELECT COALESCE(responsible_role, 'nobody') AS role, count(*)::int AS n FROM ${S} s
        WHERE status NOT IN ('Delivered', 'Draft') GROUP BY 1`),
    q(`SELECT code, severity, count(*)::int AS n, count(DISTINCT shipment_id)::int AS shipments,
              min(message) AS example
         FROM issues WHERE status = 'open'
          AND shipment_id IN (SELECT id FROM ${S} s WHERE status NOT IN ('Draft', 'Delivered'))
        GROUP BY code, severity`),
    q(`SELECT count(*)::int AS all,
              count(*) FILTER (WHERE status NOT IN ('Draft', 'Delivered'))::int AS in_flight,
              count(*) FILTER (WHERE status = 'Delivered')::int AS delivered,
              count(*) FILTER (WHERE status = 'Draft')::int AS drafts,
              COALESCE(sum(pallets) FILTER (WHERE status NOT IN ('Draft', 'Delivered')), 0)::int AS pallets,
              COALESCE(sum(gross_weight_kg) FILTER (WHERE status NOT IN ('Draft', 'Delivered')), 0)::float AS kg,
              COALESCE(sum(declared_value) FILTER (WHERE status NOT IN ('Draft', 'Delivered')), 0)::float AS value,
              count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new_7d,
              count(*) FILTER (WHERE status NOT IN ('Delivered', 'Cleared', 'Draft') AND updated_at < now() - interval '24 hours')::int AS stuck,
              (SELECT count(DISTINCT x.shipment_id)::int FROM issues x JOIN ${S} y ON y.id = x.shipment_id
                WHERE x.status = 'open' AND x.severity = 'RED' AND y.status NOT IN ('Draft', 'Delivered')) AS with_red
         FROM ${S} s`),
    q(`SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'Europe/London'), 'YYYY-MM-DD') AS day,
              CASE WHEN actor_role IN ('seller', 'warehouse', 'forwarder', 'carrier') THEN actor_role ELSE 'system' END AS role,
              count(*)::int AS n
         FROM events WHERE ${mine("shipment_id")} AND created_at > now() - interval '14 days' GROUP BY 1, 2`),
    q(`SELECT selected_carrier AS carrier, carrier_status AS status, count(*)::int AS n
         FROM ${S} s WHERE selected_carrier IS NOT NULL AND carrier_status IS NOT NULL GROUP BY 1, 2`),
    q(`SELECT customs_status AS status, count(*)::int AS n FROM ${S} s WHERE customs_status IS NOT NULL GROUP BY 1`),
    q(`SELECT COALESCE(origin_city, '?') AS origin, COALESCE(destination_country, '?') AS country,
              count(*)::int AS n, COALESCE(sum(pallets), 0)::int AS pallets
         FROM ${S} s WHERE status <> 'Draft' GROUP BY 1, 2 ORDER BY n DESC, pallets DESC`),
    q(`SELECT severity, count(*)::int AS n,
              count(*) FILTER (WHERE actions IS NOT NULL)::int AS actionable
         FROM alerts WHERE ${mine("shipment_id")} AND resolved_at IS NULL GROUP BY 1`),
    q(`SELECT ch.key AS channel, ch.value->>'status' AS status, count(*)::int AS n
         FROM alerts a, jsonb_each(COALESCE(a.channels, '{}'::jsonb)) ch
        WHERE ${mine("a.shipment_id")} AND a.created_at > now() - interval '30 days' GROUP BY 1, 2`),
    q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE error IS NOT NULL)::int AS failed,
              count(*) FILTER (WHERE sent_at > now() - interval '24 hours')::int AS today
         FROM emails WHERE ${mine("shipment_id")}`),
    q(`SELECT s.id, s.seller_name, s.status, s.pending_action, s.responsible_role, s.updated_at,
              (SELECT count(*)::int FROM issues x WHERE x.shipment_id = s.id AND x.status = 'open' AND x.severity = 'RED') AS reds
         FROM shipments s
        WHERE ${V} AND s.status NOT IN ('Delivered', 'Cleared', 'Draft') AND s.updated_at < now() - interval '24 hours'
        ORDER BY s.updated_at LIMIT 6`),
    q(`SELECT e.shipment_id, e.actor_role, e.actor_name, e.action, e.created_at
         FROM events e WHERE ${mine("e.shipment_id")} ORDER BY e.created_at DESC LIMIT 8`),
  ]);
  return { statuses, owners, issues, totals: totals[0], activity, carriers, customs, lanes, alerts, channels, emails: emails[0], stuck, recent };
}
