import { createVisualComponent } from "uu5g05";
import { UiAuth } from "caio-ui";
import Config from "../../config/config.js";
import { AUTHORITIES } from "../../../../shared/roles.js";
import OwnerSettings from "../components/settings/owner-settings.jsx";

// Nastavení podle profilu (shared/roles.js). Rozhoduje server (server/app-settings/api.js),
// tady se jen neukazuje, co by stejně odmítl.

const Settings = createVisualComponent({
  uu5Tag: Config.TAG + "AdminSettings",

  render() {
    const { identity } = UiAuth.useSession();
    return identity?.profileList?.includes(AUTHORITIES) ? <UiAuth.Settings /> : <OwnerSettings />;
  },
});

export default Settings;
