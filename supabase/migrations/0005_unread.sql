-- =====================================================================
-- Roommater — Match e messaggi non letti
--
-- Per ogni match e ogni persona salviamo quando ha aperto la chat l'ultima
-- volta. Un match è "non letto" per me se:
--   - è nuovo e non ho mai aperto la chat (né scritto nulla), oppure
--   - c'è un messaggio di qualcun altro arrivato dopo la mia ultima lettura.
-- =====================================================================

create table public.match_reads (
  match_id      uuid not null references public.matches (id) on delete cascade,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (match_id, profile_id)
);

alter table public.match_reads enable row level security;

create policy "vedo le mie letture" on public.match_reads
  for select to authenticated using (profile_id = auth.uid());

create policy "segno come letto un mio match" on public.match_reads
  for insert to authenticated
  with check (profile_id = auth.uid() and public.is_match_participant(match_id));

create policy "aggiorno le mie letture" on public.match_reads
  for update to authenticated
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid() and public.is_match_participant(match_id));

-- I match non letti dell'utente loggato (le regole RLS limitano già ai suoi match)
create or replace function public.my_unread_matches()
returns setof uuid
language sql stable set search_path = public as $$
  select m.id
  from public.matches m
  left join public.match_reads r
    on r.match_id = m.id and r.profile_id = auth.uid()
  where
    (
      r.last_read_at is null
      and not exists (
        select 1 from public.messages x
        where x.match_id = m.id and x.sender_id = auth.uid()
      )
    )
    or exists (
      select 1 from public.messages x
      where x.match_id = m.id
        and x.sender_id <> auth.uid()
        and (r.last_read_at is null or x.created_at > r.last_read_at)
    );
$$;

revoke execute on function public.my_unread_matches() from public, anon;
grant execute on function public.my_unread_matches() to authenticated;
