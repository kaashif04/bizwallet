// Festive touches by date, every year. Dates are MM-DD in Kuala Lumpur, both ends included.
// A range may cross into January. New occasion = one row here plus its look in components/Season.
const SEASONS = [
  { id: "christmas", from: "12-18", to: "12-28" },
  { id: "newyear", from: "12-29", to: "01-07" },
] as const;

export type Season = { id: (typeof SEASONS)[number]["id"]; newYear: number };

export function seasonNow(now = new Date()): Season | null {
  const [y, ...md] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(now).split("-");
  const d = md.join("-");
  const s = SEASONS.find(({ from, to }) => (from <= to ? d >= from && d <= to : d >= from || d <= to));
  // The year being welcomed: next year in December, this one in January.
  return s ? { id: s.id, newYear: Number(y) + (md[0] === "12" ? 1 : 0) } : null;
}
