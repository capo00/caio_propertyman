import { UiElements } from "caio-ui";

const Call = UiElements.Call;

// Volání serveru z adminu. Stejný důvod jako u client/src/calls.js: názvy use casů na jednom
// místě, ne rozsypané po komponentách.

/**
 * Mapa volání pro `UiElements.CrudContext`.
 *
 * Předává se VŽDYCKY, i když endpointy sedí na konvenci `entity/list|create|update|delete`.
 * Důvod: výchozí mapa v `CrudContext` obsahuje i `createMany` a `deleteMany` a `Crud` podle
 * jejich přítomnosti kreslí tlačítko „Vytvořit více“ a hromadné mazání. Tyhle use casy server
 * nemá, takže by nabízel akci, která skončí na 404. `CrudContext.entityCalls` hromadné
 * operace vynechává.
 */
export function entityCalls(entity, overrides = {}) {
  return { ...UiElements.CrudContext.entityCalls(entity), ...overrides };
}

/**
 * Rezervace. `createItem` míří na `reservation/createManual`, ne na `reservation/create`:
 * veřejný endpoint je záměrně hloupý (honeypot, captcha, rate limit, vždy `requested` a `source: web`)
 * a admin do něj nepatří (design-v2.md § 6). Přesně na tohle má `CrudContext` prop `calls`.
 */
export const reservationCalls = entityCalls("reservation", {
  createItem: (dtoIn) => Call.cmdPost("reservation/createManual", dtoIn),
});

export const reviewCalls = entityCalls("review");

/**
 * `sys: { rev }` načtené položky pro update use case mimo `UiElements.Crud` (ten ho posílá sám):
 * server zapíše, jen když záznam od načtení nikdo neuložil, jinak 409 `…/revMismatch`
 * (caio-server `Validator.readSys`). Bez známé revize nic -- update je pak bez kontroly.
 */
export function revDtoIn(item) {
  const rev = item?.sys?.rev;
  return rev == null ? null : { sys: { rev } };
}

/**
 * Uložení odmítnuté kvůli cizí změně mezi načtením a uložením (409 `…/revMismatch`).
 *
 * TODO: nahradit `UiElements.isRevMismatch` z caio-ui, až vyjde verze, která ho exportuje
 * (publikovaná 0.4.15 ho nemá).
 */
export function isRevMismatch(error) {
  const code = error?.code ?? error?.cause?.code;
  return typeof code === "string" && code.endsWith("/revMismatch");
}

/**
 * Záznam se mezi načtením a uložením změnil: `revMismatch` (revize z klienta) i `concurrentChange`
 * rezervace (zámek na serveru mezi čtením a zápisem). Pro formulář totéž -- data jsou stará.
 */
export function isChangedMeanwhile(error) {
  const code = error?.code ?? error?.cause?.code;
  return isRevMismatch(error) || (typeof code === "string" && code.endsWith("/concurrentChange"));
}

export const icalFeedCalls = entityCalls("icalFeed");

/** Detail rezervace včetně historie (`eventList`) a jazyků, ve kterých jde poslat e-mail. */
export function getReservation(id) {
  return Call.cmdGet("reservation/get", { id });
}

/**
 * Změna stavu (docs/proposal-reservation-flow.md § 3). Server ověří, že je akce z aktuálního
 * stavu povolená, a podle `sendEmail` pošle hostovi e-mail.
 */
export function transitionReservation(dtoIn) {
  return Call.cmdPost("reservation/transition", dtoIn);
}

/** E-mail, který by akce poslala -- bez zápisu. `{ email: null }` = akce e-mail nemá. */
export function previewReservationEmail(dtoIn) {
  return Call.cmdGet("reservation/emailPreview", dtoIn);
}

/**
 * E-mail, který majitelka posílá ručně (připomínka zálohy, doplatku, informace k příjezdu;
 * docs/proposal-admin-emails.md). Stav nemění. Vrací rezervaci jako `reservation/get`.
 */
export function sendReservationEmail(dtoIn) {
  return Call.cmdPost("reservation/sendEmail", dtoIn);
}

/** Náhled `sendReservationEmail` -- bez odeslání a zápisu. `{ email, phase }`. */
export function previewReservationSendEmail(dtoIn) {
  return Call.cmdGet("reservation/sendEmailPreview", dtoIn);
}

/**
 * Náhledy e-mailu k formulářům (nová rezervace, úprava) -- stejný dtoIn jako uložení, nic se
 * nezapíše. `{ email: null }` = uložení by e-mail neposlalo.
 */
export function previewCreateEmail(dtoIn) {
  return Call.cmdPost("reservation/createEmailPreview", dtoIn);
}

export function previewUpdateEmail(dtoIn) {
  return Call.cmdPost("reservation/updateEmailPreview", dtoIn);
}

/**
 * Cena pobytu podle termínu (`price/calculate`, stejný výpočet jako u ručního záznamu bez ceny) --
 * nápověda v poli Cena nové rezervace. Bez počtu osob: na něm cena nezávisí a endpoint by ho
 * kontroloval podle pravidel webu.
 */
export function calculatePrice(dateFrom, dateTo) {
  return Call.cmdGet("price/calculate", { dateFrom, dateTo });
}

/** Pravidla výpočtu ceny s čísly -- jen admin (obrazovka Ceník). */
export function getPriceRules() {
  return Call.cmdGet("price/rules");
}

/** Cena termínu po nocích, i pro termíny, které web nepřijme (`warningList`) -- jen admin. */
export function getPriceBreakdown(dateFrom, dateTo) {
  return Call.cmdGet("price/breakdown", { dateFrom, dateTo });
}

/** Nastavení pro obrazovku `operatives`; server jim vrací jen `app.private`. */
export function getSettings() {
  return Call.cmdGet("sys/settings/adminGet");
}

export function updateSettings(dtoIn) {
  return Call.cmdPost("sys/settings/update", dtoIn);
}

/** Ruční spuštění importu. Bez `code` projede všechny aktivní feedy. */
export function syncIcalFeed(code) {
  return Call.cmdPost("icalFeed/sync", code ? { code } : undefined);
}

/**
 * Faktury na žádost (docs/proposal-invoice-pdf.md). PDF chodí v JSONu jako `pdfBase64`,
 * stažení si z něj udělá klient (`components/invoice/download.js`).
 */
export function getInvoiceDraft(reservationId) {
  return Call.cmdGet("invoice/draft", { reservationId });
}

export function listInvoices(reservationId) {
  return Call.cmdGet("invoice/list", { reservationId });
}

export function createInvoice(dtoIn) {
  return Call.cmdPost("invoice/create", dtoIn);
}

export function downloadInvoice(id) {
  return Call.cmdGet("invoice/download", { id });
}

export function cancelInvoice(id) {
  return Call.cmdPost("invoice/cancel", { id });
}
