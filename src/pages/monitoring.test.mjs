import test from "node:test";
import assert from "node:assert/strict";
import { stats, candidates, pulse } from "./monitoring.mjs";
test("Baseline and five-day trend exclude simulation and notes", () => {
  const rows = [90, 81, 80, 79, 78].map((value, i) => ({
    kind: "reading",
    label: "Pulse",
    value,
    at: "2026-01-0" + (5 - i),
  }));
  const [s] = stats([{ kind: "note", label: "Pulse" }, ...rows]);
  assert.equal(s.baseline, 79.5);
  assert.equal(s.trend, 1);
  assert.ok(s.flag);
  assert.equal(stats(rows.slice(0, 3))[0].baseline, null);
});
test("Report units must match", () =>
  assert.deepEqual(
    candidates("Glucose 4 mmol/L\nHbA1c 5.2%\nCreatinine 1 mg/dL"),
    [
      { label: "HbA1c", value: "5.2" },
      { label: "Creatinine", value: "1" },
    ],
  ));
test("Bluetooth 8 and 16 bit pulse", () => {
  assert.equal(pulse(new DataView(Uint8Array.of(0, 74).buffer)), 74);
  assert.equal(pulse(new DataView(Uint8Array.of(1, 2, 1).buffer)), 258);
});
