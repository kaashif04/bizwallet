// Festive touches by date, every year, on Kuala Lumpur time. The first match wins, so where two
// meet (Chinese New Year running into Ramadan in 2027) the higher row shows.
// New occasion = one row here plus its look in components/season-art.
const cal = (d: number, calendar: string) => {
  const p = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { timeZone: "Asia/Kuala_Lumpur", month: "numeric", day: "numeric" }).formatToParts(d);
  const n = (t: string) => parseInt(p.find((x) => x.type === t)?.value ?? "0", 10);
  return n("month") * 100 + n("day"); // 25 December = 1225
};
const between = (n: number, from: number, to: number) => (from <= to ? n >= from && n <= to : n >= from || n <= to);

// Deepavali is the day before the new moon month that starts 18 Oct to 15 Nov.
const DAY = 864e5;
const isDeepavali = (d: number) => between(cal(d, "gregory"), 1017, 1114) && cal(d + DAY, "chinese") % 100 === 1;
const nearDeepavali = (d: number) => Array.from({ length: 14 }, (_, i) => i - 3).some((i) => isDeepavali(d + i * DAY)); // 10 days before to 3 after

// ponytail: calculated moon dates, so a festival can be a day off the announced one. The ranges start early and end late enough not to matter.
const SEASONS = [
  { id: "christmas", on: (d: number) => between(cal(d, "gregory"), 1218, 1228) },
  { id: "newyear", on: (d: number) => between(cal(d, "gregory"), 1229, 107) },
  { id: "cny", on: (d: number) => between(cal(d, "chinese"), 1228, 101) }, // the holiday itself, also inside Ramadan (2029 to 2031)
  { id: "raya", on: (d: number) => between(cal(d, "islamic-civil"), 1001, 1015) },
  { id: "haji", on: (d: number) => between(cal(d, "islamic-civil"), 1207, 1213) },
  { id: "puasa", on: (d: number) => between(cal(d, "islamic-civil"), 901, 930) },
  { id: "cny", on: (d: number) => between(cal(d, "chinese"), 1218, 115) },
  { id: "merdeka", on: (d: number) => between(cal(d, "gregory"), 824, 916) },
  { id: "deepavali", on: nearDeepavali },
] as const;

export type SeasonId = (typeof SEASONS)[number]["id"];
export type Season = { id: SeasonId; newYear: number };

export function seasonNow(now = new Date()): Season | null {
  const d = now.getTime();
  const s = SEASONS.find((x) => x.on(d));
  if (!s) return null;
  // The year being welcomed: next year in December, this one in January.
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(now).split("-");
  return { id: s.id, newYear: Number(y) + (m === "12" ? 1 : 0) };
}
