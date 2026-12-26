import { Error as AppError, AppConfig } from "caio-server";
import serverConfig from "../server.config.js";
import { addDays, nightsBetween } from "./dates.js";
import { isEasterDay, isHoliday, isWeekend } from "./holidays.js";
import { isSummerDay, isSummerStay } from "./season.js";

const { pricing } = serverConfig.app;

// The price is ALWAYS calculated on the server -- a value from the client is ignored. The same
// function is used by price/calculate and reservation/create, so they cannot diverge (design-v1.md § 6).
//
// Rules and numbers are in server.config.js `pricing` (the formula is there too). The guest only gets the
// final price for the stay; the breakdown into nights and cleaning is deliberately not returned to the
// guest -- only the owner gets it (`price/breakdown`, `price/rules`, both behind sign-in).

const CODE = "caio-propertyman/price";

/**
 * Unapproved pricing must not reach the guest in production. In development it is calculated
 * anyway, so the frontend can be built -- see `pricing.approved` in server.config.js.
 *
 * Called as the very first step of every use case that touches prices -- before queries to
 * the DB. Otherwise the response would differ depending on whether Mongo happens to be available.
 */
export function assertPricingApproved() {
  if (!pricing.approved && process.env.NODE_ENV === "production") {
    throw new AppError.Failed("Pricing is not approved yet, the price cannot be calculated.", {
      status: 503,
      code: `${CODE}/notApproved`,
    });
  }
}

/** Base of the i-th night of the stay (from 0): first nights at `firstNights.price`, the rest at `nextNight`. */
function basePrice(index) {
  const { firstNights, nextNight } = pricing;
  return index < firstNights.count ? firstNights.price : nextNight;
}

/**
 * Final price from the percentage multiplier of each night. Everything in integers: the sum is
 * in hellers at 100 % (CZK × percent), divided only when rounding.
 */
function totalFromPercents(percents) {
  const { cleaning, roundTo } = pricing;
  const subtotal = percents.reduce((sum, percent, index) => sum + basePrice(index) * percent, 0);
  return Math.ceil((subtotal + cleaning * 100) / (roundTo * 100)) * roundTo;
}

/** Days ONTO which the stay's nights fall: the night from D-1 to D belongs to day D (departure is in the morning). */
export function nightDays(dateFrom, nights) {
  return Array.from({ length: nights }, (_, i) => addDays(dateFrom, i + 1));
}

/** Does the stay contain nights onto all days from the "MM-DD" list? The stay may span New Year. */
function containsNightsOnto(days, monthDays) {
  const onto = days.map((day) => day.slice(5));
  return monthDays.every((monthDay) => onto.includes(monthDay));
}

/** Kind of stay: Christmas takes precedence even over New Year's Eve (one set of guests, no cleaning in between). */
export function stayKind(days) {
  const { christmas, silvester } = pricing;
  if (containsNightsOnto(days, christmas.nightsOnto)) return "christmas";
  if (containsNightsOnto(days, silvester.nightsOnto)) return "silvester";
  return "standard";
}

/**
 * @param {string} dateFrom  ISO arrival date
 * @param {string} dateTo    ISO departure date (exclusive)
 * @returns {{ nights, kind, totalPrice, provisional }}
 *   `kind` is "standard" | "christmas" | "silvester" -- for the admin and tests, not shown to the guest.
 */
export function calculatePrice(dateFrom, dateTo) {
  assertPricingApproved();

  const { nights, kind, nightList, totalPrice } = computeStay(dateFrom, dateTo);

  return {
    nights,
    kind,
    totalPrice,
    // While pricing is not approved, let it show in the response too -- the frontend can then
    // mark the price as indicative.
    provisional: !pricing.approved,
  };
}

/**
 * The same calculation as `calculatePrice`, night by night -- ONLY for the admin (`price/breakdown`);
 * the guest never sees the breakdown.
 */
export function breakdownPrice(dateFrom, dateTo) {
  assertPricingApproved();

  const { nights, kind, nightList, totalPrice } = computeStay(dateFrom, dateTo);
  const { cleaning } = pricing;
  // Summed in hellers: a price like 3 701 × 1,15 must not leave floating point dust in the sum.
  const subtotal = nightList.reduce((sum, night) => sum + Math.round(night.price * 100), cleaning * 100) / 100;
  return { nights, kind, nightList, cleaning, subtotal, rounding: Math.round((totalPrice - subtotal) * 100) / 100, totalPrice };
}

/** Numbers and dates of the pricing rules for the admin's Price list screen (`price/rules`). */
export function priceRules() {
  assertPricingApproved();

  const { firstNights, nextNight, cleaning, roundTo, surchargePercent, weekendSurchargeMaxNights } = pricing;
  const { christmas, silvester, easter, holidays } = pricing;
  const { summerWeekOnly, maxNights } = serverConfig.app.stay;
  return {
    firstNights,
    nextNight,
    cleaning,
    roundTo,
    surchargePercent,
    weekendSurchargeMaxNights,
    christmas,
    silvester,
    easter,
    // Only days that can actually get the holiday rate: none in the summer season, and a night onto a
    // New Year's Eve day is always priced as New Year's Eve (or Christmas).
    holidays: holidays.filter((day) => !isSummerDay(`2000-${day}`) && !silvester.nightsOnto.includes(day)),
    summerWeekOnly,
    minNights: AppConfig.app.property.minNights,
    maxNights,
  };
}

/** The calculation itself: what each night costs and why, and the rounded total. */
function computeStay(dateFrom, dateTo) {
  const { surchargePercent, weekendSurchargeMaxNights } = pricing;
  const nights = nightsBetween(dateFrom, dateTo);
  const days = nightDays(dateFrom, nights);
  const kind = stayKind(days);

  // Date restrictions (Christmas, New Year's Eve and Easter at least 3 nights, summer only by the week) are guarded by
  // stay-rules.js for the public reservation. Here the price of anything is calculated -- even of
  // dates the owner enters by hand.

  // A longer stay has the weekend at the regular price. A holiday has a surcharge -- except in the
  // summer season, where all weeks should cost the same (5 and 6 July would otherwise make the July
  // weeks more expensive).
  const weekendSurcharged = nights <= weekendSurchargeMaxNights;
  const holidaySurcharged = !isSummerStay(days);
  // `reasonList` explains the night to the owner: what raised its price, and also which weekend or
  // holiday did NOT (`weekendLongStay`, `holidaySummer`).
  const standardNight = (day) => {
    if (isEasterDay(day)) return { percent: surchargePercent.easter, reasonList: ["easter"] };
    const reasonList = [];
    let surcharged = false;
    if (isHoliday(day)) {
      reasonList.push(holidaySurcharged ? "holiday" : "holidaySummer");
      surcharged ||= holidaySurcharged;
    }
    if (isWeekend(day)) {
      reasonList.push(weekendSurcharged ? "weekend" : "weekendLongStay");
      surcharged ||= weekendSurcharged;
    }
    return { percent: surcharged ? surchargePercent.holiday : 100, reasonList };
  };

  const nightList = days.map((date, index) => {
    const { percent, reasonList } =
      kind === "standard" ? standardNight(date) : { percent: surchargePercent[kind], reasonList: [kind] };
    const base = basePrice(index);
    return { date, basePrice: base, percent, reasonList, price: (base * percent) / 100 };
  });

  return { nights, kind, nightList, totalPrice: totalFromPercents(nightList.map((night) => night.percent)) };
}

/**
 * Prices for the Pricing page: weekend and week, nothing more (owner, 2026-10-12). Calculated with
 * the same function as the reservation, so the web and the confirmation cannot diverge. A holiday
 * in the dates raises the price -- the form shows the exact amount for specific days.
 */
export function listPrices() {
  assertPricingApproved();

  const { surchargePercent } = pricing;
  const row = (nights, percent) => ({ nights, totalPrice: totalFromPercents(Array(nights).fill(percent)) });

  return {
    // Fri–Sun: both nights are weekend nights
    weekend: row(AppConfig.app.property.minNights, surchargePercent.holiday),
    // 7 nights have the weekend at the regular price (weekendSurchargeMaxNights)
    week: row(7, 100),
    provisional: !pricing.approved,
  };
}
