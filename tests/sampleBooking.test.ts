// The form's "Fill sample" buttons: one sample must pass every check, the other must show exactly its 3 mistakes.
import { describe, expect, it } from "vitest";
import { sampleBooking } from "../src/lib/sampleBooking";
import { checkBooking } from "../src/lib/rules/rules";
import type { RawBooking } from "../src/lib/rules/types";

const today = new Date().toISOString().slice(0, 10);
const check = (k: "clean" | "problems" | "check") =>
  checkBooking({ ...sampleBooking(k), origin_country: "United Kingdom", currency: "GBP" } as unknown as RawBooking, { today });

describe("form samples", () => {
  it("clean sample is GREEN", () => {
    const r = check("clean");
    expect(r.issues).toEqual([]);
    expect(r.overall).toBe("GREEN");
  });
  it("problems sample has R-01, R-02 and R-08", () => {
    const r = check("problems");
    expect(r.overall).toBe("RED");
    expect(r.issues.filter((i) => i.kind !== "WARNING").map((i) => i.code)).toEqual(["R-01", "R-02", "R-08"]);
  });
  it("check sample is AMBER (R-08 only)", () => {
    const r = check("check");
    expect(r.overall).toBe("AMBER");
    expect(r.issues.map((i) => i.code)).toEqual(["R-08"]);
  });
});
