document.addEventListener("DOMContentLoaded", async () => {
  // Apply the uploaded website logo to admin-side branding (sidebar + login screen),
  // which isn't covered by public-cms.js. Falls back to the bundled images/logo.png
  // when no logo has been uploaded yet.
  const brandTargets = document.querySelectorAll(".admin-brand img, .login-brand img, .login-logo img");
  if (brandTargets.length && window.NamuCMS && NamuCMS.configured) {
    NamuCMS.client.from("website_settings").select("logo_url").eq("id", 1).maybeSingle()
      .then(({ data }) => {
        if (data?.logo_url) brandTargets.forEach(el => { el.src = data.logo_url; });
      })
      .catch(() => {});
  }

  const page = document.body.dataset.page;

  if (page === "post") {
    const root = document.getElementById("postRoot");
    const slug = new URLSearchParams(location.search).get("slug");
    const esc = NamuCMS.escapeHtml;
    if (!slug) { root.innerHTML = `<div class="post-error"><h1>Post not found</h1><p>No post was selected.</p><a class="btn btn-primary" href="news.html">Back to News</a></div>`; return; }
    if (!NamuCMS.configured) { root.innerHTML = `<div class="post-error"><h1>News unavailable</h1><p>The website content service is not connected.</p></div>`; return; }
    const {data:p,error} = await NamuCMS.client.from("posts").select("id,title,slug,excerpt,content,featured_image,category,author,published_at").eq("slug",slug).eq("status","published").maybeSingle();
    if (error || !p) { root.innerHTML = `<div class="post-error"><h1>Post not found</h1><p>This post may have been removed or is no longer published.</p><a class="btn btn-primary" href="news.html">Back to News</a></div>`; return; }
    document.title = `${p.title} | Namu Legacy Schools`;
    const paragraphs = esc(p.content || "").split(/\n\s*\n/).map(x => `<p>${x.replace(/\n/g,"<br>")}</p>`).join("");
    root.innerHTML = `<div class="post-back"><a href="news.html" class="btn btn-outline">← Back to News</a></div>
      <div class="post-meta">${esc(NamuCMS.formatDate(p.published_at))} · ${esc(p.category || "News")}${p.author ? ` · ${esc(p.author)}` : ""}</div>
      <h1 class="post-title">${esc(p.title)}</h1>${p.featured_image ? `<img class="post-hero" src="${esc(p.featured_image)}" alt="${esc(p.title)}">` : ""}
      <div class="post-content">${paragraphs}</div>`;
  }

  if (page === "event") {
    const id = new URLSearchParams(location.search).get("id");
    const el = document.getElementById("eventDetail");
    if (!id) { el.innerHTML = `<p class="empty">Event not found.</p>`; return; }
    const {data,error} = await NamuCMS.client.from("events").select("*").eq("id",id).eq("status","published").maybeSingle();
    if (error || !data) { el.innerHTML = `<p class="empty">This event could not be found.</p>`; return; }
    const esc = NamuCMS.escapeHtml;
    el.innerHTML = `<article class="card" style="max-width:900px;margin:auto">${data.image_url ? `<img src="${esc(data.image_url)}" alt="${esc(data.title)}" style="width:100%;max-height:480px;object-fit:cover;border-radius:12px;margin-bottom:24px">` : ""}
      <span class="ribbon">${esc(NamuCMS.formatDate(data.event_date))}</span><h1>${esc(data.title)}</h1>
      <p><strong>${esc(data.event_time || "")}</strong>${data.location ? ` · ${esc(data.location)}` : ""}</p>
      <div style="white-space:pre-wrap;line-height:1.75">${esc(data.description || "No description provided.")}</div>
      <a href="events.html" class="btn btn-outline" style="margin-top:24px">Back to Events</a></article>`;
  }

  if (page === "admin-login") {
    const message = document.getElementById("message");
    const show = (text,error=false) => { message.hidden=false; message.textContent=text; message.className="notice"+(error?" error":""); };
    if (!NamuCMS.configured) { show("CMS is not configured yet.",true); return; }
    NamuCMS.currentAdmin().then(admin => { if (admin) location.href="index.html"; });
    document.getElementById("loginForm").addEventListener("submit", async e => {
      e.preventDefault();
      const restore = NamuCMS.setButtonBusy(e.submitter || e.target.querySelector('button[type="submit"]'), "Signing in…");
      show("Signing in...");
      try {
        const {error} = await NamuCMS.client.auth.signInWithPassword({email:document.getElementById("email").value.trim(),password:document.getElementById("password").value});
        if (error) { show(error.message,true); return; }
        const admin = await NamuCMS.currentAdmin();
        if (!admin) { await NamuCMS.client.auth.signOut(); show("This account is not authorised as a website administrator.",true); return; }
        location.href="index.html";
      } finally { restore(); }
    });
  }

  if (window.NamuAdmin) {
    const map = {index:"dashboard",posts:"postsPage",events:"eventsPage",announcements:"announcementsPage",gallery:"galleryPage",enquiries:"enquiriesPage",settings:"settingsPage",media:"mediaPage"};
    const method = map[document.body.dataset.adminPage];
    if (method && typeof NamuAdmin[method] === "function") NamuAdmin[method]();
  }
});
