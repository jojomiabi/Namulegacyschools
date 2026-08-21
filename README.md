# Namu Legacy Schools — Website + Private Website CMS

This build keeps the public Namu Legacy Schools website separate from SchoolOS.

## Architecture

- Public website: static HTML/CSS/JS on GitHub Pages.
- Private CMS: `/admin/login.html`.
- Database/authentication: Supabase.
- Images: Supabase Storage bucket `school-images`.
- Public site reads only published content.
- Admin can create/edit/publish/delete posts, announcements, events and gallery images.
- Website settings can be updated without editing website code.
- Contact/admission enquiries are stored in a private admin inbox.
- Deleting CMS posts/gallery items also removes their associated Storage file where possible.
- Large uploaded photos are resized to max 1800px and JPEG-compressed before upload.

## Important setup

### 1. Create a NEW Supabase project

Do not reuse the SchoolOS database.

### 2. Run the SQL

Open Supabase SQL Editor and run:

`supabase/schema.sql`

### 3. Create the first admin account

In Supabase:
Authentication → Users → Add user

Create the administrator email/password.

Copy that user's UUID and run:

```sql
insert into public.admin_users (user_id, display_name)
values ('PASTE_AUTH_USER_UUID_HERE', 'School Administrator');
```

Do not put the service-role key anywhere in this website.

### 4. Add the public Supabase credentials

Edit:

`js/supabase-config.js`

Set:

```js
window.NAMU_SUPABASE_URL = "https://YOURPROJECT.supabase.co";
window.NAMU_SUPABASE_ANON_KEY = "YOUR_PUBLIC_ANON_KEY";
```

Only the Supabase URL and public anon key belong here.

### 5. Test locally

Use a local static server rather than opening files directly.

Example:

```bash
npx serve .
```

Then open:

`/admin/login.html`

### 6. Deploy

Push the folder to GitHub Pages.

Admin URL:

`https://YOUR-GITHUB-USERNAME.github.io/Namulegacyschools/admin/login.html`

The admin link is intentionally not placed in the public navigation.

## What the administrator can manage

- News / posts
- Announcements
- Events
- Gallery images
- Basic website settings

## Security

The admin pages are not secure merely because their URL is hidden. Supabase Auth and Row Level Security are the actual protection.

Public users can read published website content. Only users listed in `admin_users` can modify CMS data.

## Current content

The original static content remains as a fallback. Once Supabase is configured and there is published CMS content, the News and Gallery containers on the corresponding pages are replaced by live CMS content.

Before launch, replace remaining placeholder school information such as the `.example` email, real social links and placeholder gallery imagery.

## Storage and database monitoring

The admin dashboard calculates media usage from Supabase Storage object metadata and database size through an admin-only RPC. The dashboard currently displays 1 GB media storage and 500 MB database as reference values. **Verify the exact current Supabase plan limits at deployment**, because provider limits can change.

The dashboard warns at 80% media usage and gives a critical warning at 90%. Uploaded images are resized/compressed, and deleting CMS posts/gallery items also removes their associated Storage file where possible.

## Enquiries

Public contact/admission forms write to `enquiries`. Visitors can submit but cannot read submissions. Only authorised admins can view, mark as read, and delete enquiries. The admin inbox is at `/admin/enquiries.html`.

## Recommended next improvements

- Rich text editor for posts
- Image picker directly from the CMS for featured images/events
- Draft preview
- Scheduled publishing
- Delete/restore bin
- Multiple admin accounts
- Activity/audit log
- Contact/admissions form delivery


## Admin UI improvements

- Tablet/mobile sidebar uses a robust open/close interaction.
- View actions open a clean responsive modal for posts, announcements, events, gallery items and enquiries.
- Enquiry details provide direct email (`mailto:`) and phone actions. This opens the administrator's configured mail app; the website does not need to store an email password or SMTP credential.
- For sending email without opening a mail app, a future server-side email provider can be connected through a secure backend/API.

## Enquiry contact details

The public Contact and Admissions forms map their actual field names into the `enquiries` table, including visitor/parent name, phone, email, subject and message. The admin Enquiries view exposes the full details and provides direct Email and Call actions. Email uses the administrator's mail client via `mailto:`; no mailbox password is stored by the website.


## Enquiry handling fix
Contact submissions now explicitly map name, phone, email, subject and message. Admission submissions preserve parent contact details plus child, DOB, class, session and the additional message in the enquiry record. The admin View modal renders the complete multiline submission and provides Email/Call actions.


## Reliability / deployment

The Supabase browser client is bundled into the site during the Vercel build from a pinned npm dependency (`@supabase/supabase-js` 2.114.0). The public/admin HTML pages do not depend on a runtime Supabase CDN.

Run `npm install` then `npm run build` locally if you want to verify the bundle before deployment. Vercel runs the same build automatically.

The `school-images` Storage bucket must be created in Supabase Storage as documented; the SQL schema intentionally does not create `storage.buckets`.


## Deployment reliability

The Supabase browser SDK is bundled into `js/vendor/supabase.js` during the Vercel build. The deployed website does not load the Supabase SDK from a third-party CDN at runtime. The build uses the official `@supabase/supabase-js` package (2.112.3).


## v6 public CMS test fix
Public content queries now surface Supabase errors in the browser console and, when `?cmsdebug=1` is added to a public URL, in a temporary diagnostic panel. Posts, announcements, events and gallery sections fail independently instead of silently disappearing.


## v7 fixes
- Public News and Gallery are CMS-only; all hard-coded cards/placeholders were removed.
- Rebuilt public-cms.js with real newlines; the v6 version had literal `\\n` characters and did not execute correctly.
- Removed inline JavaScript and added a strict CSP with no `unsafe-eval`.
- Added both id and name to every form control.
- Added security headers.


## v8 fixes
- Removed CSP-blocked inline onclick handlers from admin action buttons and media picker; actions now use delegated event listeners.
- Fixed announcement save to persist button_text and button_url.
- Added visible homepage announcement banner styling.


## v8.5 final CMS pass
- Announcement publishing uses one authoritative public query and a hardened RLS policy.
- Draft announcements never appear publicly; expired announcements never appear publicly.
- Publishing always gets a published_at timestamp; returning an announcement to draft clears it.
- Added announcement preview and validation.
- Renamed Website Settings to School Information and wired school contact/social identity fields into the public site.
- Added `supabase/final-announcement.sql` for the one-time announcement RLS hardening.
