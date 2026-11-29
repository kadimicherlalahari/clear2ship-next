// Sample bookings behind the form's "Fill sample" buttons (for demos and reviewers).
import type { FormBooking } from "../components/BookingForm";

/** DD-MM-YYYY, `days` from today, so a sample's ready date is never in the past (R-10). */
export function dateFromToday(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
}

/** Sample bookings for trying the form: one that passes every check, one with mistakes to fix, one AMBER. */
export function sampleBooking(kind: "clean" | "problems" | "check"): FormBooking {
  const clean: FormBooking = {
    seller_name: "Northfield Goods", origin_city: "Manchester", destination_country: "Germany", destination_city: "Frankfurt",
    destination_type: "Warehouse", appointment_booked: "Yes", ready_date: dateFromToday(7), seller_priority: "Balanced",
    pallets: "3", cartons: "120", gross_weight_kg: "720", declared_value: "7200", preferred_carrier: "",
    items: [
      { sku: "MUG-01", description: "Ceramic coffee mug, 350 ml", hs_code: "691200", quantity: "1080", units_per_carton: "12",
        cartons: "90", unit_price: "5", unit_weight_kg: "0.5", country_of_origin: "United Kingdom" },
      { sku: "TEA-02", description: "Cotton tea towel", hs_code: "630260", quantity: "600", units_per_carton: "20",
        cartons: "30", unit_price: "3", unit_weight_kg: "0.1", country_of_origin: "India" },
    ],
  } as unknown as FormBooking;
  if (kind === "clean") return clean;
  // R-08 only (AMBER): can ship once the seller has checked it.
  if (kind === "check") return { ...clean, appointment_booked: "No" } as unknown as FormBooking;
  // R-01 (HS code lost a digit), R-02 (declared value doesn't add up), R-08 (no warehouse appointment).
  return {
    ...clean, declared_value: "8000", appointment_booked: "No",
    items: [{ ...clean.items[0], hs_code: "69120" }, clean.items[1]],
  } as unknown as FormBooking;
}

/** Chat messages to try: one with everything (goes straight to the checks), one short (the chat asks for the rest). */
export function sampleChatMessages() {
  return [
    {
      label: "A complete booking",
      text: `Hi, this is Northfield Goods. Please book 3 pallets (90 cartons, 620 kg gross) from Manchester to our customer's warehouse in Frankfurt, Germany - the delivery slot is already booked. Ready on ${dateFromToday(7)}. It's 1,080 ceramic coffee mugs (SKU MUG-01, HS code 691200, made in the UK), 12 per carton, £5 each, 0.5 kg each, so £5,400 in total. Cheapest carrier please.`,
    },
    { label: "A short one (it asks for the rest)", text: "I need to send 2 pallets of cotton t-shirts from Leeds to a business in Paris next week." },
  ];
}

/** Customs emails a forwarder might paste, for trying "Read email" on a declared shipment. */
export function sampleCustomsEmails(shipmentId: string) {
  return [
    {
      label: "On hold",
      text: `From: clearance@example-broker.test\nSubject: ${shipmentId} - goods on hold\n\nHello,\nCustoms have placed shipment ${shipmentId} on hold. Reason: The commercial invoice does not show the country of origin for each line. Please send a corrected invoice listing the origin of every item within 3 working days.\nRegards, Clearance desk`,
    },
    {
      label: "Cleared",
      text: `From: clearance@example-broker.test\nSubject: ${shipmentId} released\n\nGood afternoon,\nThe declaration for ${shipmentId} has been accepted and the goods are released by customs. No further action is needed.\nKind regards, Clearance desk`,
    },
  ];
}
