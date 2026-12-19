-- =====================================================================
-- Roommater — Il voto della casa
--
-- Ogni coinquilino iscritto vota (Busso! / Passo) per conto suo. Il match
-- scatta quando il cercatore ha bussato E la casa è d'accordo secondo la
-- sua regola:
--   any       basta uno (come prima: le case esistenti restano così)
--   majority  più della metà dei coinquilini iscritti
--   all       tutti i coinquilini iscritti
--
-- Contano solo i coinquilini nell'app. Se qualcuno esce dalla casa, o
-- l'admin cambia regola, i voti già dati vengono ricontati.
-- Si può rilanciare senza errori.
-- =====================================================================

alter table public.houses
  add column if not exists vote_rule text not null default 'any';

alter table public.houses drop constraint if exists houses_vote_rule_check;
alter table public.houses
  add constraint houses_vote_rule_check check (vote_rule in ('any', 'majority', 'all'));

-- La regola di voto la cambia solo l'admin (gli altri campi della casa li
-- possono modificare tutti i coinquilini, come prima)
create or replace function public.check_vote_rule_admin()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.vote_rule is distinct from old.vote_rule
     and auth.uid() is not null
     and not public.is_house_admin(new.id) then
    raise exception 'only_admin_vote_rule' using errcode = 'insufficient_privilege',
      hint = 'Solo l''admin della casa può cambiare come si vota';
  end if;
  return new;
end $$;

drop trigger if exists houses_vote_rule_admin on public.houses;
create trigger houses_vote_rule_admin
  before update of vote_rule on public.houses
  for each row execute function public.check_vote_rule_admin();

-- La casa è d'accordo su questo cercatore?
create or replace function public.house_approves(p_house uuid, p_seeker uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_rule text;
  v_members int;
  v_likes int;
begin
  select vote_rule into v_rule from public.houses where id = p_house;
  if v_rule is null then return false; end if;

  select count(*) into v_members from public.house_members where house_id = p_house;
  if v_members = 0 then return false; end if;

  -- Contano solo i voti di chi vive ancora nella casa
  select count(distinct s.actor_profile_id) into v_likes
  from public.swipes s
  join public.house_members hm on hm.house_id = s.house_id and hm.profile_id = s.actor_profile_id
  where s.house_id = p_house and s.seeker_id = p_seeker
    and s.actor = 'house' and s.direction = 'like';

  return case v_rule
    when 'any' then v_likes >= 1
    when 'majority' then v_likes * 2 > v_members
    when 'all' then v_likes = v_members
  end;
end $$;

-- Crea il match se ci sono tutte le condizioni (non fa nulla altrimenti)
create or replace function public.try_match(p_house uuid, p_seeker uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_house::text || p_seeker::text));

  if public.is_blocked(p_house, p_seeker) then return; end if;

  if exists (
    select 1 from public.swipes s
    where s.house_id = p_house and s.seeker_id = p_seeker
      and s.actor = 'seeker' and s.direction = 'like'
  ) and public.house_approves(p_house, p_seeker) then
    insert into public.matches (house_id, seeker_id) values (p_house, p_seeker)
    on conflict (house_id, seeker_id) do nothing;
  end if;
end $$;

revoke execute on function public.try_match(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.house_approves(uuid, uuid) from public, anon;
grant execute on function public.house_approves(uuid, uuid) to authenticated;

-- Ogni Busso!: si prova a fare il match
create or replace function public.handle_swipe()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direction = 'like' then
    perform public.try_match(new.house_id, new.seeker_id);
  end if;
  return new;
end $$;

-- Ricontano tutti i cercatori che hanno bussato a questa casa e non hanno ancora il match
create or replace function public.recount_house(p_house uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select s.seeker_id from public.swipes s
    where s.house_id = p_house and s.actor = 'seeker' and s.direction = 'like'
      and not exists (select 1 from public.matches m where m.house_id = p_house and m.seeker_id = s.seeker_id)
  loop
    perform public.try_match(p_house, r.seeker_id);
  end loop;
end $$;

revoke execute on function public.recount_house(uuid) from public, anon, authenticated;

-- L'admin cambia regola → si ricontano i voti
create or replace function public.after_vote_rule_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.recount_house(new.id);
  return null;
end $$;

drop trigger if exists houses_vote_rule_changed on public.houses;
create trigger houses_vote_rule_changed
  after update of vote_rule on public.houses
  for each row when (old.vote_rule is distinct from new.vote_rule)
  execute function public.after_vote_rule_change();

-- Qualcuno esce dalla casa → nuovo admin se serve, casa eliminata se vuota,
-- e si ricontano i voti (ora servono meno sì)
create or replace function public.after_member_left()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.house_members where house_id = old.house_id) then
    delete from public.houses where id = old.house_id;
    return null;
  end if;

  if not exists (select 1 from public.house_members where house_id = old.house_id and is_admin) then
    update public.house_members set is_admin = true
    where (house_id, profile_id) = (
      select house_id, profile_id from public.house_members
      where house_id = old.house_id order by joined_at, profile_id limit 1);
  end if;

  perform public.recount_house(old.house_id);
  return null;
end $$;
