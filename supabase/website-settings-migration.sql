-- Namu Legacy CMS: Website Settings migration
-- Run once against an existing V8.4.x database.
-- This does NOT touch announcements, posts, events, gallery, enquiries or storage.

alter table public.website_settings
  add column if not exists tagline text,
  add column if not exists tiktok_url text;

-- Motto and Principal's Message were removed from this build (v8.4.5). If you ran an
-- earlier version of this migration that added `motto`, or your schema still has the
-- older `principal_message` column, both are now unused by the app. They're harmless
-- to leave in place, or you can drop them with:
--   alter table public.website_settings drop column if exists motto;
--   alter table public.website_settings drop column if exists principal_message;

