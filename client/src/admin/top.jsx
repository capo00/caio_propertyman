import { Lsi, useLsi } from "uu5g05";
import Config from "../config/config.js";
import importLsi, { lsi } from "../lsi/import-lsi.js";

const { theme } = Config;

// Položky menu adminu. `href` bez `#` je routa, kterou `Top` prožene `setRoute` -- žádný
// reload stránky (caio-ui/src/caio-ui-app/top.jsx, withItemBehaviour).
const NAV = [
  { code: "reservations", href: "reservations" },
  { code: "reviews", href: "reviews" },
  { code: "ical", href: "ical" },
  { code: "pricing", href: "pricing" },
  { code: "settings", href: "settings" },
];

/**
 * Konfigurace horní lišty adminu.
 *
 * Přihlášeného uživatele, odhlášení i správu identit dodává `Top` sám přes
 * `displayIdentity` (caio-ui README, *Identita v liště*). Dřív si to lišta skládala z
 * `useSession()` jako další položku menu -- design-v2.md § 4 to popisuje jako dočasné
 * řešení do doby, než ten prop vznikne.
 *
 * `displayIdentity: {}`: role pro správu identit jsou v client.config.js (`identity.roleList`,
 * jen `authorities` -- admin propertymanu nemá vlastní role). Menu identity nabízí i Nastavení
 * (v modalu, se sekcí majitelky ze `SpaProvider settings`); totéž je routa `settings`.
 */
export function useAdminTop() {
  const propertyName = useLsi(importLsi, ["property", "name"]);
  return {
    // Logo vede všude na úvodní stránku webu, i z adminu. `/` leží mimo app base `/admin/`,
    // takže z něj `Top` (uu5 `withRouteLink`) nechá obyčejný odkaz a web se načte znovu.
    // `label` je přístupný název odkazu (název webu), bez bubliny -- jako na webu (app.jsx).
    logo: { imageSrc: Config.asset.logo, href: "/", label: propertyName },
    // Tmavá lišta jako na webu, ať je vidět, že je to tentýž dům; zbytek adminu je
    // ale čisté GDS bez display fontu (design-v2.md § 4). Hex, ne CSS proměnná -- viz app.jsx.
    cssBackground: theme.palette.light.forest,
    cssColor: theme.palette.light.onDark,
    children: <Lsi lsi={lsi("admin", "nav", "title")} />,
    menu: {
      itemList: [
        ...NAV.map((item) => ({
          href: item.href,
          children: <Lsi lsi={lsi("admin", "nav", item.code)} />,
          significance: "subdued",
          colorScheme: "building",
        })),
      ],
    },
    displayIdentity: {},
  };
}

export default useAdminTop;
