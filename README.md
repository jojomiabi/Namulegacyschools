# Namu Legacy Schools — Website CMS
## V8.4.14 — SEO & Performance

A production-oriented static school website and CMS for **Namu Legacy Schools**.  
The public website is static HTML/CSS/JS, while Supabase provides authentication, database content, storage, and Row Level Security.

---

## 1. Current scope

### Public website
- Home
- About
- Admissions
- News
- Events
- Gallery
- Contact
- Dynamic school branding from Website Settings
- Site-wide announcement ticker
- CMS-powered News, Events, and Gallery
- Contact and admission enquiry forms
- Google Maps address driven from the configured school address

### Admin CMS
- Secure Supabase authentication
- Dashboard
- News / Posts
- Events
- Gallery
- Announcements
- Enquiries
- Website Settings
- Media Library

### Website Settings

The current settings scope is intentionally limited to:

**School Identity**
- School name
- Logo
- Tagline

**Contact & Location**
- Address
- Phone
- Email
- Google Maps uses the configured address

**Social Media**
- Facebook
- Instagram
- TikTok
- YouTube

Motto and Principal's Message are not part of the current application.

---

## 2. Architecture

```text
Public HTML/CSS/JS
        |
        +---- Supabase browser client
        |
        +---- Website Settings
        +---- Announcements
        +---- Posts / News
        +---- Events
        +---- Gallery
        +---- Enquiries
        |
        +---- Supabase Storage: school-images
```

### Single source of truth

Structural school information is read from:

`public.website_settings`

This controls the public website's:
- school name
- tagline
- logo
- address
- phone
- email
- social links

The public HTML still contains sensible fallback content so the site remains readable if the CMS is temporarily unavailable.

---

## 3. Supabase setup

### Create the project

Use the Supabase project assigned to this deployment. Do not reuse an unrelated SchoolOS database.

### Run the schema

In Supabase:

**SQL Editor → New query**

Run:

`supabase/schema.sql`

The schema creates:
- `admin_users`
- `website_settings`
- `announcements`
- `posts`
- `events`
- `gallery`
- `enquiries`
- required helper functions, triggers, and RLS policies

### Existing V8.4.x databases

If upgrading an existing database, run:

`supabase/website-settings-migration.sql`

This adds:
- `tagline`
- `tiktok_url`

If an older database still contains obsolete `motto` or `principal_message` columns, they are no longer used by the application and may be removed separately.

### First administrator

1. Supabase → Authentication → Users
2. Create the administrator account.
3. Copy the Auth user's UUID.
4. Run:

```sql
insert into public.admin_users (user_id, display_name)
values ('PASTE_AUTH_USER_UUID_HERE', 'School Administrator');
```

The account must exist in `auth.users` before it is inserted into `admin_users`.

### Storage

Create a **public** Supabase Storage bucket named:

`school-images`

The SQL schema intentionally does not create the bucket.

Storage policies allow:
- public image reads
- admin uploads
- admin updates
- admin deletes

---

## 4. Browser configuration

Edit:

`js/supabase-config.js`

Set:

```js
window.NAMU_SUPABASE_URL = "https://YOURPROJECT.supabase.co";
window.NAMU_SUPABASE_ANON_KEY = "YOUR_PUBLIC_ANON_KEY";
```

Only the public browser key belongs in this file.

**Never place a Supabase `service_role` key or any secret server credential in the website.**

The configured browser key is expected to be publicly visible. Security comes from Supabase Auth and Row Level Security.

---

## 5. Build process

The project uses:

- Node.js 20+
- `@supabase/supabase-js`
- `esbuild`

Install dependencies:

```bash
npm install
```

Build:

```bash
npm run build
```

The build script creates:

```text
js/vendor/supabase.js
```

The HTML files intentionally load this local bundled browser client instead of loading Supabase from a CDN.

### Important deployment rule

**Do not package/deploy an unbuilt source ZIP as the final production artifact.**

Before deploying, confirm:

```text
js/vendor/supabase.js
```

exists in the final output.

The uploaded audited source package may not contain that generated file until `npm run build` has been executed.

---

## 6. Local testing

Do not normally open the HTML files with `file://`.

Use a local static server.

For example:

```bash
npx serve .
```

Then test:

```text
/admin/login.html
```

Also test the public homepage and all public content pages.

---

## 7. Vercel deployment

The project is configured for Vercel.

`vercel.json` uses:

```text
buildCommand: npm run build
outputDirectory: .
```

Therefore Vercel installs dependencies and runs the build before serving the static website.

After deployment, verify that the deployed site can load:

```text
/js/vendor/supabase.js
```

### Recommended deployment test

After Vercel finishes:

1. Open the public homepage.
2. Open News.
3. Open Events.
4. Open Gallery.
5. Open Contact.
6. Open `/admin/login.html`.
7. Sign in.
8. Test Website Settings.
9. Test Media Library.
10. Test announcement publishing.
11. Submit a test enquiry.

---

## 8. Admin security

The admin URL is not security by obscurity.

Actual protection comes from:

```text
Supabase Auth
      +
admin_users
      +
is_admin()
      +
Row Level Security
```

Public users can read only content intended for the public site.

Only authenticated users present in `admin_users` can modify CMS data.

Admin routes also send:

```text
X-Robots-Tag: noindex, nofollow, noarchive
```

---

## 9. Media Library

The Media Library works with the existing:

`school-images`

Supabase Storage bucket.

It provides:
- visual media grid
- search
- filters
- image preview/details
- usage detection
- used/unused status
- individual deletion
- bulk deletion of unused media
- direct uploads
- refresh
- storage summary

The library cross-references stored files against current CMS references such as:
- Website Settings logo
- News featured images
- Event images
- Gallery images

Referenced images are protected from deletion in the interface.

### Important

Storage-path matching is preferable to relying on public URLs when extending the media-reference system in future features.

---

## 10. Website Settings

Website Settings is the central public-site configuration area.

### School Identity
- Name
- Logo
- Tagline

### Contact & Location
- Address
- Phone
- Email
- Google Maps location derived from the configured address

### Social Media
- Facebook
- Instagram
- TikTok
- YouTube

If a contact setting is empty, existing public fallback content is preserved rather than being hidden.

If a social URL is empty, that social link is hidden.

---

## 11. Announcements

Announcements are stored in PostgreSQL.

Each announcement supports:
- title
- message
- priority
- draft/published status
- scheduled publishing
- expiry
- creation/update timestamps

Priority:

```text
urgent
important
normal
```

The public website displays the highest-priority active announcement as a floating left-scrolling ticker.

Visitors can dismiss an announcement. Dismissal is remembered per announcement in browser storage.

Announcement content is escaped before being inserted into public HTML.

---

## 12. News, Events and Gallery

### News
Posts support:
- title
- slug
- excerpt
- content
- featured image
- category
- author
- draft/published status
- publication date

### Events
Events support:
- title
- description
- date
- time
- location
- image
- draft/published status

### Gallery
Gallery items support:
- album
- title
- image
- description
- created date

Public pages only expose content according to their configured RLS/publication rules.

---

## 13. Enquiries

The public Contact and Admissions forms write to:

`public.enquiries`

Supported enquiry types:
- contact
- admission

Visitors can submit enquiries but cannot read them.

Admins can:
- view
- mark as read
- mark as replied/closed
- delete
- use direct email/phone actions

The website does not store mailbox passwords or SMTP credentials.

---

## 14. SEO

V8.4.14 includes:

- page-specific `<title>`
- meta descriptions
- canonical URLs
- Open Graph metadata
- Twitter/X card metadata
- `EducationalOrganization` structured data
- `WebSite` structured data
- Article structured data for individual news posts
- Event structured data for individual events
- `robots.txt`
- `sitemap.xml`
- admin noindex directives
- page-specific social preview images where available

The public site currently uses:

`https://namulegacyschools.vercel.app`

as the canonical deployment domain.

### Before custom-domain launch

Replace the canonical domain in:
- `sitemap.xml`
- `robots.txt`
- structured-data logic if required

with the school's final domain.

---

## 15. Performance

Current performance work includes:
- optimized local logo WebP
- lazy loading of non-critical images
- asynchronous image decoding
- eager/high-priority loading for important above-the-fold images
- lazy Google Maps iframe
- local asset caching headers
- reduced CMS queries on pages that do not need particular content
- Google Fonts `display=swap`

The build avoids loading News, Events, and Gallery data on pages that do not use those sections.

---

## 16. Security and browser policy

The deployment uses a restrictive Content Security Policy.

Current baseline includes:
- `script-src 'self'`
- no `unsafe-eval`
- Supabase connection allow-list
- local images plus Supabase Storage
- Google Maps frame allowance
- Google Fonts allowance
- `object-src 'none'`
- `frame-ancestors 'self'`
- `form-action 'self'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`

Do not weaken the CSP to solve an unrelated application error without first identifying the actual source.

---

## 17. Project structure

```text
/
├── index.html
├── about.html
├── admissions.html
├── contact.html
├── news.html
├── post.html
├── events.html
├── event.html
├── gallery.html
├── robots.txt
├── sitemap.xml
├── vercel.json
├── build.mjs
├── package.json
│
├── admin/
│   ├── index.html
│   ├── login.html
│   ├── posts.html
│   ├── events.html
│   ├── announcements.html
│   ├── gallery.html
│   ├── media.html
│   ├── enquiries.html
│   └── settings.html
│
├── css/
├── js/
│   ├── main.js
│   ├── cms-client.js
│   ├── public-cms.js
│   ├── page-init.js
│   ├── admin.js
│   ├── enquiry-forms.js
│   └── supabase-config.js
│
├── images/
├── supabase/
│   ├── schema.sql
│   └── website-settings-migration.sql
│
└── README.md
```

`js/vendor/supabase.js` is a generated build artifact and is produced by `npm run build`.

---

## 18. Pre-launch checklist

### Supabase
- [ ] Correct Supabase project configured
- [ ] `schema.sql` executed
- [ ] Existing database migration executed if upgrading
- [ ] `school-images` bucket created and public
- [ ] First admin Auth user created
- [ ] User added to `admin_users`
- [ ] RLS policies verified
- [ ] Website Settings row exists
- [ ] `tagline` and `tiktok_url` exist

### Build
- [ ] `npm install`
- [ ] `npm run build`
- [ ] `js/vendor/supabase.js` exists
- [ ] No build errors

### Public site
- [ ] Home
- [ ] About
- [ ] Admissions
- [ ] Contact
- [ ] News
- [ ] Events
- [ ] Gallery
- [ ] Mobile layout
- [ ] Logo
- [ ] Contact details
- [ ] Social links
- [ ] Google Maps
- [ ] Announcement ticker

### CMS
- [ ] Login
- [ ] Dashboard
- [ ] Website Settings
- [ ] Logo upload
- [ ] Media Library
- [ ] News CRUD
- [ ] Events CRUD
- [ ] Gallery CRUD
- [ ] Announcements
- [ ] Enquiries

### SEO
- [ ] Correct production domain
- [ ] Sitemap accessible
- [ ] Robots accessible
- [ ] Canonicals verified
- [ ] Meta descriptions verified
- [ ] Open Graph preview verified
- [ ] Structured data validated
- [ ] Admin excluded from indexing

### Final deployment
- [ ] Deploy through Vercel
- [ ] Confirm `/js/vendor/supabase.js` returns HTTP 200
- [ ] Hard refresh public and admin pages
- [ ] Test CMS against production Supabase
- [ ] Submit sitemap to Google Search Console after launch

---

## 19. Current audit status

### Strong
- CMS architecture
- Supabase Auth/RLS
- Website Settings
- Announcement system
- Media Library
- SEO foundation
- Image performance
- Security headers
- Public fallback behavior

### Deployment requirement
The final production artifact must be built with:

```bash
npm install
npm run build
```

The generated:

```text
js/vendor/supabase.js
```

must be present before treating the ZIP/folder itself as the deployable artifact.

### Known documentation correction
This README supersedes older references to GitHub Pages and older Supabase SDK versions. The current deployment target is **Vercel**, and the package pins:

`@supabase/supabase-js` **2.112.3**

---

## 20. Version

**Namu Legacy Website CMS — V8.4.14**

Focus of this release:
- SEO improvements
- structured data
- sitemap/robots
- image optimization
- lazy loading
- caching
- reduced public CMS queries
- improved metadata
- deployment documentation

No additional CMS feature should be added to this release without a new version.
