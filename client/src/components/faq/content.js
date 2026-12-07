// Časté dotazy. Tvar drží budoucí entitu `faq` (design.md § 6).
//
// Otázky a odpovědi jsou v client/src/lsi/<lang>.json pod "faq.<code>".
//
// Storno podmínky potvrdil vlastník 2026-10-10 (server/server.config.js `reservation.cancellationPolicy`, odpověď
// „cancellation“ je musí opakovat). TODO OBSAH: odpověď o záloze musí potvrdit vlastník — jsou to
// závazné údaje, ne marketingový text. Zbytek odpovídá inzerátu na e-chalupy.cz
// (topení, parkování, úschova kol). Pes jen po domluvě a schválení (vlastník 2026-11-19, dřív zákaz).
// Televize ve 3. ložnici, starší, HDMI + USB, bez antény (vlastník 2026-12-07).

export default [
  { code: "checkInOut", order: 10 },
  { code: "howToBook", order: 20 },
  { code: "cancellation", order: 30 },
  { code: "winter", order: 40 },
  { code: "bikes", order: 50 },
  { code: "tv", order: 55 },
  { code: "pets", order: 60 },
];
