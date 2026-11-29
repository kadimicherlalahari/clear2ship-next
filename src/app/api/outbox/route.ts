import { visibleSql } from "@/lib/sandbox";
import { handler } from "@/lib/api";
import { q } from "@/lib/db";

export const GET = handler(async () => ({
  emails: await q(`SELECT e.id, e.shipment_id, e.kind, e.to_address, e.subject, e.body, e.provider_id, e.error, e.sent_at FROM emails e JOIN shipments s ON s.id = e.shipment_id WHERE ${await visibleSql()} ORDER BY e.sent_at DESC LIMIT 200`),
}));
