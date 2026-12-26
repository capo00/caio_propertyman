import { test } from "node:test";
import assert from "node:assert/strict";
import api from "./api.js";
import { breakdownPrice, calculatePrice } from "../services/price.js";

const breakdown = (dateFrom, dateTo) => api["price/breakdown"].fn({ dtoIn: { dateFrom, dateTo } });

test("price/rules and price/breakdown are for the admin profiles only", () => {
  assert.deepEqual(api["price/rules"].auth, ["authorities", "operatives"]);
  assert.deepEqual(api["price/breakdown"].auth, ["authorities", "operatives"]);
});

test("breakdown: the nights add up to the same price as price/calculate", () => {
  // May Day weekend 2027: (3800 + 3800) × 1,2 + 3700 + 1500 = 14 320 → 14 500
  const data = breakdownPrice("2027-04-30", "2027-05-03");
  assert.deepEqual(data.nightList.map((n) => n.price), [4560, 4560, 3700]);
  assert.deepEqual(data.nightList.map((n) => n.reasonList), [["holiday", "weekend"], ["weekend"], []]);
  assert.deepEqual([data.subtotal, data.rounding, data.totalPrice], [14320, 180, 14500]);

  for (const [from, to] of [["2027-12-23", "2027-12-27"], ["2027-12-30", "2028-01-02"], ["2027-03-25", "2027-03-29"], ["2027-07-03", "2027-07-10"]]) {
    assert.equal(breakdownPrice(from, to).totalPrice, calculatePrice(from, to).totalPrice, `${from} – ${to}`);
  }
});

test("breakdown: says which weekend or holiday is not surcharged", () => {
  const { nightList } = breakdownPrice("2027-07-03", "2027-07-10");
  assert.deepEqual(nightList.find((n) => n.date === "2027-07-05").reasonList, ["holidaySummer"]);
  assert.deepEqual(nightList.find((n) => n.date === "2027-07-04").reasonList, ["weekendLongStay"]);
});

test("price/breakdown: dates the web refuses get a price and warnings", async () => {
  const data = await breakdown("2020-07-06", "2020-07-07");
  assert.deepEqual(data.warningList, [
    { reason: "arrivalInPast" },
    { reason: "stayTooShort", minNights: 2 },
    { reason: "summerWeekOnly", nights: 7, from: "07-01", to: "08-31" },
  ]);
  assert.ok(data.totalPrice > 0);
});

test("price/breakdown: invalid dates and too long a stay are refused", async () => {
  await assert.rejects(breakdown("2027-05-03", "2027-05-03"));
  await assert.rejects(breakdown("nonsense", "2027-05-03"));
  await assert.rejects(breakdown("2027-01-01", "2028-01-01"), { code: "caio-propertyman/reservation/stayTooLong" });
});

test("price/rules: lists only holidays that can get the holiday rate", async () => {
  const { holidays } = await api["price/rules"].fn({});
  for (const day of ["01-01", "07-05", "07-06"]) assert.ok(!holidays.includes(day), day);
  assert.ok(holidays.includes("12-24") && holidays.includes("05-01"));
});
