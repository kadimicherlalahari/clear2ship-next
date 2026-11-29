import ExcelJS from "exceljs";
import { sampleBooking } from "@/lib/sampleBooking";

/** A filled-in workbook to try Upload Excel with (dates from today, so it never goes stale). */
export async function GET() {
  const bookings = [
    { id: "XL-01", b: sampleBooking("clean") },
    { id: "XL-02", b: sampleBooking("problems") },
    { id: "XL-03", b: sampleBooking("check") },
  ];
  const wb = new ExcelJS.Workbook();
  const bs = wb.addWorksheet("Bookings");
  bs.addRow(["Booking ID", "Seller name", "Origin city", "Origin country", "Destination city", "Destination country", "Destination type",
    "Ready to ship date", "Seller priority", "Pallets", "Cartons", "Total declared value", "Currency", "Total gross weight (kg)", "Delivery appointment booked"]);
  const is = wb.addWorksheet("Items");
  is.addRow(["Booking ID", "SKU", "Description", "HS code", "Quantity (units)", "Unit price", "Units per carton", "Cartons", "Unit weight (kg)", "Country of origin"]);
  for (const { id, b } of bookings) {
    bs.addRow([id, b.seller_name, b.origin_city, "United Kingdom", b.destination_city, b.destination_country, b.destination_type,
      b.ready_date, b.seller_priority, Number(b.pallets), Number(b.cartons), Number(b.declared_value), "GBP", Number(b.gross_weight_kg), b.appointment_booked]);
    for (const i of b.items) {
      is.addRow([id, i.sku, i.description, i.hs_code, Number(i.quantity), Number(i.unit_price), Number(i.units_per_carton), Number(i.cartons),
        Number(i.unit_weight_kg), i.country_of_origin]);
    }
  }
  for (const ws of [bs, is]) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => { c.width = 20; });
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="clear2ship_sample_bookings.xlsx"',
    },
  });
}
