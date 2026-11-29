import { handler } from "@/lib/api";
import { currentSandbox } from "@/lib/sandbox";
import { resetVisitor } from "@/lib/seed";

/** "Reset demo": anyone can put the sample shipments back and remove their own test bookings. */
export const POST = handler(async () => {
  await resetVisitor((await currentSandbox()) ?? null);
  return { ok: true };
});
