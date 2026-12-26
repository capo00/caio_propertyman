// Server-only configuration, layer 2 (caio-devkit README, "Konfigurace appky"). The top-level keys
// are the stack's -- caio-server validates them in `App.init` (an unknown key stops the start); the
// app passes the file to `App.init({ config })` in index.js and to `runScript({ config })`.
// The app's own server values are only under `app`: the reservation rules, pricing and cancellation
// read by several server files (until 2026-11 server/config.js). Facts about the cottage the web
// knows too (address, capacity, minimum stay, contact) are in caio.config.js `app`; what the owner
// changes (account, arrival, invoice supplier) is in the Settings (server/app-settings/).
//
// Plain data without imports: the client build reads it too (client/vite.config.js, price in JSON-LD).
export default {
  // Error codes `caio-propertyman/<module>/<error>` -- `Error.code("invoice", "supplierNotConfigured")`.
  errorPrefix: "caio-propertyman",
  // Lifetime of a sign-in (until 2026-11 JWT_LIFETIME in .env; the value here wins).
  auth: { jwtLifetime: "8h" },

  app: {
    // The app has a single property so far; the server, not the form, puts `propertyId` into every
    // record (reservation, review, feed) -- design.md § 6.
    propertyId: "roubenka",

    // Length of a stay from the web. The minimum is in caio.config.js (`property.minNights`), the
    // form knows it too.
    stay: {
      // Cap on the length of a stay. Not in the brief, but without it a single request could block
      // the cottage for ten years.
      maxNights: 60,
      // July and August by the week only (owner, 2026-10-12): a stay that has at least one night ONTO
      // a day in this range ("MM-DD", a night belongs to the day of the morning departure) must have
      // exactly `nights` nights. Enforced by services/stay-rules.js; no holiday surcharge in it
      // (services/price.js).
      summerWeekOnly: { from: "07-01", to: "08-31", nights: 7 },
    },

    // Payments and cancellation of a reservation from the web (docs/proposal-reservation-flow.md,
    // decision 2026-10-08). All "days" are counted from today's date in `timeZone`, not in UTC --
    // around midnight the due date would otherwise come out a day off.
    reservation: {
      timeZone: "Europe/Prague",
      depositPercent: 50,
      // Default deposit due date = day of acceptance + 3 days (until 23:59).
      depositDueDays: 3,
      // Acceptance 14 or fewer days before arrival: the full amount at once, no balance payment.
      fullPaymentDaysBeforeArrival: 14,
      // Default balance due date = arrival − 14 days.
      balanceDueDaysBeforeArrival: 14,
      // Cancellation terms (owner 2026-10-10): fee in % of the stay price by days until arrival,
      // `maxDays` inclusive. Above the last band (61+ days) free. See reservation/cancellation.js.
      cancellationPolicy: [
        { maxDays: 14, percent: 100 },
        { maxDays: 30, percent: 50 },
        { maxDays: 60, percent: 25 },
      ],
      // The guest's note and the admin's description.
      maxNoteLength: 2000,
      // Anti-spam for the public reservation/create (design-v1.md § 6): requests per IP and day.
      maxPerIpPerDay: 5,
    },

    pricing: {
      // Price list approved by the owner 2026-10-12. The guest always sees only ONE resulting price
      // for the stay -- the breakdown into nights, surcharges and cleaning is never shown to guests
      // (the owner sees it in the admin: `price/breakdown`, `price/rules`).
      approved: true,

      // Calculation (services/price.js):
      //
      //   night i (1..N):  the first two nights `firstNights`, each further one `nextNight`
      //   a night "onto" day D (D = the day of the morning departure) is an Easter night if D is Good Friday,
      //   Holy Saturday, Easter Sunday or Easter Monday (`easter`), a holiday night if D is a holiday,
      //   and a weekend night if D is Saturday or Sunday -- weekend though ONLY for a stay of up to
      //   `weekendSurchargeMaxNights` nights; a longer stay has the weekend at the regular price, a holiday not.
      //   Exception: a stay in the summer season (`stay.summerWeekOnly`) has no holiday surcharge -- all
      //   summer weeks cost the same.
      //
      //   New Year's Eve term:  sum of nights × silvester
      //   Christmas term:       sum of nights × christmas  (even if it is also a New Year's Eve term)
      //   otherwise:            each Easter night × easter (whatever the length of the stay),
      //                         each further weekend/holiday night × holiday, the others × 1
      //
      //   price = (subtotal + cleaning) rounded UP to roundTo
      //
      // Multipliers are in PERCENT, not 1.2 / 1.8 / 2: computation uses whole numbers only.
      // In floating point 7600 × 1.2 could come out as 9120.000000001 and rounding up would
      // turn it into 500 Kč more.
      firstNights: { count: 2, price: 3800 },
      nextNight: 3700,
      cleaning: 1500,
      roundTo: 500,
      surchargePercent: { holiday: 120, easter: 150, christmas: 180, silvester: 200 },
      weekendSurchargeMaxNights: 5,

      // Christmas term: contains nights ONTO all of these days (i.e. the nights 23→24 and 24→25 Dec).
      // A stay shorter than `minNights` is not sold over Christmas.
      christmas: { nightsOnto: ["12-24", "12-25"], minNights: 3 },
      // New Year's Eve term: contains the night onto 1 Jan (31 Dec→1 Jan). Not sold for fewer than
      // `minNights` nights (owner 2026-12-20).
      silvester: { nightsOnto: ["01-01"], minNights: 3 },
      // Easter (owner 2026-12-20): the nights ONTO Good Friday, Holy Saturday, Easter Sunday and Easter
      // Monday (Thu→Fri to Sun→Mon) -- days as offsets from Easter Sunday, computed every year by
      // services/holidays.js. Only these nights are at `surchargePercent.easter`, the rest of the stay
      // by the ordinary rules. A stay with at least one of them has at least `minNights` nights.
      easter: { nightsOnto: [-2, -1, 0, 1], minNights: 3 },

      // Holidays as "MM-DD", valid every year. Further days can simply be added here. Good Friday and
      // Easter Monday are not here: they move, and their nights are Easter nights (`easter`).
      holidays: ["01-01", "05-01", "05-08", "07-05", "07-06", "09-28", "10-28", "11-17", "12-24", "12-25", "12-26"],
    },
  },
};
