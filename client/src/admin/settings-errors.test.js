import { test } from "node:test";
import assert from "node:assert/strict";
import { mapSettingsErrors } from "./settings-errors.js";

test("server paths become the form's field names, unknown ones are dropped", () => {
  const error = { paramMap: { invalidValueKeyMap: { "$.app.private.payment.iban": { "x/invalidValue": "English" }, "$.mail.smtpHost": { a: "b" } } } };
  mapSettingsErrors(error, (path) => (path === "$.app.private.payment.iban" ? "iban" : null), "Zkontrolujte.");
  assert.deepEqual(error.paramMap, { invalidValueKeyMap: { "$.iban": { "x/invalidValue": "Zkontrolujte." } } });
});

test("an error without paramMap stays as it is", () => {
  const error = new Error("x");
  assert.equal(mapSettingsErrors(error, () => null, "m"), error);
});
