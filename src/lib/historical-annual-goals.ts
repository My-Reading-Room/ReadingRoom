export function parseHistoricalAnnualGoals(input: unknown, currentYear: number) {
  const result = new Map<number, number>();
  for (const row of Array.isArray(input) ? input : []) {
    if (!row || typeof row !== "object") continue;
    const match = /^(?:TITLES_READ_YEAR_)(\d{4})$/.exec(String(row.goal_id ?? ""));
    if (!match) continue;
    const year = Number(match[1]),
      target = Number(row.goal_value);
    if (
      year >= 1900 &&
      year < currentYear &&
      Number.isInteger(target) &&
      target >= 1 &&
      target <= 10_000 &&
      !result.has(year)
    )
      result.set(year, target);
  }
  return [...result].map(([year, books]) => ({ year, books })).sort((a, b) => a.year - b.year);
}
