// Run: node lib/deals.check.mjs
import assert from "node:assert/strict";
import { byPrice, dealBadge, dealTitle } from "./deals.ts";
import { endsLabel } from "./hours.ts";

assert.equal(dealBadge({ kind: "percent", value: 20 }), "20% off");
assert.equal(dealBadge({ kind: "amount", value: 5 }), "RM5 off");
assert.equal(dealBadge({ kind: "amount", value: 2.5 }), "RM2.50 off");

const item = { id: "1", name: "Ma Po Tofu", image_url: null, price: 15, regular_price: 20 };
const base = { id: "d", title: null, ends_at: null, menu_item_id: "1", category_id: null, category: null, items: [item] };
assert.equal(dealTitle({ ...base, kind: "amount", value: 5 }), "Ma Po Tofu");
assert.equal(dealTitle({ ...base, kind: "percent", value: 20, menu_item_id: null, category_id: "c", category: "Tofu" }), "20% off Tofu");
assert.equal(dealTitle({ ...base, kind: "percent", value: 20, title: "Dine-in 20% off" }), "Ma Po Tofu", "a dish deal with an owner's title is headed by the dish");
assert.equal(dealTitle({ ...base, kind: "percent", value: 20, title: "Lunch special", menu_item_id: null, category_id: "c", category: "Tofu" }), "Lunch special");
assert.equal(dealTitle({ ...base, kind: "percent", value: 20, title: "Lunch special", items: [] }), "Lunch special", "no dish name: the owner's title");
assert.equal(dealTitle({ ...base, kind: "percent", value: 20, items: [] }), "20% off");

// Cheapest first, by the price the card prints.
const dish = (id, price) => ({ ...base, id, kind: "percent", value: 20, menu_item_id: id, items: [{ ...item, id, price }] });
const order = (list) => byPrice(list).map((d) => d.id);
const sets = [dish("set2", 169), dish("set3", 299), dish("set1", 99)];
assert.deepEqual(order(sets), ["set1", "set2", "set3"]);
assert.deepEqual(sets.map((d) => d.id), ["set2", "set3", "set1"], "the list passed in is left alone");
// A category deal counts at its cheapest dish (150), equal prices keep their order, no dish goes last.
const tofu = { ...base, id: "tofu", kind: "percent", value: 20, menu_item_id: null, category_id: "c", items: [{ ...item, id: "a", price: 500 }, { ...item, id: "b", price: 150 }] };
const none = { ...dish("none", 1), items: [] };
assert.deepEqual(order([none, dish("x", 169), tofu, dish("y", 169), dish("z", 99)]), ["z", "tofu", "x", "y", "none"]);

// Wed 11 Nov 2026, 2pm in KL (06:00 UTC).
const now = new Date("2026-11-11T06:00:00Z");
assert.equal(endsLabel(null, now), null);
assert.equal(endsLabel("2026-11-11T11:00:00Z", now), "Ends 7pm", "later today");
assert.equal(endsLabel("2026-11-11T11:30:00Z", now), "Ends 7:30pm");
assert.equal(endsLabel("2026-11-11T16:00:00Z", now), "Ends tonight", "midnight KL");
assert.equal(endsLabel("2026-11-15T15:59:00Z", now), "Ends Sun", "this week");
assert.equal(endsLabel("2026-11-20T04:00:00Z", now), "Ends 20 Nov");
console.log("deals: all checks passed");
