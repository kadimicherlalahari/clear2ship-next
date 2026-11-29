// Clean the database back to the curated demo: deletes EVERY booking that isn't a sample, then reloads the samples.
// Usage: npx tsx scripts/reset-demo.ts --yes      (uses DATABASE_URL from .env.local; empty = local PGlite)
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This deletes every non-sample booking in", process.env.DATABASE_URL ? "the Neon database" : "the local database", "- run again with --yes.");
    return;
  }
  const { resetDemo } = await import("../src/lib/seed");
  console.table(await resetDemo());
}

main().catch((err) => {
  console.error(process.env.DEBUG ? err : err.message ?? err);
  process.exit(1);
});
