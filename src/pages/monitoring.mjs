export const units = {
  Pulse: "bpm",
  "SpO₂": "%",
  Systolic: "mmHg",
  Diastolic: "mmHg",
  Temperature: "°C",
  Glucose: "mg/dL",
  Sleep: "h",
  Steps: "steps",
  HRV: "ms",
  Weight: "kg",
  HbA1c: "%",
  "Total cholesterol": "mg/dL",
  Creatinine: "mg/dL",
};
export function stats(events) {
  return Object.keys(units).flatMap((label) => {
    const rows = events.filter(
      (e) => e.kind === "reading" && e.label === label,
    );
    if (!rows.length) return [];
    const [latest, ...past] = rows;
    const sample = past
      .slice(0, 30)
      .map((r) => r.value)
      .sort((a, b) => a - b);
    const mid = Math.floor(sample.length / 2);
    const baseline =
      sample.length >= 3
        ? (sample[mid] + sample[Math.floor((sample.length - 1) / 2)]) / 2
        : null;
    const change =
      baseline > 0
        ? Math.round(((latest.value - baseline) / baseline) * 100)
        : null;
    const days = new Map();
    for (const row of rows)
      if (!days.has(row.at.slice(0, 10)))
        days.set(row.at.slice(0, 10), row.value);
    const values = [...days.values()].slice(0, 5);
    const trend =
      values.length === 5 &&
      [1, -1].find((sign) =>
        values.slice(1).every((v, i) => (values[i] - v) * sign > 0),
      );
    return [
      {
        latest,
        baseline,
        change,
        trend,
        flag: Math.abs(change) >= 20 || !!trend,
        rows,
      },
    ];
  });
}
export function pulse(v) {
  return v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1);
}
export function candidates(text) {
  return [
    ...text.matchAll(
      /\b(glucose|hba1c|total cholesterol|creatinine)\b[^\d\n]{0,30}(\d+(?:\.\d+)?)\s*(mg\/dl|%)/gi,
    ),
  ].flatMap(([, name, value, unit]) => {
    const label = Object.keys(units).find(
      (k) => k.toLowerCase() === name.toLowerCase(),
    );
    return units[label].toLowerCase() === unit.toLowerCase()
      ? [{ label, value }]
      : [];
  });
}
