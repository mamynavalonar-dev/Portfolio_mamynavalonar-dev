-- Lecture publique par URL. Les imports utilisent une URL signée côté serveur
-- après contrôle de l'administrateur. Aucun droit d'écriture anonyme ajouté.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('montages', 'montages', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-matroska', 'video/x-m4v'])
on conflict (id) do nothing;
