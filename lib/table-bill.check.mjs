// Run: node lib/table-bill.check.mjs
import assert from "node:assert/strict";
import { freed, payAction, payPlan, pointsFor, rm, rmShort, signInLabel, unpaidPeople } from "./table-bill.ts";

const item = (id, who, x = {}) => ({ id, name: id, quantity: 1, line_total: 10, options: null, paid: false, who, mine: false, ...x });
const bill = (x = {}) => ({
  table: "4", open: true, id: "b", subtotal: 30, discount: 0, service_charge: 3, sst: 0, rounding: 0, total: 33, paid: 0, remaining: 33, held: 0,
  my_due: 11, my_food: 10, can_pay_all: true, online_pay_min: null, payments: [],
  items: [item("a", "Guest 4F2A", { mine: true }), item("b", "Aisyah"), item("c", "Table")], ...x,
});

assert.deepEqual(unpaidPeople(bill()), ["You", "Aisyah", "Table"]);
assert.deepEqual(unpaidPeople(bill({ items: [item("a", "Aisyah"), item("p", "Table", { parent_id: "a" })] })), ["Aisyah"], "a set's parts aren't a person");

const plan = (x, online = true) => payPlan(bill(x), online);
assert.deepEqual(plan(), { state: "pay", solo: false, all: 33, mine: 11 });
assert.deepEqual(plan({ items: [item("a", "x", { mine: true })], my_due: 33, my_food: 30 }), { state: "pay", solo: true, all: 33, mine: null }, "one person: one button");
assert.equal(plan({ online_pay_min: 20 }).mine, null, "my food is under the minimum");
assert.equal(plan({ online_pay_min: 20 }).all, 33, "the table's isn't");
assert.equal(plan({ online_pay_min: 30 }).all, 33, "exactly the minimum counts");
assert.equal(plan({ online_pay_min: 31 }).state, "counter");
assert.deepEqual(plan({ can_pay_all: false, paid: 11, remaining: 22 }), { state: "pay", solo: false, all: null, mine: 11 }, "part paid: own order only");
assert.equal(plan({ can_pay_all: false, my_due: 0 }).state, "counter");
assert.equal(plan({ held: 33 }).state, "held");
assert.equal(plan({ remaining: 0 }).state, "paid");
assert.equal(plan({}, false).state, "counter", "bill payment switched off");

// "Pay instead": what's payable once the hold is gone (can_pay_all is false while held).
const after = (x) => payPlan(freed(bill({ held: 33, can_pay_all: false, ...x })), true);
assert.deepEqual(after({}), plan(), "an abandoned payment gives everything back");
assert.equal(after({ paid: 11, remaining: 22 }).all, null, "someone really paid: own order only");
assert.equal(after({ paid_at_counter: 5, remaining: 28 }).all, null, "part paid at the counter too");
assert.equal(after({ paid: 10, booking_credit: 10, remaining: 23 }).all, 23, "a booking deposit isn't a payment");

assert.equal(payAction(plan()).label, "Pay for the table");
assert.equal(payAction(plan({ items: [item("a", "x")] })).label, "Pay online");
assert.deepEqual(payAction(plan({ can_pay_all: false })), { mode: "mine", label: "Pay my order", amount: 11 });
assert.equal(payAction(plan({ held: 1 })), null);

assert.equal(rm(1234.5), "RM1,234.50");
assert.equal(rmShort(10), "RM10");
assert.equal(rmShort(12.5), "RM12.50");
assert.equal(pointsFor(36.9, 1), 36);
assert.equal(pointsFor(12.2, 1.5), 18);
assert.equal(pointsFor(16.1, 10), 161, "no floating point loss");
assert.equal(pointsFor(50, null), 0);
assert.equal(signInLabel(36), "Sign in, earn 36 points");
assert.equal(signInLabel(1), "Sign in, earn 1 point");
assert.equal(signInLabel(0), "Sign in");
assert.equal(rm(-0.01), "-RM0.01");
console.log("table bill: ok");
