// Optimistický zámek přes `sys.rev`: update use casy čtou revizi, kterou načetl klient
// (`Validator.readSys`), a zapíšou jen při shodě, jinak 409 `<modul>/revMismatch` s aktuální
// revizí v `dtoOut.rev`. Bez `sys.rev` se zapíše bez kontroly.
//
// Bez databáze: rezervace přes in-memory dao (jako modal-money.test.js), recenze a feedy přes
// falešnou kolekci pod skutečným `Dao.update` z caio-serveru. E-maily neodejdou (port, kde nikdo
// neposlouchá).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

let api;
let crud;
let dao;
let reviewApi;
let reviewDao;
let icalFeedApi;
let icalFeedDao;
let STATE;
let Mailer;
const ID = "6710c0ffee0000000000000d";
const ADMIN = { identity: "1-2-3", name: "Ondřej" };
const STUBBED = ["get", "pushEvent", "updateFields", "updateIfCurrent", "findOverlapping", "findVariableSymbolsWithPrefix"];
const originals = {};
let stored;
let writeCount;

before(async () => {
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: "2599", SMTP_USER: "u", SMTP_PASSWORD: "p", MAIL_FROM: "noreply@roubenyraj.test" });
  api = (await import("./reservation/api.js")).default;
  crud = (await import("./reservation/crud.js")).default;
  dao = (await import("./reservation/dao.js")).default;
  reviewApi = (await import("./review/api.js")).default;
  reviewDao = (await import("./review/dao.js")).default;
  icalFeedApi = (await import("./ical-feed/api.js")).default;
  icalFeedDao = (await import("./ical-feed/dao.js")).default;
  ({ STATE } = await import("./reservation/states.js"));
  ({ Mailer } = await import("caio-server"));
  for (const name of STUBBED) originals[name] = dao[name];
});

after(() => {
  for (const name of STUBBED) dao[name] = originals[name];
  for (const target of [dao, reviewDao, icalFeedDao]) {
    delete target.coll;
    delete target.get;
  }
});

function relative(days) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date(Date.now() + days * 86_400_000));
}

function applyTo(doc, set) {
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split(".");
    let target = doc;
    for (const key of keys.slice(0, -1)) {
      if (target[key] == null) target[key] = {};
      target = target[key];
    }
    target[keys.at(-1)] = value;
  }
}

/** Rezervace v paměti; zápis zvedne revizi jako skutečné dao, s `{ bumpRev: false }` ne. */
function stub(doc) {
  writeCount = 0;
  stored = structuredClone({ id: ID, sys: { mts: "t", rev: 3 }, lang: "cs", source: "manual", eventList: [], reminder: {}, keyCode: null, icalFeedCode: null, guestCount: 2, ...doc });
  const write = (set, { bumpRev = true } = {}) => {
    writeCount++;
    applyTo(stored, set);
    if (bumpRev) stored.sys.rev = (stored.sys.rev ?? 0) + 1;
  };
  dao.get = async () => structuredClone(stored);
  dao.pushEvent = async (id, event) => {
    stored.eventList.push(event);
  };
  dao.updateFields = async (id, set, options) => {
    assert.equal(typeof options?.bumpRev, "boolean", "updateFields needs an explicit bumpRev");
    write(set, options);
  };
  dao.updateIfCurrent = async (id, current, set, options) => {
    write(set, options);
    return true;
  };
  dao.findOverlapping = async () => [];
  dao.findVariableSymbolsWithPrefix = async () => [];
}

const contact = { name: "Jana Nová", email: "jana.nova@seznam.cz", phone: "+420 777 123 456" };
const confirmed = () => ({
  state: STATE.CONFIRMED,
  contact,
  dateFrom: relative(30),
  dateTo: relative(33),
  payment: { totalPrice: 9000, variableSymbol: "26110701", deposit: { amount: 4500, dueDate: relative(-5), paidDate: relative(-6) }, balance: { dueDate: relative(10), paidDate: null } },
});

const update = (dtoIn) => api["reservation/update"].fn({ dtoIn: { id: ID, sendEmail: false, ...dtoIn }, identity: ADMIN });

async function rejectsRevMismatch(promise, code, rev) {
  await assert.rejects(promise, (e) => {
    assert.equal(e.status, 409);
    assert.equal(e.code, code);
    assert.deepEqual(e.dtoOut, { rev });
    return true;
  });
}

// ---------------------------------------------------------------------------------------
// Rezervace
// ---------------------------------------------------------------------------------------

test("reservation/update: matching sys.rev writes and returns the new revision", async () => {
  stub(confirmed());
  const dto = await update({ note: "pozdní příjezd", sys: { rev: 3 } });
  assert.equal(stored.note, "pozdní příjezd");
  assert.equal(dto.sys.rev, 4, "the client replaces its item with the returned one, the next save sends 4");
});

test("reservation/update: a stale sys.rev is 409 revMismatch and writes nothing", async () => {
  stub(confirmed());
  await rejectsRevMismatch(update({ note: "moje", sys: { rev: 2 } }), "caio-propertyman/reservation/revMismatch", 3);
  assert.equal(writeCount, 0);
  assert.equal(stored.note, undefined);
});

test("reservation/update: without sys the update is unconditional", async () => {
  stub(confirmed());
  await update({ note: "bez revize" });
  assert.equal(stored.note, "bez revize");
});

test("reservation/update: a record from before sys.rev counts as revision 0", async () => {
  stub({ ...confirmed(), sys: { mts: "t" } });
  await rejectsRevMismatch(update({ note: "x", sys: { rev: 1 } }), "caio-propertyman/reservation/revMismatch", 0);
  await update({ note: "y", sys: { rev: 0 } });
  assert.equal(stored.note, "y");
});

test("reservation/update: an invalid sys.rev is 400 invalidDtoIn", async () => {
  stub(confirmed());
  await assert.rejects(update({ note: "x", sys: { rev: -1 } }), (e) => e.status === 400 && e.code === "caio-propertyman/reservation/invalidDtoIn");
  assert.equal(writeCount, 0);
});

test("reservation/updateEmailPreview ignores sys -- a preview writes nothing", async () => {
  stub(confirmed());
  // Poznámka host nevidí -> `{ email: null }` bez renderu (ten by chtěl Nastavení s účtem).
  assert.deepEqual(await api["reservation/updateEmailPreview"].fn({ dtoIn: { id: ID, note: "x", sys: { rev: 1 } } }), { email: null });
  assert.equal(writeCount, 0);
});

test("reservation/transition: a stale sys.rev is 409 revMismatch, the matching one goes through", async () => {
  stub(confirmed());
  const transition = (dtoIn) => api["reservation/transition"].fn({ dtoIn: { id: ID, sendEmail: false, action: "markBalancePaid", ...dtoIn }, identity: ADMIN });
  await rejectsRevMismatch(transition({ sys: { rev: 1 } }), "caio-propertyman/reservation/revMismatch", 3);
  assert.equal(writeCount, 0);
  const dto = await transition({ sys: { rev: 3 } });
  assert.ok(stored.payment.balance.paidDate);
  assert.equal(dto.sys.rev, 4);
});

test("reservation/transition: an action no longer possible keeps its own 409 with actionList", async () => {
  stub(confirmed());
  await assert.rejects(
    api["reservation/transition"].fn({ dtoIn: { id: ID, action: "approve", sys: { rev: 1 } }, identity: ADMIN }),
    (e) => e.code === "caio-propertyman/reservation/invalidTransition" && Array.isArray(e.dtoOut?.actionList),
  );
});

test("reservation/sendEmail: a stale sys.rev is 409 revMismatch before anything is changed or sent", async () => {
  stub(confirmed());
  const send = (dtoIn) => api["reservation/sendEmail"].fn({ dtoIn: { id: ID, email: "balanceReminder", ...dtoIn }, identity: ADMIN });
  await rejectsRevMismatch(send({ sendEmail: false, amount: 4000, sys: { rev: 2 } }), "caio-propertyman/reservation/revMismatch", 3);
  assert.equal(writeCount, 0);
  assert.equal(stored.eventList.length, 0, "no e-mail event");
  await send({ sendEmail: false, dueDate: relative(12), sys: { rev: 3 } });
  assert.equal(stored.payment.balance.dueDate, relative(12));
  assert.equal(stored.sys.rev, 4, "a changed due date is the user's edit: the revision rises");
});

async function withSentMail(fn) {
  const originalSend = Mailer.send;
  const originalCanSend = Mailer.canSend;
  Mailer.send = async () => ({});
  Mailer.canSend = () => true;
  try {
    await fn();
  } finally {
    Mailer.send = originalSend;
    Mailer.canSend = originalCanSend;
  }
}

const paidUp = () => ({ ...confirmed(), keyCode: "4821", payment: { ...confirmed().payment, balance: { dueDate: relative(-4), paidDate: relative(-4) } } });
const sendArrival = (dtoIn) => api["reservation/sendEmail"].fn({ dtoIn: { id: ID, email: "arrivalInfo", sys: { rev: 3 }, ...dtoIn }, identity: ADMIN });

test("reservation/sendEmail: the sent time alone keeps sys.rev -- an open edit form saves without a false 409", async () => {
  await withSentMail(async () => {
    stub(paidUp());
    await sendArrival({ keyCode: "4821", lang: "cs" });
    assert.equal(stored.eventList.at(-1).emailList[0].status, "sent");
    assert.ok(stored.reminder.arrivalInfoSentAt, "sent time recorded");
    assert.equal(stored.sys.rev, 3, "the sent time is the server's bookkeeping, no form edits it");
    // Formulář úpravy otevřený před odesláním (rev 3) uloží.
    await update({ note: "po e-mailu", sys: { rev: 3 } });
    assert.equal(stored.note, "po e-mailu");
  });
});

test("reservation/sendEmail: a language or key box code chosen in the modal raises sys.rev -- the edit form edits them too", async () => {
  await withSentMail(async () => {
    stub(paidUp());
    await sendArrival({ keyCode: "9911", lang: "en" });
    assert.equal(stored.keyCode, "9911");
    assert.equal(stored.lang, "en");
    assert.equal(stored.sys.rev, 4, "one bump for the owner's choice, none for the sent time");
    // Starší formulář úpravy by kód tiše vrátil -- dostane 409.
    await rejectsRevMismatch(update({ keyCode: "4821", sys: { rev: 3 } }), "caio-propertyman/reservation/revMismatch", 4);
    assert.equal(stored.keyCode, "9911");
  });
});

test("previews ignore a stale sys: emailPreview and sendEmailPreview write nothing and refuse nothing", async () => {
  stub(confirmed());
  const transitionPreview = await api["reservation/emailPreview"].fn({ dtoIn: { id: ID, action: "markBalancePaid", sys: { rev: 0 } } });
  assert.ok("plan" in transitionPreview);
  stub(paidUp());
  const emailPreview = await api["reservation/sendEmailPreview"].fn({ dtoIn: { id: ID, email: "arrivalInfo", sys: { rev: 0 } } });
  assert.ok(emailPreview.email?.subject);
  assert.equal(writeCount, 0);
  assert.equal(stored.sys.rev, 3);
});

test("reservation dao: updateIfCurrent and updateFields raise sys.rev unless bumpRev: false, pushEvent never", async () => {
  for (const name of STUBBED) dao[name] = originals[name];
  const calls = [];
  Object.defineProperty(dao, "coll", { configurable: true, value: { updateOne: async (filter, change) => (calls.push({ filter, change }), { matchedCount: 1 }) } });
  try {
    assert.equal(await dao.updateIfCurrent(ID, { state: "confirmed", sys: { mts: "m", rev: 3 } }, { note: "x" }), true);
    await dao.updateFields(ID, { keyCode: "1234" }, { bumpRev: true });
    await dao.pushEvent(ID, { type: "email" });
    await dao.updateIfCurrent(ID, { state: "confirmed", sys: { mts: "m" } }, { note: "y" }, { bumpRev: false });
    await dao.updateFields(ID, { "reminder.arrivalInfoSentAt": "t" }, { bumpRev: false });
    const [ifCurrent, fields, event, ifCurrentKeep, fieldsKeep] = calls;
    assert.deepEqual(ifCurrent.change.$inc, { "sys.rev": 1 });
    assert.equal(ifCurrent.filter["sys.mts"], "m");
    assert.equal(ifCurrent.filter.state, "confirmed");
    assert.equal(ifCurrent.filter["sys.rev"], 3, "the revision closes the same-millisecond sys.mts gap");
    assert.deepEqual(ifCurrentKeep.filter["sys.rev"], { $in: [0, null] }, "a record without sys.rev is revision 0");
    assert.deepEqual(fields.change.$inc, { "sys.rev": 1 });
    assert.equal(event.change.$inc, undefined, "a history event changes neither sys.mts nor sys.rev");
    for (const keep of [ifCurrentKeep, fieldsKeep]) {
      assert.equal(keep.change.$inc, undefined);
      assert.ok(keep.change.$set["sys.mts"], "sys.mts still moves");
    }
    await assert.rejects(dao.updateFields(ID, { keyCode: "1" }), /bumpRev/, "no guessing: the caller must say");
  } finally {
    delete dao.coll;
  }
});

// ---------------------------------------------------------------------------------------
// Recenze a feedy -- skutečné `Dao.update` (caio-server) nad falešnou kolekcí
// ---------------------------------------------------------------------------------------

/** Kolekce s jedním dokumentem: podmíněný `updateOne` jako Mongo (filtr na `sys.rev`). */
function fakeCollection(target, doc) {
  const state = { doc: structuredClone(doc), calls: [] };
  const revOf = () => state.doc.sys?.rev ?? 0;
  const matches = (filter) => {
    const revCondition = filter.$and?.[1];
    if (!revCondition) return true;
    if (revCondition.$or) return revOf() === 0;
    return revOf() === revCondition["sys.rev"];
  };
  Object.defineProperty(target, "coll", {
    configurable: true,
    value: {
      updateOne: async (filter, change) => {
        state.calls.push({ filter, change });
        if (!matches(filter)) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(state.doc, Object.fromEntries(Object.entries(change.$set).filter(([key]) => !key.startsWith("sys."))));
        state.doc.sys = { ...state.doc.sys, rev: revOf() + (change.$inc?.["sys.rev"] ?? 0) };
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
  });
  target.get = async () => structuredClone(state.doc);
  // Bez připojení k Mongo (v testu není MONGODB_URI) -- rovnou zavolat driver, tedy falešnou kolekci.
  target._exec = (callback) => callback();
  return state;
}

for (const { name, getApi, getDao, uc, code, doc, change } of [
  {
    name: "review/update",
    getApi: () => reviewApi,
    getDao: () => reviewDao,
    uc: "review/update",
    code: "caio-propertyman/review/revMismatch",
    doc: { id: ID, author: "Jana", text: "Krásné", rating: 5, state: "approved", order: 1000, sys: { cts: "c", mts: "m", rev: 2 } },
    change: { rating: 4 },
  },
  {
    name: "icalFeed/update",
    getApi: () => icalFeedApi,
    getDao: () => icalFeedDao,
    uc: "icalFeed/update",
    code: "caio-propertyman/icalFeed/revMismatch",
    doc: { id: ID, code: "booking", name: "Booking", url: "https://example.com/a.ics", state: "active", sys: { cts: "c", mts: "m", rev: 2 } },
    change: { name: "Booking.com" },
  },
]) {
  test(`${name}: sys.rev is checked when sent, unconditional without it`, async () => {
    const target = getDao();
    try {
      const db = fakeCollection(target, doc);
      const fn = (dtoIn) => getApi()[uc].fn({ dtoIn: { id: ID, ...dtoIn } });

      await rejectsRevMismatch(fn({ ...change, sys: { rev: 1 } }), code, 2);
      assert.equal(db.doc.sys.rev, 2, "nothing written");

      const updated = await fn({ ...change, sys: { rev: 2 } });
      assert.equal(updated.sys.rev, 3);
      assert.equal(updated[Object.keys(change)[0]], Object.values(change)[0]);

      // Bez `sys`: bez podmínky -- a revize načtené položky (3) se jako podmínka nepoužije.
      await fn({ ...change });
      assert.equal(db.calls.at(-1).filter.$and, undefined);
      assert.equal(db.doc.sys.rev, 4);
    } finally {
      delete target.coll;
      delete target.get;
      delete target._exec;
    }
  });
}

test("readSys output is consistent: sys is undefined when the client did not send it", async () => {
  let captured;
  const original = crud.updateOwn;
  crud.updateOwn = async (args) => (captured = args);
  try {
    await update({ note: "x" });
    assert.ok(Object.hasOwn(captured, "sys") && captured.sys === undefined);
    await update({ note: "x", sys: { rev: "5" } });
    assert.deepEqual(captured.sys, { rev: 5 });
  } finally {
    crud.updateOwn = original;
  }
});

test("icalFeed setLastSync: the sync result moves sys.mts but keeps sys.rev -- no false 409 for an open feed form", async () => {
  const crudFeed = (await import("./ical-feed/crud.js")).default;
  const db = fakeCollection(icalFeedDao, { id: ID, code: "booking", name: "Booking", url: "https://example.com/a.ics", state: "active", sys: { cts: "c", mts: "m", rev: 2 } });
  icalFeedDao.findByCode = async () => structuredClone(db.doc);
  try {
    await crudFeed.setLastSync("booking", { at: "t", state: "ok", importedCount: 1, message: null });
    const { change } = db.calls.at(-1);
    assert.equal(change.$inc, undefined);
    assert.ok(change.$set["sys.mts"]);
    assert.equal(db.doc.sys.rev, 2);
    await icalFeedApi["icalFeed/update"].fn({ dtoIn: { id: ID, name: "Booking.com", sys: { rev: 2 } } });
    assert.equal(db.doc.name, "Booking.com");
  } finally {
    for (const key of ["coll", "get", "_exec", "findByCode"]) delete icalFeedDao[key];
  }
});

test("invoice markCancelled keeps sys.rev (bumpRev: false) -- no form edits an invoice", async () => {
  const invoiceDao = (await import("./invoice/dao.js")).default;
  const db = fakeCollection(invoiceDao, { id: ID, number: "2026-001", cancelled: false, sys: { cts: "c", mts: "m", rev: 0 } });
  try {
    assert.equal(await invoiceDao.markCancelled(ID, "Ondřej"), true);
    assert.equal(db.doc.cancelled, true);
    assert.equal(db.doc.sys.rev, 0);
  } finally {
    for (const key of ["coll", "get", "_exec"]) delete invoiceDao[key];
  }
});

test("reservation import: moved dates of an imported record keep sys.rev (bumpRev: false)", async () => {
  const calls = [];
  const imported = { id: ID, icalUid: "uid-1@booking", icalFeedCode: "booking", state: STATE.CONFIRMED, dateFrom: relative(40), dateTo: relative(43), sys: { mts: "m", rev: 5 } };
  const saved = { findByFeed: dao.findByFeed, update: dao.update, create: dao.create, delete: dao.delete };
  dao.findByFeed = async () => [structuredClone(imported)];
  dao.update = async (data, options) => calls.push({ data, options });
  dao.create = async () => assert.fail("nothing new in the feed");
  dao.delete = async () => assert.fail("nothing removed from the feed");
  try {
    await crud.syncFeed("booking", [{ uid: imported.icalUid, dateFrom: relative(41), dateTo: relative(44) }]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].data, { id: ID, dateFrom: relative(41), dateTo: relative(44) });
    assert.deepEqual(calls[0].options, { bumpRev: false });
  } finally {
    Object.assign(dao, saved);
    for (const key of Object.keys(saved)) delete dao[key];
  }
});

test("icalFeed/update during a sync keeps lastSync -- Crud.update writes only the sent fields", async () => {
  const crudFeed = (await import("./ical-feed/crud.js")).default;
  const db = fakeCollection(icalFeedDao, { id: ID, code: "booking", name: "Booking", url: "https://example.com/a.ics", state: "active", lastSync: { at: "old" }, sys: { cts: "c", mts: "m", rev: 2 } });
  icalFeedDao.findByCode = async () => structuredClone(db.doc);
  // Formulář si načetl feed (rev 2, starý lastSync), mezitím doběhne synchronizace.
  const realGet = icalFeedDao.get;
  let syncDone = false;
  icalFeedDao.get = async (id) => {
    const doc = await realGet(id);
    if (!syncDone) {
      syncDone = true;
      await crudFeed.setLastSync("booking", { at: "new", state: "ok", importedCount: 3, message: null });
      return { ...doc, lastSync: { at: "old" } };
    }
    return doc;
  };
  try {
    const updated = await icalFeedApi["icalFeed/update"].fn({ dtoIn: { id: ID, name: "Booking.com", sys: { rev: 2 } } });
    assert.equal(updated.name, "Booking.com");
    assert.equal(db.doc.lastSync.at, "new", "the sync result is not written back over");
    assert.equal(Object.hasOwn(db.calls.at(-1).change.$set, "lastSync"), false);
  } finally {
    for (const key of ["coll", "get", "_exec", "findByCode"]) delete icalFeedDao[key];
  }
});
