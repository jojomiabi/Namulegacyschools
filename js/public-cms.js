// Namu Legacy public website CMS integration.
// The website remains usable if Supabase is not configured.
document.addEventListener("DOMContentLoaded", async () => {
  if (!NamuCMS.configured) return;

  const esc = NamuCMS.escapeHtml;
  const client = NamuCMS.client;

  // Load published news on the news page.
  const newsList = document.querySelector("[data-cms-news]");
  if (newsList) {
    const { data, error } = await client.from("posts")
      .select("id,title,slug,excerpt,content,featured_image,category,author,published_at")
      .eq("status","published")
      .order("published_at",{ascending:false});

    if (!error && data && data.length) {
      newsList.innerHTML = data.map(p => `
        <article class="news-card">
          <div class="news-thumb">${p.featured_image ? `<img src="${esc(p.featured_image)}" alt="" style="width:100%;height:100%;object-fit:cover">` : "Namu Legacy Schools"}</div>
          <div class="news-body">
            <div class="news-date">${esc(NamuCMS.formatDate(p.published_at))} · ${esc(p.category || "News")}</div>
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.excerpt || String(p.content || "").slice(0,180))}</p>
          </div>
        </article>`).join("");
    }
  }

  // Replace the current static announcement block if a CMS container exists.
  const announcements = document.querySelector("[data-cms-announcements]");
  if (announcements) {
    const { data } = await client.from("announcements").select("*")
      .eq("status","published").order("published_at",{ascending:false}).limit(5);
    if (data?.length) {
      announcements.innerHTML = data.map(a => `
        <div class="card" style="margin-bottom:14px">
          <div class="news-date">${esc(NamuCMS.formatDate(a.published_at))}</div>
          <h3>${esc(a.title)}</h3><p>${esc(a.message)}</p>
        </div>`).join("");
    }
  }

  // Replace gallery placeholders where a CMS gallery container is present.
  const gallery = document.querySelector("[data-cms-gallery]");
  if (gallery) {
    const { data } = await client.from("gallery").select("id,album,title,image_url,description")
      .order("created_at",{ascending:false});
    if (data?.length) {
      gallery.innerHTML = data.map(g => `
        <figure><img src="${esc(g.image_url)}" alt="${esc(g.title || g.album)}" loading="lazy" style="width:100%;height:100%;object-fit:cover">
        <figcaption>${esc(g.title || g.album)}</figcaption></figure>`).join("");
    }
  }

  // Public website settings.
  const { data: settings } = await client.from("website_settings").select("*").eq("id",1).single();
  if (settings) {
    document.querySelectorAll("[data-setting]").forEach(el => {
      const key = el.dataset.setting;
      if (settings[key] != null && settings[key] !== "") el.textContent = settings[key];
    });
  }
});
