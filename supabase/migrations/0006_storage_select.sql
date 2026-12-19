-- =====================================================================
-- Roommater — Permesso di lettura sullo Storage per poter cancellare
--
-- Per cancellare un file con remove() Supabase richiede SIA il permesso
-- DELETE SIA il permesso SELECT su storage.objects. Le regole del file
-- 0002 davano solo il primo: le foto sostituite o tolte non venivano
-- cancellate davvero. Qui aggiungiamo SELECT, con gli stessi limiti:
--   avatars/<id utente>/...    → solo il proprietario
--   house-photos/<id casa>/... → solo i coinquilini di quella casa
-- (Le foto restano visibili a tutti tramite URL pubblico, come prima.)
-- =====================================================================

create policy "avatar: leggo i miei file" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "casa: i coinquilini leggono le foto" on storage.objects
  for select to authenticated
  using (bucket_id = 'house-photos' and public.is_house_member(((storage.foldername(name))[1])::uuid));
