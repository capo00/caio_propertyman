import { createVisualComponent, useDataObject, useLsi, useState } from "uu5g05";
import Uu5Elements from "uu5g05-elements";
import Uu5Forms from "uu5g05-forms";
import { UiElements } from "caio-ui";
import Config from "../../../config/config.js";
import importLsi, { ERROR_LSI } from "../../../lsi/import-lsi.js";
import { getSettings, updateSettings } from "../../calls.js";
import { APP_SETTINGS } from "../../settings.js";
import { mapSettingsErrors } from "../../settings-errors.js";

// Nastavení pro `operatives`: jen údaje roubenky, tatáž pole a převody jako sekce appky na
// obrazovce z caio-ui (admin/settings.js). Obrazovka z caio-ui záložky Pošta a Registrace skrýt
// neumí, proto vlastní formulář.

const { Fields, toForm, fromForm, fieldOf } = APP_SETTINGS;

const OwnerSettings = createVisualComponent({
  uu5Tag: Config.TAG + "AdminOwnerSettings",

  render() {
    const t = useLsi(importLsi, ["admin", "settings"]);
    const errorMessage = UiElements.useErrorMessage(ERROR_LSI);
    const { addAlert } = Uu5Elements.useAlertBus();
    const dto = useDataObject({
      handlerMap: {
        load: getSettings,
        update: updateSettings,
      },
    });
    // Po uložení se formulář založí znovu z toho, co server opravdu uložil.
    const [revision, setRevision] = useState(0);

    async function handleSubmit(e) {
      try {
        await dto.handlerMap.update({ app: fromForm(e.data.value) });
      } catch (error) {
        throw mapSettingsErrors(error, fieldOf, t.invalidValue);
      }
      addAlert({ priority: "success", message: t.saved, durationMs: 5000 });
      setRevision((value) => value + 1);
    }

    if (dto.state === "errorNoData") {
      return <Uu5Elements.HighlightedBox colorScheme="negative">{errorMessage(dto.errorData?.error)}</Uu5Elements.HighlightedBox>;
    }
    if (!dto.data) return <Uu5Elements.Pending />;

    return (
      <Uu5Forms.Form.Provider key={revision} initialValue={toForm(dto.data.app)} onSubmit={handleSubmit}>
        <Uu5Elements.Block
          headerType="heading"
          header={t.heading}
          footer={
            <div className={Config.Css.css({ display: "flex", justifyContent: "flex-end" })}>
              <Uu5Forms.SubmitButton significance="common" colorScheme="primary">
                {t.save}
              </Uu5Forms.SubmitButton>
            </div>
          }
        >
          <Uu5Forms.Form.View>
            <Fields />
          </Uu5Forms.Form.View>
        </Uu5Elements.Block>
      </Uu5Forms.Form.Provider>
    );
  },
});

export default OwnerSettings;
