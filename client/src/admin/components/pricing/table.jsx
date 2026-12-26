import { Lsi, useLanguage } from "uu5g05";
import Uu5Elements from "uu5g05-elements";
import { UiApp } from "caio-ui";
import { lsi, PLURAL_FORMS } from "../../../lsi/import-lsi.js";
import Config from "../../../config/config.js";

// Společné drobnosti obrazovky Ceník: tabulka, bloček se jmenovkou a formátování procent a dnů.

const css = {
  wrap: () => Config.Css.css({ overflowX: "auto" }),
  table: () =>
    Config.Css.css({
      width: "100%",
      borderCollapse: "collapse",
      "th, td": { padding: "8px 8px 8px 0", textAlign: "left", verticalAlign: "top", borderBottom: "1px solid rgba(128,128,128,0.25)" },
      "th:last-child, td:last-child": { paddingRight: 0 },
      "thead th": { fontWeight: 500 },
      // Popisek řádku je `th` kvůli čtečkám, vzhledem je to běžný text.
      "tbody th": { fontWeight: "inherit" },
    }),
};

export const NUMERIC = { textAlign: "right", whiteSpace: "nowrap" };

export function Table({ label, children }) {
  return (
    <div className={css.wrap()}>
      <table className={css.table()} aria-label={label}>{children}</table>
    </div>
  );
}

/** `level` = úroveň nadpisu: 2 oddíl stránky, 3 jeho část. */
export function Section({ title, info, level = 3, children }) {
  return (
    <Uu5Elements.Grid rowGap={level === 2 ? 16 : 8}>
      <Uu5Elements.Text category="interface" segment="title" type={level === 2 ? "minor" : "micro"} elementAttrs={{ role: "heading", "aria-level": level }}>
        {title}
      </Uu5Elements.Text>
      {info && (
        <Uu5Elements.Text category="interface" segment="content" type="medium" colorScheme="building" significance="subdued">
          {info}
        </Uu5Elements.Text>
      )}
      {children}
    </Uu5Elements.Grid>
  );
}

/** „1 noc“ / „3 noci“ / „7 nocí“ (tvary `form.nights`, stejné jako u rezervačního formuláře). */
export function Nights({ count }) {
  const [language] = useLanguage();
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      {count} <Lsi lsi={lsi("form", "nights", UiApp.pluralCategory(count, language, PLURAL_FORMS))} />
    </span>
  );
}

/** Částka v Kč; haléře se ukážou, jen když nějaké jsou, ať sloupec vždy dá součet. */
export function Money({ value }) {
  return <Uu5Elements.Number value={value} currency="CZK" currencyFormat="symbol" maxDecimalDigits={Number.isInteger(value) ? 0 : 2} />;
}

/** `120` -> „120 %“ / "120%" podle jazyka. */
export function Percent({ value }) {
  const [language] = useLanguage();
  return new Intl.NumberFormat(language, { style: "percent" }).format(value / 100);
}

/** "MM-DD" -> den a měsíc v jazyce (rok je jen nosič, přestupný kvůli 29. 2.). */
export function formatMonthDay(monthDay, language) {
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`2028-${monthDay}T00:00:00Z`)).replace(/ /g, "\u00a0"); // „1. 7.“ se nezalomí
}
