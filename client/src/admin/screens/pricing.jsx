import { createVisualComponent, Lsi } from "uu5g05";
import Uu5Elements from "uu5g05-elements";
import Config from "../../config/config.js";
import { lsi } from "../../lsi/import-lsi.js";
import PriceBreakdown from "../components/pricing/breakdown.jsx";
import PriceRules from "../components/pricing/rules.jsx";

// Ceník pro majitelku: nahoře cena zadaného termínu po nocích, pod ní pravidla. Jen ke čtení
// (ceny se mění v server/server.config.js).

const Pricing = createVisualComponent({
  uu5Tag: Config.TAG + "AdminPricing",

  render() {
    return (
      <Uu5Elements.Grid rowGap={24} templateColumns="minmax(0, 720px)">
        <Uu5Elements.Text category="interface" segment="title" type="major" elementAttrs={{ role: "heading", "aria-level": 1 }}>
          <Lsi lsi={lsi("admin", "pricing", "heading")} />
        </Uu5Elements.Text>
        <PriceBreakdown />
        <PriceRules />
      </Uu5Elements.Grid>
    );
  },
});

export default Pricing;
