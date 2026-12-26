import { Dao, ObjectId } from "caio-server";
import { RELEASED_STATE_LIST } from "./states.js";

// Jedna kolekce pro VŠECHNU obsazenost -- rezervace z webu i obsazenost naimportovanou
// z portálů. Liší se hodnotami polí, ne kolekcí (design-v1.md § 4). Díky tomu je kalendář
// obsazenosti i kolizní kontrola jeden dotaz nad jednou kolekcí, takže obsazenost z Bookingu
// blokuje web a naopak.
//
// Rozhodující pole je `icalFeedCode`:
//   null            -> vzniklo u nás; patří do exportovaného feedu, import na to nesmí sáhnout
//   "booking" | ...  -> vlastní import; do exportu to nesmí (jinak by si portály rezervace
//                       navzájem množily)
//
// Datumy jsou ISO řetězce ("2026-09-04"), ne Date. Lexikografické porovnání ISO dat je
// totožné s chronologickým, takže $lt/$gt nad stringy funguje správně a odpadá časová zóna.
// `dateTo` je EXKLUZIVNÍ (den odjezdu) -- den odjezdu jedné rezervace je zároveň možný den
// příjezdu následující.
/** `$inc` revize pro raw `updateOne` -- stejná pravidla jako `bumpRev` v caio-server `Dao.update`. */
function revInc(bumpRev) {
  return bumpRev ? { $inc: { "sys.rev": 1 } } : {};
}

class ReservationDao extends Dao {
  constructor() {
    super("reservation");
  }

  // Vrací se (ne awaituje), aby případné odmítnutí chytil safety net v konstruktoru Dao.
  // Pozor: createIndexes() se volá fire-and-forget, takže se NIKDY nesmí spoléhat na to,
  // že index existuje, když přijde první request -- kolizní kontrola je proto i v kódu.
  createIndexes() {
    return Promise.all([
      super.createIndex({ dateFrom: 1, dateTo: 1 }),
      super.createIndex({ state: 1 }),
      // Unikátní jen tam, kde icalFeedCode NENÍ null. Bez partialFilterExpression by
      // unikátnost sahala i na vlastní rezervace, které mají icalFeedCode: null všechny,
      // a druhá rezervace z webu by neprošla.
      super.createIndex(
        { icalFeedCode: 1, icalUid: 1 },
        { unique: true, partialFilterExpression: { icalFeedCode: { $type: "string" } } },
      ),
      // VS je klíč, podle kterého vlastník páruje platby z výpisu -- dva stejné by znamenaly
      // platbu, kterou nejde přiřadit. Jen tam, kde je vyplněný (žádost ho ještě nemá).
      super.createIndex(
        { "payment.variableSymbol": 1 },
        { unique: true, partialFilterExpression: { "payment.variableSymbol": { $type: "string" } } },
      ),
    ]);
  }

  /**
   * Záznamy, které kolidují se zadaným intervalem.
   * Překryv = existující.dateFrom < nový.dateTo && existující.dateTo > nový.dateFrom
   * (ostré nerovnosti, protože dateTo je exkluzivní -- navazující pobyty nekolidují).
   *
   * Blokuje všechno kromě stavů, které termín uvolňují ($nin, ne $in na blokující): neznámý
   * stav radši zablokuje, než aby pustil dvojí rezervaci.
   */
  findOverlapping(dateFrom, dateTo) {
    return this.find({
      state: { $nin: RELEASED_STATE_LIST },
      dateFrom: { $lt: dateTo },
      dateTo: { $gt: dateFrom },
    });
  }

  /** Co se exportuje do našeho iCal feedu -- jen to, co vzniklo u nás a blokuje termín. */
  findForExport() {
    return this.find({ icalFeedCode: null, state: { $nin: RELEASED_STATE_LIST } });
  }

  /** Už použité VS s daným prefixem (YYMMDD příjezdu) -- pro výběr dalšího pořadí. */
  async findVariableSymbolsWithPrefix(prefix) {
    const list = await this.find({ "payment.variableSymbol": { $regex: `^${prefix}` } }, {}, {}, { "payment.variableSymbol": 1 });
    return list.map((item) => item.payment?.variableSymbol).filter(Boolean);
  }

  /**
   * Optimistický zámek: zapíše, jen když se záznam od přečtení (`current`) nezměnil -- stejný
   * stav i stejné `sys.mts`. Dvojklik, dva správci naráz nebo úprava souběžně s přechodem tak
   * nepřepíšou jeden druhého (dvakrát e-mail, dvakrát VS, ztracená cena) -- druhý dostane false.
   *
   * Hlídá okno mezi čtením a zápisem NA SERVERU. Revizi, kterou načetl klient (`sys.rev` z dtoIn),
   * kontroluje crud proti `current` předem (`assertRev`) -- shoda s `current` plus tahle podmínka
   * dohromady znamenají, že se záznam od načtení v klientovi nezměnil.
   *
   * `Dao.update` umí podmínku jen na `sys.rev`, ne na stav, proto tahle metoda jde na kolekci
   * napřímo. Revizi zvedá stejně jako `Dao.update` (`$inc sys.rev`); `{ bumpRev: false }` ji nechá
   * (zápis, který dělá server sám, ne úprava záznamu uživatelem -- otevřený formulář pak nedostane
   * falešné 409). Zápis události do historie (`pushEvent`) nemění `sys.mts` ani `sys.rev`, takže
   * zámek neruší.
   */
  async updateIfCurrent(id, current, set, { bumpRev = true } = {}) {
    // I revize: dva zápisy v téže milisekundě mají stejné `sys.mts`, revize se liší vždy (kromě
    // `bumpRev: false`, který mění jen pole, na která formulář nesahá). Bez revize = revize 0.
    const rev = current.sys?.rev ?? 0;
    const result = await this.coll.updateOne(
      { _id: new ObjectId(id), state: current.state, "sys.mts": current.sys?.mts, "sys.rev": rev === 0 ? { $in: [0, null] } : rev },
      { $set: { ...set, "sys.mts": new Date().toISOString() }, ...revInc(bumpRev) },
    );
    return result.matchedCount === 1;
  }

  /**
   * Zapíše pole bez zámku -- pro údaje po odeslání e-mailu (čas připomínky, jazyk, kód ke
   * schránce): e-mail už odešel, takže ho souběžná změna nesmí zahodit. `sys.mts` se posune vždy;
   * `sys.rev` jen s `{ bumpRev: true }` -- volající musí říct, jestli jde o úpravu záznamu uživatelem
   * (pak otevřený formulář dostane 409 `revMismatch`), nebo o evidenci serveru (čas odeslání), která
   * formulář shazovat nesmí.
   */
  async updateFields(id, set, { bumpRev }) {
    if (typeof bumpRev !== "boolean") throw new Error("updateFields: say { bumpRev: true | false } -- is it the user's edit of the record?");
    await this.coll.updateOne({ _id: new ObjectId(id) }, { $set: { ...set, "sys.mts": new Date().toISOString() }, ...revInc(bumpRev) });
  }

  /**
   * Přidá událost do historie atomicky ($push), bez čtení a přepisu celého pole -- souběžná
   * úprava jiného pole ji tak nepřepíše.
   */
  async pushEvent(id, event) {
    await this.coll.updateOne({ _id: new ObjectId(id) }, { $push: { eventList: event } });
  }

  /** Doplní e-maily k už zapsané události (podle jejího času `at`). */
  async setEventEmails(id, at, emailList) {
    await this.coll.updateOne({ _id: new ObjectId(id), "eventList.at": at }, { $set: { "eventList.$.emailList": emailList } });
  }

  /**
   * Všechny záznamy jednoho importního feedu. Import MUSÍ filtrovat na icalFeedCode,
   * jinak by mazací krok sáhl na vlastní rezervace nebo na záznamy druhého portálu.
   */
  findByFeed(icalFeedCode) {
    return this.find({ icalFeedCode });
  }

  /** Kolik rezervací z webu přišlo z jedné IP od zadaného času -- rate limit (§ 4.4). */
  countByIpSince(ip, sinceIso) {
    return this.find({ source: "web", clientIp: ip, "sys.cts": { $gte: sinceIso } });
  }

  /**
   * Stránkovaný a filtrovaný výpis pro admin tabulku (v2).
   *
   * `findPage` (ne `find`) proto, že vrací i `pageInfo.total` -- bez něj `useDataList`
   * v `UiElements.Crud` neví, že existuje další stránka. Řadí se od nejbližšího termínu
   * dozadu, protože co vlastníka zajímá, je vždycky nahoře.
   */
  findPageBy(filter, pageInfo, sort = { dateFrom: -1 }) {
    // Historie a e-maily jsou jen v detailu -- ve výpisu by s každým řádkem jely desítky kB.
    return this.findPage(filter, pageInfo, { ...sort, _id: 1 }, { eventList: 0, clientIp: 0 });
  }
}

export default new ReservationDao();
