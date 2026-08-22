
function seoMeta(nameOrProperty, content, property=false){
  if(content==null || content==='') return;
  const attr=property?'property':'name';
  let el=document.querySelector(`meta[${attr}="${nameOrProperty}"]`);
  if(!el){ el=document.createElement('meta'); el.setAttribute(attr,nameOrProperty); document.head.appendChild(el); }
  el.setAttribute('content',content);
}
function seoCanonical(url){
  let el=document.querySelector('link[rel="canonical"]');
  if(!el){ el=document.createElement('link'); el.rel='canonical'; document.head.appendChild(el); }
  el.href=url;
}
function seoSchema(data){
  let el=document.getElementById('namu-page-schema');
  if(!el){ el=document.createElement('script'); el.id='namu-page-schema'; el.type='application/ld+json'; document.head.appendChild(el); }
  el.textContent=JSON.stringify(data);
}

document.addEventListener("DOMContentLoaded", async () => {
  // Apply the uploaded website logo to admin-side branding (sidebar + login screen),
  // which isn't covered by public-cms.js. Falls back to the bundled images/logo.webp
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
    const siteSettings = await (window.NamuWebsiteSettingsPromise || Promise.resolve(null));
    const schoolName = String(siteSettings?.school_name || document.querySelector('[data-setting="school_name"]')?.textContent || 'Namu Legacy Schools').trim();
    const postDescription = String(p.excerpt || p.content || '').replace(/\s+/g,' ').trim().slice(0,155);
    document.title = `${p.title} | ${schoolName}`;
    const canonical = new URL(`post.html?slug=${encodeURIComponent(p.slug)}`, location.origin).href;
    seoMeta('description', postDescription || `News and updates from ${schoolName} in Abuja.`);
    seoMeta('og:title', `${p.title} | ${schoolName}`, true);
    seoMeta('og:description', postDescription, true);
    seoMeta('og:url', canonical, true);
    seoMeta('twitter:title', `${p.title} | ${schoolName}`);
    seoMeta('twitter:description', postDescription);
    if(p.featured_image){ seoMeta('og:image', p.featured_image, true); seoMeta('twitter:image', p.featured_image); }
    seoCanonical(canonical);
    seoSchema({'@context':'https://schema.org','@type':'Article','headline':p.title,'description':postDescription,'datePublished':p.published_at,'author':p.author?{'@type':'Person','name':p.author}:{'@type':'Organization','name':schoolName},'publisher':{'@type':'EducationalOrganization','name':schoolName},'image':p.featured_image||undefined,'mainEntityOfPage':{'@type':'WebPage','@id':canonical}});
    const paragraphs = esc(p.content || "").split(/\n\s*\n/).map(x => `<p>${x.replace(/\n/g,"<br>")}</p>`).join("");
    root.innerHTML = `<div class="post-back"><a href="news.html" class="btn btn-outline">← Back to News</a></div>
      <div class="post-meta">${esc(NamuCMS.formatDate(p.published_at))} · ${esc(p.category || "News")}${p.author ? ` · ${esc(p.author)}` : ""}</div>
      <h1 class="post-title">${esc(p.title)}</h1>${p.featured_image ? `<img class="post-hero" src="${esc(p.featured_image)}" alt="${esc(p.title)}" loading="eager" decoding="async" fetchpriority="high">` : ""}
      <div class="post-content">${paragraphs}</div>`;
  }

  if (page === "event") {
    const id = new URLSearchParams(location.search).get("id");
    const el = document.getElementById("eventDetail");
    if (!id) { el.innerHTML = `<p class="empty">Event not found.</p>`; return; }
    const {data,error} = await NamuCMS.client.from("events").select("*").eq("id",id).eq("status","published").maybeSingle();
    if (error || !data) { el.innerHTML = `<p class="empty">This event could not be found.</p>`; return; }
    const esc = NamuCMS.escapeHtml;
    const siteSettings = await (window.NamuWebsiteSettingsPromise || Promise.resolve(null));
    const schoolName = String(siteSettings?.school_name || document.querySelector('[data-setting="school_name"]')?.textContent || 'Namu Legacy Schools').trim();
    const eventDescription = String(data.description || '').replace(/\s+/g,' ').trim().slice(0,155);
    document.title = `${data.title} | ${schoolName}`;
    const canonical = new URL(`event.html?id=${encodeURIComponent(data.id)}`, location.origin).href;
    seoMeta('description', eventDescription || `Event details from ${schoolName} in Abuja.`);
    seoMeta('og:title', `${data.title} | ${schoolName}`, true);
    seoMeta('og:description', eventDescription, true);
    seoMeta('og:url', canonical, true);
    seoMeta('twitter:title', `${data.title} | ${schoolName}`);
    seoMeta('twitter:description', eventDescription);
    if(data.image_url){ seoMeta('og:image', data.image_url, true); seoMeta('twitter:image', data.image_url); }
    seoCanonical(canonical);
    seoSchema({'@context':'https://schema.org','@type':'Event','name':data.title,'description':eventDescription,'startDate':data.event_date,'location':data.location?{'@type':'Place','name':data.location,'address':data.location}:{'@type':'Place','name':schoolName},'image':data.image_url||undefined,'organizer':{'@type':'EducationalOrganization','name':schoolName},'url':canonical});
    el.innerHTML = `<article class="card" style="max-width:900px;margin:auto">${data.image_url ? `<img src="${esc(data.image_url)}" alt="${esc(data.title)}" loading="eager" decoding="async" fetchpriority="high" style="width:100%;max-height:480px;object-fit:cover;border-radius:12px;margin-bottom:24px">` : ""}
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
