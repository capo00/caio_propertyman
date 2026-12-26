// Profily appky, společné serveru (`auth` use casů) a klientovi (guard rout, odkaz do adminu).
//
//   authorities  může všechno. Jméno je dané stackem: správa identit a `sys/settings/*`
//                caio-serveru ho chtějí natvrdo.
//   operatives   provoz roubenky: rezervace, faktury, recenze, kalendáře, ceník a z Nastavení jen
//                údaje roubenky. NE identity a role, NE odchozí pošta a registrace -- kdo změní
//                SMTP, přečte si odkaz na obnovu hesla a převezme účet s `authorities`.

export const AUTHORITIES = "authorities";
export const OPERATIVES = "operatives";

/** Kdo smí do administrace. */
export const MANAGER_PROFILE_LIST = [AUTHORITIES, OPERATIVES];
