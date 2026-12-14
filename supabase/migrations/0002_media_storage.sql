-- =============================================================================
-- Bucket de mídia para uploads feitos no painel (imagem do prompt de som,
-- capa do vídeo, imagens de mini-gancho, etc).
--
-- Público para LEITURA (o player roda em qualquer site de terceiro e precisa
-- carregar essas imagens sem autenticação); só quem está logado no painel
-- pode enviar, trocar ou apagar.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vsl-media', 'vsl-media', true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vsl-media public read"          on storage.objects;
drop policy if exists "vsl-media authenticated insert" on storage.objects;
drop policy if exists "vsl-media authenticated update" on storage.objects;
drop policy if exists "vsl-media authenticated delete" on storage.objects;

create policy "vsl-media public read" on storage.objects
  for select using (bucket_id = 'vsl-media');

create policy "vsl-media authenticated insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'vsl-media');

create policy "vsl-media authenticated update" on storage.objects
  for update to authenticated using (bucket_id = 'vsl-media');

create policy "vsl-media authenticated delete" on storage.objects
  for delete to authenticated using (bucket_id = 'vsl-media');
