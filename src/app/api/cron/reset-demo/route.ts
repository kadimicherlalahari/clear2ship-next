import { handler, HttpError } from "@/lib/api";
import { resetDemo } from "@/lib/seed";

/**
 * Nightly (Vercel Cron): the samples go back to their starting state and visitor bookings
 * untouched for a day are removed, so every reviewer starts from the same clean demo.
 */
export const GET = handler(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "Not allowed.");
  return { shipments: (await resetDemo({ keepHours: 24 })).length };
});
