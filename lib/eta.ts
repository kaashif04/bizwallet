// Pickup ready-time estimate. Each kitchen station works its own queue; the order is ready when
// its slowest station is. A drinks station takes a few minutes, a cooking one the outlet's prep
// time. Every few dishes already waiting at a station, and every dish past the first few in this
// order, adds a minute or so.
// ponytail: fixed per-dish minutes; learn them from transaction_items ready_at once kitchens mark ready.
export type EtaLine = { station: { id: string; name: string }; quantity: number };

const DRINKS = /bever|drink|minum|\bbar\b/i;

export function etaMinutes(mine: EtaLine[], queue: EtaLine[], prep: number): number {
  const count = (lines: EtaLine[], id: string) => lines.reduce((n, l) => n + (l.station.id === id ? l.quantity : 0), 0);
  let worst = 0;
  for (const id of new Set(mine.map((l) => l.station.id))) {
    const drinks = DRINKS.test(mine.find((l) => l.station.id === id)!.station.name);
    const base = drinks ? 5 : prep;
    const own = count(mine, id);
    const ahead = count(queue, id);
    const extra = Math.min(10, Math.max(0, own - 3)) + Math.min(25, Math.ceil(ahead / (drinks ? 4 : 3)));
    worst = Math.max(worst, base + extra);
  }
  return Math.round(worst);
}
