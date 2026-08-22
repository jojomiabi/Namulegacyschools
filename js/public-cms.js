// Namu Legacy public website CMS integration.
document.addEventListener("DOMContentLoaded", async () => {
  if (!window.NamuCMS || !NamuCMS.configured) return;
  const esc = NamuCMS.escapeHtml;
  const client = NamuCMS.client;
  const now = Date.now();

  async function safeQuery(label, factory, fallback = []) {
    try {
      const result = await factory();
      if (result?.error) {
        console.error(`[Namu Public CMS] ${label}:`, result.error);
        showCmsDiagnostic(label, result.error);
        return fallback;
      }
      return result?.data ?? fallback;
    } catch (err) {
      console.error(`[Namu Public CMS] ${label}:`, err);
      showCmsDiagnostic(label, err);
      return fallback;
    }
  }

  function showCmsDiagnostic(label, err) {
    if (new URLSearchParams(location.search).get("cmsdebug") !== "1") return;
    let box = document.getElementById("cms-debug");
    if (!box) {
      box = document.createElement("div");
      box.id = "cms-debug";
      box.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#3b0b0b;color:#fff;padding:12px 14px;border-radius:10px;font:13px/1.4 monospace;max-height:35vh;overflow:auto";
      document.body.appendChild(box);
    }
    const row = document.createElement("div");
    row.textContent = `${label}: ${err?.message || err?.details || String(err)}`;
    box.appendChild(row);
  }


  function setMeta(nameOrProperty, content, property=false){
    if(content==null || content==='') return;
    const attr=property?'property':'name';
    let el=document.querySelector(`meta[${attr}="${nameOrProperty}"]`);
    if(!el){ el=document.createElement('meta'); el.setAttribute(attr,nameOrProperty); document.head.appendChild(el); }
    el.setAttribute('content',content);
  }

  function setCanonical(url){
    if(!url) return;
    let el=document.querySelector('link[rel="canonical"]');
    if(!el){ el=document.createElement('link'); el.rel='canonical'; document.head.appendChild(el); }
    el.href=url;
  }

  function updateSeoFromSettings(settings){
    const school=String(settings?.school_name||'Namu Legacy Schools').trim();
    const tagline=String(settings?.tagline||'Work and Worship').trim();
    const page=document.body.dataset.page || ({'/':'home','/index.html':'home','/about.html':'about','/admissions.html':'admissions','/contact.html':'contact','/events.html':'events','/gallery.html':'gallery','/news.html':'news'}[location.pathname] || '');
    if(page==='post' || page==='event' || !page) return;
    const titles={
      '':'%SCHOOL% — %TAGLINE% | Abuja',
      'home':'%SCHOOL% — %TAGLINE% | Abuja',
      'about':'About %SCHOOL% | Abuja',
      'admissions':'Admissions | %SCHOOL% Abuja',
      'contact':'Contact %SCHOOL% | Abuja',
      'events':'School Events | %SCHOOL% Abuja',
      'gallery':'School Gallery | %SCHOOL% Abuja',
      'news':'School News | %SCHOOL% Abuja'
    };
    const template=titles[page]||titles[''];
    document.title=template.replace(/%SCHOOL%/g,school).replace(/%TAGLINE%/g,tagline);
    const desc=document.querySelector('meta[name="description"]')?.content||`${school} in Abuja — school news, events, admissions and campus information.`;
    const finalDesc=desc.replace(/Namu Legacy Schools/g,school);
    setMeta('description',finalDesc);
    setMeta('og:title',document.title,true);
    setMeta('og:description',finalDesc,true);
    setMeta('og:site_name',school,true);
    const canonical=new URL(location.pathname === '/index.html' ? '/' : location.pathname,location.origin).href;
    setCanonical(canonical);
    setMeta('og:url',canonical,true);
    setMeta('twitter:title',document.title);
    setMeta('twitter:description',finalDesc);
    const schema=document.getElementById('namu-site-schema');
    if(schema){
      try{
        const data=JSON.parse(schema.textContent);
        const org=data?.['@graph']?.find(x=>x['@type']==='EducationalOrganization');
        const site=data?.['@graph']?.find(x=>x['@type']==='WebSite');
        if(org){ org.name=school; org.url=new URL('/',location.origin).href; if(settings.logo_url) org.logo=settings.logo_url; org.description=finalDesc; org.sameAs=[settings.facebook_url,settings.instagram_url,settings.tiktok_url,settings.youtube_url].filter(Boolean); }
        if(site){ site.name=school; site.url=new URL('/',location.origin).href; }
        schema.textContent=JSON.stringify(data);
      }catch{}
    }
  }

  async function loadAnnouncementBanner(){
    const items = await safeQuery("Announcements", () => client.from("announcements")
      .select("id,title,message,priority,publish_at,expires_at")
      .eq("status","published")
      .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("priority",{ascending:false})
      .order("publish_at",{ascending:false}));
    if(!items.length) return;
    const rank={urgent:3,important:2,normal:1};
    items.sort((a,b)=>(rank[b.priority||"normal"]-rank[a.priority||"normal"]) || (new Date(b.publish_at||0)-new Date(a.publish_at||0)));
    const a=items[0];
    const dismissed=localStorage.getItem(`namu-announcement-dismissed-${a.id}`)==="1";
    if(dismissed) return;
    const banner=document.createElement("aside");
    banner.className="namu-announcement";banner.dataset.priority=a.priority||"normal";banner.setAttribute("aria-label","School announcement");
    const icon=a.priority==="urgent"?"!":a.priority==="important"?"✦":"📢";
    banner.innerHTML=`<div class="namu-announcement__inner"><span class="namu-announcement__icon" aria-hidden="true">${icon}</span><div class="namu-announcement__copy"><span class="namu-announcement__badge">${esc(a.priority||"normal")}</span><strong class="namu-announcement__title">${esc(a.title)}</strong><span class="namu-announcement__message"><span class="namu-announcement__ticker">${esc(a.message)}</span></span></div><button class="namu-announcement__close" type="button" aria-label="Dismiss announcement">×</button></div>`;
    banner.querySelector(".namu-announcement__close").addEventListener("click",()=>{localStorage.setItem(`namu-announcement-dismissed-${a.id}`,"1");banner.remove();});
    document.body.prepend(banner);
    NamuCMS.initAnnouncementTicker(banner);
  }

  const announcementPromise = loadAnnouncementBanner();
  const settingsPromise = safeQuery("Website Settings", () => client.from("website_settings").select("*").eq("id",1).maybeSingle(), null);
  window.NamuWebsiteSettingsPromise = settingsPromise;
  await announcementPromise;

  function applyWebsiteSettings(settings){
    const textMap={school_name:"school_name",tagline:"tagline",phone:"phone",email:"email",address:"address"};
    Object.entries(textMap).forEach(([key,setting])=>{
      document.querySelectorAll(`[data-setting="${setting}"]`).forEach(el=>{
        const value=settings?.[setting];
        if(value==null||value==="") return;
        el.textContent=value;
      });
    });
    document.querySelectorAll('[data-setting="logo_url"]').forEach(el=>{
      // Previously this only ever set el.src when a logo_url existed, so
      // removing the logo in Website Settings never propagated here — the
      // <img> just kept whatever src was baked into the page's HTML. Now it
      // always reflects the current setting, falling back to the page's
      // built-in default logo when none is set.
      if(!el.dataset.defaultSrc) el.dataset.defaultSrc=el.getAttribute("src")||"";
      el.src=settings.logo_url||el.dataset.defaultSrc;
    });
    if(settings.logo_url){
      const favicon=document.querySelector('link[rel="icon"]');
      if(favicon) favicon.href=settings.logo_url;
    }
    const hrefMap={facebook_url:"facebook_url",instagram_url:"instagram_url",tiktok_url:"tiktok_url",youtube_url:"youtube_url"};
    Object.entries(hrefMap).forEach(([setting])=>{
      document.querySelectorAll(`[data-setting-href="${setting}"]`).forEach(el=>{
        const url=settings?.[setting];
        if(url){el.href=url;el.hidden=false;} else {el.hidden=true;}
      });
    });
    // Contact links: preserve the page's existing fallback text/visibility when a setting is empty.
    // Only override the href when an admin has actually provided a value.
    document.querySelectorAll('[data-setting-href="phone"]').forEach(el=>{
      const value=String(settings?.phone||"").trim();
      if(value) el.href=`tel:${value.replace(/[^+\d]/g,"")}`;
    });
    document.querySelectorAll('[data-setting-href="email"]').forEach(el=>{
      const value=String(settings?.email||"").trim();
      if(value) el.href=`mailto:${value}`;
    });
    document.querySelectorAll('[data-setting-title]').forEach(el=>{const key=el.dataset.settingTitle;if(settings[key])document.title=el.dataset.settingTitlePrefix?`${settings[key]} | ${settings.school_name||""}`:settings[key];});
    // Campus map (e.g. the Contact page iframe): rebuild the embed URL from whichever
    // setting it points to (usually "address") so it stays in sync with Website Settings.
    document.querySelectorAll('[data-setting-map]').forEach(el=>{
      const key=el.dataset.settingMap;
      const value=String(settings?.[key]||"").trim();
      if(value) el.src=`https://www.google.com/maps?q=${encodeURIComponent(value)}&output=embed`;
    });
  }

  const renderPost = p => `<article class="news-card">
    <div class="news-thumb">${p.featured_image ? `<img src="${esc(p.featured_image)}" alt="${esc(p.title)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover">` : "Namu Legacy"}</div>
    <div class="news-body">
      <div class="news-date">${esc(NamuCMS.formatDate(p.published_at))} · ${esc(p.category || "News")}</div>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.excerpt || String(p.content || "").slice(0,180))}</p>
      <a href="post.html?slug=${encodeURIComponent(p.slug)}" class="btn btn-outline" style="padding:8px 18px;font-size:.85rem;margin-top:10px">Read Full Post</a>
    </div>
  </article>`;

  const news = document.querySelector("[data-cms-news]");
  const homeNews = document.querySelector("[data-cms-home-news]");
  if (news || homeNews) {
    const posts = await safeQuery("Posts", () => client.from("posts")
      .select("id,title,slug,excerpt,content,featured_image,category,author,published_at")
      .eq("status","published").order("published_at",{ascending:false}));
    if (news) news.innerHTML = posts.length ? posts.map(renderPost).join("") : `<div class="empty">No published news yet.</div>`;
    if (homeNews) homeNews.innerHTML = posts.length ? posts.slice(0,3).map(renderPost).join("") : `<div class="empty">No published news yet.</div>`;
  }

  const homeEvents = document.querySelector("[data-cms-home-events]");
  const eventList = document.querySelector("[data-cms-events]");
  if (homeEvents || eventList) {
    const events = await safeQuery("Events", () => client.from("events")
      .select("id,title,description,event_date,event_time,location,image_url,status")
      .eq("status","published").order("event_date",{ascending:true}));
    const upcoming = events.filter(e => e.event_date && new Date(`${e.event_date}T23:59:59`).getTime() >= now);
    const eventCard = e => {
      const d = new Date(`${e.event_date}T12:00:00`);
      return `<article class="card cms-event-card">
        ${e.image_url ? `<img src="${esc(e.image_url)}" alt="${esc(e.title)}" loading="lazy" decoding="async">` : ""}
        <div class="event-date"><strong>${d.getDate()}</strong><span>${d.toLocaleString("en-NG",{month:"short"})}</span></div>
        <div><h3>${esc(e.title)}</h3><p style="margin:.35rem 0">${esc(e.description || "").slice(0,130)}</p>
        <small>${esc(e.event_time || "")}${e.location ? ` · ${esc(e.location)}` : ""}</small><br>
        <a href="event.html?id=${encodeURIComponent(e.id)}" class="btn btn-outline" style="margin-top:10px;padding:7px 15px;font-size:.82rem">View Event</a></div>
      </article>`;
    };
    if (homeEvents) homeEvents.innerHTML = upcoming.length ? upcoming.slice(0,3).map(eventCard).join("") : `<div class="empty">No upcoming events.</div>`;
    if (eventList) eventList.innerHTML = upcoming.length ? upcoming.map(eventCard).join("") : `<div class="empty">No upcoming events.</div>`;
  }

  const gallery = document.querySelector("[data-cms-gallery]");
  if (gallery) {
    const items = await safeQuery("Gallery", () => client.from("gallery")
      .select("id,album,title,image_url,description,created_at").order("created_at",{ascending:false}));
    gallery.innerHTML = items.length ? items.map(g => `<figure>
      <img src="${esc(g.image_url)}" alt="${esc(g.title || g.album)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover">
      <figcaption>${esc(g.title || g.album)}</figcaption></figure>`).join("")
      : `<div class="empty">No gallery images published yet.</div>`;
  }

  const settings = await settingsPromise;
  if (settings) { applyWebsiteSettings(settings); updateSeoFromSettings(settings); }
});
