-- =====================================================================
-- Roommater — Notifiche push
--
-- Ogni telefono/browser che attiva le notifiche registra qui la sua
-- "iscrizione" (endpoint + chiavi). La Edge Function notify-match la usa
-- per mandare la push quando nasce un match.
-- =====================================================================

create table public.push_subscriptions (
  endpoint    text primary key check (endpoint like 'https://%'),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;

-- Ognuno vede e cancella solo i propri dispositivi. Si salvano solo con la
-- funzione qui sotto (così un telefono condiviso passa al nuovo utente).
create policy "vedo i miei dispositivi" on public.push_subscriptions
  for select to authenticated using (profile_id = auth.uid());

create policy "rimuovo i miei dispositivi" on public.push_subscriptions
  for delete to authenticated using (profile_id = auth.uid());

create or replace function public.save_push_subscription(
  p_endpoint   text,
  p_p256dh     text,
  p_auth       text,
  p_user_agent text default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  insert into public.push_subscriptions (endpoint, profile_id, p256dh, auth, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set profile_id = excluded.profile_id,
        p256dh     = excluded.p256dh,
        auth       = excluded.auth,
        user_agent = excluded.user_agent,
        created_at = now();
end $$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
