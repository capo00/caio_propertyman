import { createVisualComponent, useEffect, useLanguage, useLsi, useState, Utils } from "uu5g05";
import Uu5Elements from "uu5g05-elements";
import Uu5Forms from "uu5g05-forms";
import { UiApp, UiElements } from "caio-ui";
import Config from "../../../config/config.js";
import importLsi, { ERROR_LSI, PLURAL_FORMS } from "../../../lsi/import-lsi.js";
import { getPriceBreakdown } from "../../calls.js";
import { formatMonthDay, Money, Nights, NUMERIC, Percent, Section, Table } from "./table.jsx";

// Cena libovolného termínu po nocích (`price/breakdown`). Počítá se hned po výběru obou dnů.

/** „pá → so“ a datum pod sebou: noc patří dni, kdy končí; na telefonu se nic neláme uprostřed. */
function NightLabel({ date }) {
  const [language] = useLanguage();
  const end = new Date(`${date}T00:00:00Z`);
  const start = new Date(end.getTime() - 86_400_000);
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <div style={{ whiteSpace: "nowrap" }}>
        {weekday.format(start)} → {weekday.format(end)}
      </div>
      <div style={{ whiteSpace: "nowrap" }}>{day.format(end)}</div>
    </>
  );
}

/** Text upozornění: z čísel ze serveru počty nocí s podstatným jménem a dny v jazyce. */
function warningText(template, params, language, nightsForms) {
  const nights = (count) => `${count} ${nightsForms?.[UiApp.pluralCategory(count, language, PLURAL_FORMS)] ?? ""}`;
  const values = {};
  if (params.minNights != null) values.minNights = nights(params.minNights);
  if (params.nights != null) values.nights = nights(params.nights);
  if (params.from) values.from = formatMonthDay(params.from, language);
  if (params.to) values.to = formatMonthDay(params.to, language);
  return Utils.String.format(template, values);
}

function Result({ data, t }) {
  const [language] = useLanguage();
  const nightsForms = useLsi(importLsi, ["form", "nights"]);
  const sumRow = (label, value) => (
    <tr>
      <th scope="row" colSpan={4}>
        {label}
      </th>
      <td style={NUMERIC}>{value}</td>
    </tr>
  );
  return (
    <>
      {data.warningList.length > 0 && (
        <Uu5Elements.HighlightedBox colorScheme="warning" icon="uugds-alert">
          <strong>{t.warningHeader}</strong>
          {data.warningList.map(({ reason, ...params }) => (
            <div key={reason}>{warningText(t.warning?.[reason] ?? reason, params, language, nightsForms)}</div>
          ))}
        </Uu5Elements.HighlightedBox>
      )}
      <Table label={t.calcHeader}>
        <thead>
          <tr>
            <th scope="col">{t.night}</th>
            <th scope="col">{t.why}</th>
            <th scope="col" style={NUMERIC}>{t.base}</th>
            <th scope="col" style={NUMERIC}>{t.rate}</th>
            <th scope="col" style={NUMERIC}>{t.price}</th>
          </tr>
        </thead>
        <tbody>
          {data.nightList.map((night) => (
            <tr key={night.date}>
              <th scope="row">
                <NightLabel date={night.date} />
              </th>
              <td>{night.reasonList.map((code) => t.reason?.[code] ?? code).join(", ") || t.ordinary}</td>
              <td style={NUMERIC}>
                <Money value={night.basePrice} />
              </td>
              <td style={NUMERIC}>
                <Percent value={night.percent} />
              </td>
              <td style={NUMERIC}>
                <Money value={night.price} />
              </td>
            </tr>
          ))}
          {sumRow(t.cleaning, <Money value={data.cleaning} />)}
          {sumRow(t.subtotal, <Money value={data.subtotal} />)}
          {sumRow(
            t.rounding,
            <>
              {data.rounding > 0 && "+"}
              <Money value={data.rounding} />
            </>,
          )}
          {sumRow(
            <strong>
              {t.total} (<Nights count={data.nights} />)
            </strong>,
            <strong>
              <Money value={data.totalPrice} />
            </strong>,
          )}
        </tbody>
      </Table>
    </>
  );
}

const PriceBreakdown = createVisualComponent({
  uu5Tag: Config.TAG + "AdminPriceBreakdown",

  render() {
    const t = useLsi(importLsi, ["admin", "pricing"]);
    const errorMessage = UiElements.useErrorMessage(ERROR_LSI);
    const [range, setRange] = useState();
    const [result, setResult] = useState(); // { key, data } | { key, error }
    const [dateFrom, dateTo] = Array.isArray(range) ? range : [];
    const key = dateFrom && dateTo && dateFrom < dateTo ? `${dateFrom}/${dateTo}` : null;

    useEffect(() => {
      if (!key) return undefined;
      // Pozdní odpověď pro dřív vybraný termín se zahodí.
      let cancelled = false;
      getPriceBreakdown(dateFrom, dateTo)
        .then((data) => !cancelled && setResult({ key, data }))
        .catch((error) => !cancelled && setResult({ key, error }));
      return () => {
        cancelled = true;
      };
    }, [key]);

    const sameDay = Boolean(dateFrom && dateFrom === dateTo);
    const current = key && result?.key === key ? result : null;

    return (
      <Section level={2} title={t.calcHeader} info={t.calcInfo}>
        <Uu5Forms.DateRange label={t.calcRange} value={range} onChange={(e) => setRange(e.data.value)} />
        {/* Výsledek přichází bez odeslání formuláře: čtečka ho ohlásí. */}
        <div aria-live="polite">
          <Uu5Elements.Grid rowGap={8}>
            {sameDay && <Uu5Elements.HighlightedBox colorScheme="warning">{t.minOne}</Uu5Elements.HighlightedBox>}
            {key && !current && <Uu5Elements.Pending />}
            {current?.error && <Uu5Elements.HighlightedBox colorScheme="negative">{errorMessage(current.error)}</Uu5Elements.HighlightedBox>}
            {current?.data && <Result data={current.data} t={t} />}
          </Uu5Elements.Grid>
        </div>
      </Section>
    );
  },
});

export default PriceBreakdown;
