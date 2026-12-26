import { Error as AppError, Settings } from "caio-server";
import { AUTHORITIES, MANAGER_PROFILE_LIST } from "../../shared/roles.js";

// The stack's `sys/settings/adminGet` and `update` are for `authorities` only; an app's own use case
// of the same name replaces them (caio-server services/command.js). Here they also serve
// `operatives`, who get and change nothing but the owner's part (`app.private`) -- mail and
// registration would let them take over an `authorities` account. `sys/settings/testMail` stays
// the stack's.

const CODE = "caio-propertyman/settings";

const isAuthority = (identity) => !!identity?.profileList?.includes(AUTHORITIES);

const isPlainObject = (value) => value != null && typeof value === "object" && !Array.isArray(value);

function forbidden() {
  return new AppError.Failed("Only the owner's part of the settings may be changed with this profile.", {
    status: 403,
    code: `${CODE}/forbiddenPart`,
  });
}

/** Allow-list, not a list of forbidden parts: a part a newer stack adds is refused too. */
function assertOnlyAppPrivate(dtoIn) {
  const ok =
    isPlainObject(dtoIn) &&
    Object.keys(dtoIn).every((key) => key === "app") &&
    isPlainObject(dtoIn.app) &&
    Object.keys(dtoIn.app).every((key) => key === "private");
  if (!ok) throw forbidden();
}

/** The admin view cut down to what `operatives` may see: no SMTP, no registration, no meta. */
const ownerPart = (view) => ({ app: { private: view.app?.private ?? {} } });

/** `settings`: the stack's `Settings`, a parameter only so that tests need no database. */
export function createSettingsApi(settings = Settings) {
  return {
    "sys/settings/adminGet": {
      method: "get",
      auth: MANAGER_PROFILE_LIST,
      fn: async ({ identity }) => {
        const view = await settings.getAdmin();
        return isAuthority(identity) ? view : ownerPart(view);
      },
    },
    "sys/settings/update": {
      method: "post",
      auth: MANAGER_PROFILE_LIST,
      fn: async ({ dtoIn, identity }) => {
        if (isAuthority(identity)) return settings.update(dtoIn);
        assertOnlyAppPrivate(dtoIn);
        return ownerPart(await settings.update(dtoIn));
      },
    },
  };
}

export default createSettingsApi();
