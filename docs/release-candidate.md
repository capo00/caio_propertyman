# Release candidate

## Přidáno
- Admin: optimistický zámek přes `sys.rev` (caio-server 0.10). Úprava rezervace, recenze a kalendáře, změna stavu rezervace i ruční e-mail s úpravou platby posílají revizi, kterou formulář / modál načetl; když záznam mezitím uložil někdo jiný, server nic nezapíše a vrátí 409 `…/revMismatch` s textem „Záznam mezitím upravil někdo jiný. Zavřete formulář a otevřete ho znovu.“ (všechny jazyky). Bez revize se zapíše bez kontroly jako dřív.
- Admin: nová stránka Ceník (`/admin/pricing`). Cena libovolného termínu po nocích (i v minulosti nebo mimo pravidla webu, s upozorněním) a pravidla výpočtu s čísly. Jen po přihlášení (`price/rules`, `price/breakdown`).
- Profil `operatives`: celá správa (rezervace, faktury, recenze, kalendáře, ceník) a z Nastavení jen údaje roubenky. Nevidí a nesmí identity a role ani záložky Pošta a Registrace. Přiděluje ho `authorities` ve správě identit.

## Opraveno
-

## Breaking
-
