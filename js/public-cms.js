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

  await loadAnnouncementBanner();

  const renderPost = p => `<article class="news-card">
    <div class="news-thumb">${p.featured_image ? `<img src="${esc(p.featured_image)}" alt="${esc(p.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover">` : "Namu Legacy"}</div>
    <div class="news-body">
      <div class="news-date">${esc(NamuCMS.formatDate(p.published_at))} · ${esc(p.category || "News")}</div>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.excerpt || String(p.content || "").slice(0,180))}</p>
      <a href="post.html?slug=${encodeURIComponent(p.slug)}" class="btn btn-outline" style="padding:8px 18px;font-size:.85rem;margin-top:10px">Read Full Post</a>
    </div>
  </article>`;

  const posts = await safeQuery("Posts", () => client.from("posts")
    .select("id,title,slug,excerpt,content,featured_image,category,author,published_at")
    .eq("status","published").order("published_at",{ascending:false}));

  const news = document.querySelector("[data-cms-news]");
  if (news) news.innerHTML = posts.length ? posts.map(renderPost).join("") : `<div class="empty">No published news yet.</div>`;
  const homeNews = document.querySelector("[data-cms-home-news]");
  if (homeNews) homeNews.innerHTML = posts.length ? posts.slice(0,3).map(renderPost).join("") : `<div class="empty">No published news yet.</div>`;

  const events = await safeQuery("Events", () => client.from("events")
    .select("id,title,description,event_date,event_time,location,image_url,status")
    .eq("status","published").order("event_date",{ascending:true}));
  const upcoming = events.filter(e => e.event_date && new Date(`${e.event_date}T23:59:59`).getTime() >= now);

  const eventCard = e => {
    const d = new Date(`${e.event_date}T12:00:00`);
    return `<article class="card cms-event-card">
      ${e.image_url ? `<img src="${esc(e.image_url)}" alt="${esc(e.title)}" loading="lazy">` : ""}
      <div class="event-date"><strong>${d.getDate()}</strong><span>${d.toLocaleString("en-NG",{month:"short"})}</span></div>
      <div><h3>${esc(e.title)}</h3><p style="margin:.35rem 0">${esc(e.description || "").slice(0,130)}</p>
      <small>${esc(e.event_time || "")}${e.location ? ` · ${esc(e.location)}` : ""}</small><br>
      <a href="event.html?id=${encodeURIComponent(e.id)}" class="btn btn-outline" style="margin-top:10px;padding:7px 15px;font-size:.82rem">View Event</a></div>
    </article>`;
  };

  const homeEvents = document.querySelector("[data-cms-home-events]");
  if (homeEvents) homeEvents.innerHTML = upcoming.length ? upcoming.slice(0,3).map(eventCard).join("") : `<div class="empty">No upcoming events.</div>`;
  const eventList = document.querySelector("[data-cms-events]");
  if (eventList) eventList.innerHTML = upcoming.length ? upcoming.map(eventCard).join("") : `<div class="empty">No upcoming events.</div>`;

  const gallery = document.querySelector("[data-cms-gallery]");
  if (gallery) {
    const items = await safeQuery("Gallery", () => client.from("gallery")
      .select("id,album,title,image_url,description,created_at").order("created_at",{ascending:false}));
    gallery.innerHTML = items.length ? items.map(g => `<figure>
      <img src="${esc(g.image_url)}" alt="${esc(g.title || g.album)}" loading="lazy" style="width:100%;height:100%;object-fit:cover">
      <figcaption>${esc(g.title || g.album)}</figcaption></figure>`).join("")
      : `<div class="empty">No gallery images published yet.</div>`;
  }

  const settings = await safeQuery("Website Settings", () => client.from("website_settings").select("*").eq("id",1).single(), null);
  if (settings) document.querySelectorAll("[data-setting]").forEach(el => {
    const key = el.dataset.setting;
    if (settings[key] != null && settings[key] !== "") el.textContent = settings[key];
  });
});
