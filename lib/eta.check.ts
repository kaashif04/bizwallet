// npx tsx lib/eta.check.ts
import { etaMinutes as e } from "./eta";
import assert from "node:assert/strict";
const bev = { id: "b", name: "Beverage Counter" }, kit = { id: "k", name: "Goreng Counter" };
assert.equal(e([{ station: bev, quantity: 1 }], [], 20), 5);                       // one teh tarik: 5 min, not 20
assert.equal(e([{ station: bev, quantity: 1 }, { station: kit, quantity: 1 }], [], 20), 20); // food sets the pace
assert.equal(e([{ station: kit, quantity: 1 }], [{ station: kit, quantity: 9 }], 20), 23); // 9 dishes ahead
assert.equal(e([{ station: bev, quantity: 1 }], [{ station: kit, quantity: 30 }], 20), 5); // a busy kitchen doesn't slow drinks
assert.equal(e([{ station: kit, quantity: 8 }], [], 20), 25);                      // big order
assert.equal(e([{ station: kit, quantity: 1 }], [{ station: kit, quantity: 500 }], 20), 45); // capped
console.log("eta ok");
