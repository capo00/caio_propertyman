import { createVisualComponent, useEffect, useLanguage, useLsi, useState, Utils } from "uu5g05";
import Uu5Elements from "uu5g05-elements";
import { UiApp, UiElements } from "caio-ui";
import Config from "../../../config/config.js";
import importLsi, { ERROR_LSI, PLURAL_FORMS } from "../../../lsi/import-lsi.js";
import { getPriceRules } from "../../calls.js";
import { formatMonthDay, Money, Nights, NUMERIC, Percent, Section, Table } from "./table.jsx";

// Pravidla výpočtu ceny. Čísla a dny jdou ze serveru (`price/rules`) -- v lsi žádné nejsou,
// protože ho s adminem sdílí veřejný web. Nové PRAVIDLO v server/services/price.js se musí
// doplnit i sem.

/** Den v týdnu velikonoční noci z posunu od Velikonoční neděle (28. 3. 2027 je jedna z nich). */
function easterWeekday(offset, language) {
  return new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, 2, 28 + offset)));
}

function RowTable({ label: tableLabel, rowList }) {
  return (
    <Table label={tableLabel}>
      <tbody>
        {rowList.map(([label, value, note]) => (
          <tr key={label}>
            <th scope="row">
              {label}
              {note && (
                <div>
                  <Uu5Elements.Text category="interface" segment="content" type="small" colorScheme="building" significance="subdued">
                    {note}
                  </Uu5Elements.Text>
                </div>
              )}
            </th>
            <td style={NUMERIC}>{value}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

const PriceRules = createVisualComponent({
  uu5Tag: Config.TAG + "AdminPriceRules",

  render() {
    const t = useLsi(importLsi, ["admin", "pricing"]);
    const [language] = useLanguage();
    const nightsForms = useLsi(importLsi, ["form", "nights"]);
    const errorMessage = UiElements.useErrorMessage(ERROR_LSI);
    const [result, setResult] = useState(); // { data } | { error }

    useEffect(() => {
      getPriceRules()
        .then((data) => setResult({ data }))
        .catch((error) => setResult({ error }));
    }, []);

    if (!result) return <Uu5Elements.Pending />;
    if (result.error) {
      return <Uu5Elements.HighlightedBox colorScheme="negative">{errorMessage(result.error)}</Uu5Elements.HighlightedBox>;
    }

    const rules = result.data;
    const { surchargePercent: percent, summerWeekOnly: summer } = rules;
    const format = Utils.String.format;
    const list = (items) => new Intl.ListFormat(language, { type: "conjunction" }).format(items);
    const days = (items) => list(items.map((day) => formatMonthDay(day, language)));
    const season = { from: formatMonthDay(summer.from, language), to: formatMonthDay(summer.to, language) };
    // Počet nocí s podstatným jménem uvnitř věty (`Nights` vrací prvek, `format` chce text).
    const nightsText = (count) => `${count} ${nightsForms?.[UiApp.pluralCategory(count, language, PLURAL_FORMS)] ?? ""}`;

    return (
      <Section level={2} title={t.rulesHeader} info={t.rulesInfo}>
        <Section title={t.baseHeader}>
          <RowTable
            label={t.baseHeader}
            rowList={[
              [format(t.firstNights, { count: rules.firstNights.count }), <Money value={rules.firstNights.price} />],
              [t.nextNight, <Money value={rules.nextNight} />],
              [t.cleaningOnce, <Money value={rules.cleaning} />],
              [t.roundTo, <Money value={rules.roundTo} />],
            ]}
          />
        </Section>
        <Section title={t.surchargeHeader} info={t.surchargeInfo}>
          <RowTable
            label={t.surchargeHeader}
            rowList={[
              [t.weekend, <Percent value={percent.holiday} />, format(t.weekendNote, { nights: nightsText(rules.weekendSurchargeMaxNights) })],
              [t.holiday, <Percent value={percent.holiday} />, format(t.holidayNote, season)],
              [t.easter, <Percent value={percent.easter} />, format(t.easterNote, { days: list(rules.easter.nightsOnto.map((offset) => easterWeekday(offset, language))) })],
              [t.christmas, <Percent value={percent.christmas} />, format(t.christmasNote, { days: days(rules.christmas.nightsOnto) })],
              [t.silvester, <Percent value={percent.silvester} />, format(t.silvesterNote, { days: days(rules.silvester.nightsOnto) })],
            ]}
          />
        </Section>
        <Section title={t.holidaysHeader}>
          <Uu5Elements.Text category="interface" segment="content" type="medium">
            {rules.holidays.map((day) => formatMonthDay(day, language)).join(" · ")}
          </Uu5Elements.Text>
        </Section>
        <Section title={t.limitsHeader} info={t.limitsInfo}>
          <RowTable
            label={t.limitsHeader}
            rowList={[
              [t.limitMin, <Nights count={rules.minNights} />],
              [t.limitMax, <Nights count={rules.maxNights} />],
              [t.limitChristmas, <Nights count={rules.christmas.minNights} />],
              [t.limitSilvester, <Nights count={rules.silvester.minNights} />],
              [t.limitEaster, <Nights count={rules.easter.minNights} />],
              [format(t.limitSummer, season), <Nights count={summer.nights} />],
            ]}
          />
        </Section>
      </Section>
    );
  },
});

export default PriceRules;
