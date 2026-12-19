import serverConfig from "../server.config.js";
import { addDays, toUtcDate } from "./dates.js";

const { pricing } = serverConfig.app;

// Svátky pro ceník: pevné dny ze server.config.js `pricing.holidays` ("MM-DD"). Velikonoce se každý
// rok posouvají a mají vlastní přirážku (`pricing.easter`), proto je zvlášť `isEasterDay`.

/** Velikonoční neděle (gregoriánský kalendář, anonymní algoritmus Meeus/Jones/Butcher). */
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Je ISO datum svátek? */
export function isHoliday(iso) {
  return pricing.holidays.includes(iso.slice(5));
}

/** Připadá na den velikonoční noc (Velký pátek až Velikonoční pondělí, `pricing.easter.nightsOnto`)? */
export function isEasterDay(iso) {
  const sunday = easterSunday(Number(iso.slice(0, 4)));
  return pricing.easter.nightsOnto.some((offset) => iso === addDays(sunday, offset));
}

/** Sobota nebo neděle. Přes UTC, ať den v týdnu nezávisí na časové zóně serveru. */
export function isWeekend(iso) {
  const day = toUtcDate(iso).getUTCDay();
  return day === 0 || day === 6;
}
