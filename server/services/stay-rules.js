import { Error as AppError, Validator } from "caio-server";
import serverConfig from "../server.config.js";
import { nightsBetween } from "./dates.js";
import { isEasterDay } from "./holidays.js";
import { nightDays, stayKind } from "./price.js";
import { isSummerStay } from "./season.js";

// Date restrictions for the PUBLIC booking (price/calculate and reservation/create). The owner
// bypasses them in the admin -- a manual entry is an exception agreed with the guest. Not so a
// reservation on behalf of a guest (`reason: "onBehalf"`), which is held to the rules of the web.
//
// A night belongs to the day it falls ON (guests leave in the morning), same as for the price.

const CODE = "caio-propertyman/stay";

// The error code is also the field code: the booking form reacts to the code (price preview)
// and translates the field message by it (lsi `errors`).
function stayError(reason, message) {
  const code = `${CODE}/${reason}`;
  return new AppError.Failed(message, {
    status: 400,
    code,
    paramMap: Validator.paramMap({ dateTo: true }, { code, message }),
  });
}

/** Every date rule the stay breaks: `{ reason, minNights | nights, message }`, in the order of checking. */
export function stayViolationList(dateFrom, dateTo) {
  const nights = nightsBetween(dateFrom, dateTo);
  const days = nightDays(dateFrom, nights);
  const list = [];

  const { christmas, silvester, easter } = serverConfig.app.pricing;
  if (stayKind(days) === "christmas" && nights < christmas.minNights) {
    list.push({ reason: "christmasMinNights", minNights: christmas.minNights, message: `Over Christmas the minimum stay is ${christmas.minNights} nights.` });
  }

  // By the night, not by `stayKind`: a stay over Christmas and New Year's Eve is priced as Christmas,
  // but it must keep the New Year's Eve minimum too.
  if (days.some((day) => silvester.nightsOnto.includes(day.slice(5))) && nights < silvester.minNights) {
    list.push({ reason: "silvesterMinNights", minNights: silvester.minNights, message: `Over New Year's Eve the minimum stay is ${silvester.minNights} nights.` });
  }

  // One Easter night is enough -- also a stay that only begins on Sunday or ends on Good Friday morning.
  if (days.some(isEasterDay) && nights < easter.minNights) {
    list.push({ reason: "easterMinNights", minNights: easter.minNights, message: `Over Easter the minimum stay is ${easter.minNights} nights.` });
  }

  // One night in the season is enough -- a stay across 1 July or across the end of August must be a week too.
  const summer = serverConfig.app.stay.summerWeekOnly;
  if (isSummerStay(days) && nights !== summer.nights) {
    list.push({ reason: "summerWeekOnly", nights: summer.nights, from: summer.from, to: summer.to, message: `In July and August the cottage is only let for ${summer.nights} nights.` });
  }
  return list;
}

/** Throws when the stay breaks one of the rules. */
export function assertStayRules(dateFrom, dateTo) {
  const [violation] = stayViolationList(dateFrom, dateTo);
  if (violation) throw stayError(violation.reason, violation.message);
}
