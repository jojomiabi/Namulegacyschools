-- Namu Legacy Schools Website CMS
-- Run this in Supabase SQL Editor.
-- Then create the first admin user in Supabase Authentication > Users.
-- Copy that user's UUID into admin_users.

create extension if not exists pgcrypto;

-- Site-wide announcements. Keep announcement content in Postgres; optional media would use Supabase Storage.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  priority text not null default 'normal' check (priority in ('normal','important','urgent')),
  status text not null default 'draft' check (status in ('draft','published')),
  publish_at timestamptz,
  expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_valid_window check (expires_at is null or publish_at is null or expires_at > publish_at)
);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Administrator',
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique not null,
  excerpt text,
  content text not null,
  featured_image text,
  category text not null default 'News',
  author text,
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_date date not null,
  event_time text,
  location text,
  image_url text,
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gallery (
  id uuid primary key default gen_random_uuid(),
  album text not null default 'General',
  title text,
  image_url text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.website_settings (
  id integer primary key default 1 check (id = 1),
  school_name text not null default 'Namu Legacy Schools',
  logo_url text,
  tagline text,
  phone text,
  email text,
  address text,
  facebook_url text,
  instagram_url text,
  tiktok_url text,
  youtube_url text,
  updated_at timestamptz not null default now()
);

insert into public.website_settings (id)
values (1)
on conflict (id) do nothing;

-- Helper function: is the signed-in user an admin?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid()
  );
$$;

alter table public.admin_users enable row level security;
alter table public.posts enable row level security;
alter table public.events enable row level security;
alter table public.gallery enable row level security;
alter table public.website_settings enable row level security;
alter table public.announcements enable row level security;

-- Public read access only to content intended for the public website.
-- Public may read only currently active announcements.
drop policy if exists "Public can read active announcements" on public.announcements;
create policy "Public can read active announcements"
on public.announcements for select
to anon, authenticated
using (
  status = 'published'
  and (publish_at is null or publish_at <= now())
  and (expires_at is null or expires_at > now())
);

drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements"
on public.announcements for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Public can read published posts" on public.posts;
create policy "Public can read published posts"
on public.posts for select
to anon, authenticated
using (status = 'published');

drop policy if exists "Admins manage posts" on public.posts;
create policy "Admins manage posts"
on public.posts for all
to authenticated
using (public.is_admin())
with check (public.is_admin());


drop policy if exists "Public can read published events" on public.events;
create policy "Public can read published events"
on public.events for select
to anon, authenticated
using (status = 'published');

drop policy if exists "Admins manage events" on public.events;
create policy "Admins manage events"
on public.events for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Public can read gallery" on public.gallery;
create policy "Public can read gallery"
on public.gallery for select
to anon, authenticated
using (true);

drop policy if exists "Admins manage gallery" on public.gallery;
create policy "Admins manage gallery"
on public.gallery for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Public can read settings" on public.website_settings;
create policy "Public can read settings"
on public.website_settings for select
to anon, authenticated
using (true);

drop policy if exists "Admins manage settings" on public.website_settings;
create policy "Admins manage settings"
on public.website_settings for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Admins read own admin record" on public.admin_users;
create policy "Admins read own admin record"
on public.admin_users for select
to authenticated
using (user_id = auth.uid());

-- Storage bucket `school-images` must be created in Supabase Storage dashboard.
-- This schema intentionally does not create or modify storage.buckets.


drop policy if exists "Public can view school images" on storage.objects;
create policy "Public can view school images"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'school-images');

drop policy if exists "Admins upload school images" on storage.objects;
create policy "Admins upload school images"
on storage.objects for insert
to authenticated
with check (bucket_id = 'school-images' and public.is_admin());

drop policy if exists "Admins update school images" on storage.objects;
create policy "Admins update school images"
on storage.objects for update
to authenticated
using (bucket_id = 'school-images' and public.is_admin())
with check (bucket_id = 'school-images' and public.is_admin());

drop policy if exists "Admins delete school images" on storage.objects;
create policy "Admins delete school images"
on storage.objects for delete
to authenticated
using (bucket_id = 'school-images' and public.is_admin());

-- Optional timestamp helper.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists posts_updated_at on public.posts;
create trigger posts_updated_at before update on public.posts
for each row execute function public.set_updated_at();


drop trigger if exists events_updated_at on public.events;
create trigger events_updated_at before update on public.events
for each row execute function public.set_updated_at();

drop trigger if exists announcements_updated_at on public.announcements;
create trigger announcements_updated_at before update on public.announcements
for each row execute function public.set_updated_at();

drop trigger if exists settings_updated_at on public.website_settings;
create trigger settings_updated_at before update on public.website_settings
for each row execute function public.set_updated_at();


-- Website enquiries: public visitors can submit, admins can read/manage.
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_type text not null default 'contact' check (enquiry_type in ('contact','admission')),
  name text not null,
  email text,
  phone text,
  subject text,
  message text not null,
  status text not null default 'new' check (status in ('new','read','replied','closed')),
  created_at timestamptz not null default now()
);

alter table public.enquiries enable row level security;

drop policy if exists "Anyone can submit website enquiries" on public.enquiries;
create policy "Anyone can submit website enquiries"
on public.enquiries for insert
to anon, authenticated
with check (true);

drop policy if exists "Admins manage website enquiries" on public.enquiries;
create policy "Admins manage website enquiries"
on public.enquiries for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Admin-only storage/database usage reporting.
drop policy if exists "Admins can inspect storage metadata" on storage.objects;
create policy "Admins can inspect storage metadata"
on storage.objects for select
to authenticated
using (bucket_id = 'school-images' and public.is_admin());

create or replace function public.get_database_size_bytes()
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorised';
  end if;
  return pg_database_size(current_database());
end;
$$;

revoke all on function public.get_database_size_bytes() from public;
grant execute on function public.get_database_size_bytes() to authenticated;
