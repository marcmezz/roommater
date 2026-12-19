-- =====================================================================
-- Roommater — Solo maggiorenni
--
-- L'app controlla già la data di nascita, ma la regola vale anche se
-- qualcuno parla direttamente con il database. Si controlla solo quando
-- la data cambia (i profili esistenti continuano a funzionare).
-- Si può rilanciare senza errori.
-- =====================================================================

create or replace function public.check_adult()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.birth_date is not null
     and (tg_op = 'INSERT' or new.birth_date is distinct from old.birth_date)
     and new.birth_date > (current_date - interval '18 years')::date then
    raise exception 'underage' using errcode = 'check_violation',
      hint = 'Roommater è riservato ai maggiorenni';
  end if;
  return new;
end $$;

drop trigger if exists profiles_check_adult on public.profiles;
create trigger profiles_check_adult
  before insert or update on public.profiles
  for each row execute function public.check_adult();
