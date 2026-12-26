// Server errors of `sys/settings/update` come with paths (`$.app.private.payment.iban`), the form of
// the owner's section has flat names (`iban`). uu5g05-forms needs the names: an error for a name no
// input has would stay in the form and block saving for good.

/**
 * Renames the paramMap keys of `error` to the fields' names (`fieldOf`, admin/settings.js) and gives
 * every code the text `message` (the server's are English, for logs). Keys without a field are
 * dropped. Changes the error in place and returns it.
 */
export function mapSettingsErrors(error, fieldOf, message) {
  const map = error?.paramMap;
  if (!map) return error;
  for (const [kind, keyMap] of Object.entries(map)) {
    const renamed = {};
    for (const [path, codes] of Object.entries(keyMap ?? {})) {
      const field = fieldOf(path);
      if (field) renamed[`$.${field}`] = Object.fromEntries(Object.keys(codes ?? {}).map((code) => [code, message]));
    }
    map[kind] = renamed;
  }
  return error;
}
