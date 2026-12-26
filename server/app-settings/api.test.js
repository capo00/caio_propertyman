import { test } from "node:test";
import assert from "node:assert/strict";
import { createSettingsApi } from "./api.js";
import allApi from "../api.js";

const AUTHORITY = { profileList: ["authorities"] };
const OPERATIVE = { profileList: ["operatives"] };
const VIEW = { mail: { smtpHost: "smtp.example.test" }, registration: { enabled: true }, app: { public: {}, private: { ownerEmail: "a@b.cz" } }, meta: {} };

test("settings: operatives read only the owner's part", async (t) => {
  const api = createSettingsApi({ getAdmin: async () => VIEW });
  const get = (identity) => api["sys/settings/adminGet"].fn({ identity });
  assert.deepEqual(await get(OPERATIVE), { app: { private: { ownerEmail: "a@b.cz" } } });
  assert.deepEqual(await get(AUTHORITY), VIEW);
});

test("settings: operatives change only app.private", async (t) => {
  const update = t.mock.fn(async () => VIEW);
  const api = createSettingsApi({ update });
  const save = (dtoIn, identity = OPERATIVE) => api["sys/settings/update"].fn({ dtoIn, identity });
  for (const dtoIn of [
    { mail: { smtpHost: "evil.example.test" } },
    { registration: { enabled: true } },
    { app: { private: {} }, mail: {} },
    { app: { public: {} } },
    { app: null },
    {},
  ]) {
    await assert.rejects(save(dtoIn), { status: 403 }, JSON.stringify(dtoIn));
  }
  assert.equal(update.mock.callCount(), 0);
  assert.deepEqual(await save({ app: { private: {} } }), { app: { private: { ownerEmail: "a@b.cz" } } });
  await save({ mail: {} }, AUTHORITY);
  assert.equal(update.mock.callCount(), 2);
});

test("use cases behind a profile: identities for authorities only, everything else for operatives too", () => {
  // `auth: true` (identity/search and list of the stack: names and photos) is for anyone signed in.
  const guarded = Object.entries(allApi).filter(([, uc]) => Array.isArray(uc.auth));
  const isIdentity = (name) => /^(identity|member)\//.test(name);
  assert.ok(guarded.some(([name]) => isIdentity(name)));
  for (const [name, uc] of guarded) {
    assert.deepEqual(uc.auth, isIdentity(name) ? ["authorities"] : ["authorities", "operatives"], name);
  }
  assert.ok(!("sys/settings/testMail" in allApi));
});
