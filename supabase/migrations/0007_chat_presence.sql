-- =====================================================================
-- Roommater — "Sono dentro la chat"
--
-- Mentre una chat è aperta, l'app imposta active_until = adesso + 30 secondi
-- (e lo rinnova ogni 15). Quando esci dalla chat o metti l'app in background
-- lo azzera. La funzione delle notifiche salta solo chi ha active_until nel
-- futuro: appena esci, le notifiche ripartono subito.
-- Se il telefono si spegne di colpo, al massimo dopo 30 secondi scade da solo.
-- =====================================================================

alter table public.match_reads add column active_until timestamptz;
