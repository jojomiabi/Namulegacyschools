-- Namu Legacy Schools: final announcement visibility hardening
-- Run once in Supabase SQL Editor. No data is deleted.

-- Public visitors can only see published, non-expired announcements.
drop policy if exists "Public can read current announcements" on public.announcements;
create policy "Public can read current announcements"
on public.announcements for select
to anon, authenticated
using (
  lower(status) = 'published'
  and (expires_at is null or expires_at > now())
);

-- Keep admins fully in control of announcement records.
drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements"
on public.announcements for all
to authenticated
using (public.is_admin())
with check (public.is_admin());
