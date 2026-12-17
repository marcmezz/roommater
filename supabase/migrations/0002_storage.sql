-- =====================================================================
-- Roommater — Storage per le foto
--   avatars/<id utente>/...      → foto profilo (le carica solo il proprietario)
--   house-photos/<id casa>/...   → foto della casa (le caricano solo i coinquilini)
-- I bucket sono pubblici in lettura: le foto si mostrano nelle card via URL.
-- =====================================================================

insert into storage.buckets (id, name, public) values
  ('avatars', 'avatars', true),
  ('house-photos', 'house-photos', true)
on conflict (id) do nothing;

-- ---------- Avatar: ognuno gestisce solo la propria cartella ----------
create policy "avatar: carico nella mia cartella" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatar: aggiorno i miei file" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatar: elimino i miei file" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Foto casa: solo i coinquilini di quella casa ----------
create policy "casa: i coinquilini caricano le foto" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'house-photos' and public.is_house_member(((storage.foldername(name))[1])::uuid));

create policy "casa: i coinquilini aggiornano le foto" on storage.objects
  for update to authenticated
  using (bucket_id = 'house-photos' and public.is_house_member(((storage.foldername(name))[1])::uuid));

create policy "casa: i coinquilini eliminano le foto" on storage.objects
  for delete to authenticated
  using (bucket_id = 'house-photos' and public.is_house_member(((storage.foldername(name))[1])::uuid));
