// Namu Legacy public website CMS integration.
document.addEventListener("DOMContentLoaded", async () => {
  if (!window.NamuCMS || !NamuCMS.configured) return;
  const esc = NamuCMS.escapeHtml;
  const client = NamuCMS.client;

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

  // Announcements are intentionally queried independently from posts/events/gallery.
  // Supabase RLS is the source of truth for public visibility (published + not expired).
  const announcements = await safeQuery("Announcements", () => client.from("announcements")
    .select("id,title,message,published_at,expires_at,status,button_text,button_url,created_at")
    .eq("status","published")
    .order("created_at",{ascending:false})
    .limit(5));

  const valid = (announcements||[]).filter(a => !a.expires_at || new Date(a.expires_at).getTime() >= Date.now());
  const banner = document.querySelector("[data-cms-announcement-banner]");
  if (banner) {
    const a = valid[0];
    if (a) {
      banner.innerHTML = `<div class="cms-announcement-banner">
        <div class="announcement-copy">
          <div class="eyebrow">📢 Important Announcement</div>
          <h2>${esc(a.title)}</h2>
          <p>${esc(a.message).replace(/\n/g,"<br>")}</p>
        </div>
        ${a.button_url ? `<a class="btn btn-primary announcement-button" href="${esc(a.button_url)}">${esc(a.button_text || "Learn More")}</a>` : ""}
      </div>`;
      banner.hidden=false;
    } else {
      banner.innerHTML="";
      banner.hidden=true;
    }
  }

  const announcementList = document.querySelector("[data-cms-announcements]");
  if (announcementList) announcementList.innerHTML = valid.length
    ? valid.map(a => `<div class="card" style="margin-bottom:14px"><div class="news-date">${esc(NamuCMS.formatDate(a.published_at))}</div><h3>${esc(a.title)}</h3><p>${esc(a.message)}</p></div>`).join("")
    : `<div class="empty">No current announcements.</div>`;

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

  // School Information powers editable contact/identity content across the public site.
  const settings = await safeQuery("School Information", () => client.from("website_settings").select("*").eq("id",1).maybeSingle(), null);
  if (settings) {
    document.querySelectorAll("[data-setting]").forEach(el => {
      const key=el.dataset.setting;
      if(settings[key] != null) el.textContent=settings[key];
    });
    document.querySelectorAll("[data-setting-href]").forEach(el => {
      const key=el.dataset.settingHref;
      if(settings[key]) { el.href=settings[key]; el.style.display=""; }
      else { el.style.display="none"; }
    });
    document.querySelectorAll("[data-setting-src]").forEach(el => {
      const key=el.dataset.settingSrc;
      if(settings[key]) el.src=settings[key];
    });
  }
});
