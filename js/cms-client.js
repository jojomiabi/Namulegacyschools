// Namu Legacy CMS shared client
window.NamuCMS = (() => {
  const ready = window.NAMU_SUPABASE_URL &&
    !window.NAMU_SUPABASE_URL.includes("YOUR_") &&
    window.NAMU_SUPABASE_ANON_KEY &&
    !window.NAMU_SUPABASE_ANON_KEY.includes("YOUR_");

  if (!ready || !window.supabase) {
    return { configured: false };
  }

  const client = window.supabase.createClient(
    window.NAMU_SUPABASE_URL,
    window.NAMU_SUPABASE_ANON_KEY
  );

  return {
    configured: true,
    client,

    slugify(value) {
      return String(value || "")
        .toLowerCase().trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-");
    },

    escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
      }[ch]));
    },

    // Puts a button into a disabled, spinner+label "busy" state while an async action runs,
    // so the person gets immediate feedback and can't double-click a Save/Sign in button
    // into firing twice. Call the returned function (in a `finally`) to restore it.
    setButtonBusy(btn, busyText) {
      if (!btn || btn.dataset.namuBusy === "1") return () => {};
      const originalHtml = btn.innerHTML;
      const originalDisabled = btn.disabled;
      btn.dataset.namuBusy = "1";
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>${this.escapeHtml(busyText)}`;
      return () => {
        delete btn.dataset.namuBusy;
        btn.disabled = originalDisabled;
        btn.removeAttribute("aria-busy");
        btn.innerHTML = originalHtml;
      };
    },

    formatDate(value) {
      if (!value) return "";
      return new Intl.DateTimeFormat("en-NG", {
        day:"numeric", month:"long", year:"numeric"
      }).format(new Date(value));
    },


    async getUsage() {
      const usage = {mediaBytes:0,databaseBytes:null,mediaFiles:0,databaseError:null};
      const {data:files,error:storageError}=await client.schema("storage").from("objects")
        .select("name,metadata").eq("bucket_id","school-images");
      if(!storageError && files){
        usage.mediaFiles=files.length;
        usage.mediaBytes=files.reduce((total,file)=>{
          const size=Number(file?.metadata?.size||0);
          return total+(Number.isFinite(size)?size:0);
        },0);
      }
      const {data:dbSize,error:dbError}=await client.rpc("get_database_size_bytes");
      if(!dbError && dbSize!=null) usage.databaseBytes=Number(dbSize);
      else if(dbError) usage.databaseError=dbError.message;
      return usage;
    },

    formatBytes(bytes) {
      const n=Number(bytes||0);
      if(!Number.isFinite(n)||n<=0)return "0 B";
      const units=["B","KB","MB","GB","TB"];
      const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),units.length-1);
      return `${(n/Math.pow(1024,i)).toFixed(i===0?0:1)} ${units[i]}`;
    },

    usagePercent(used,limit) {
      if(!limit||used==null)return 0;
      return Math.min(100,Math.max(0,(Number(used)/Number(limit))*100));
    },

    async currentAdmin() {
      const { data: { user } } = await client.auth.getUser();
      if (!user) return null;
      const { data, error } = await client
        .from("admin_users").select("user_id,display_name").eq("user_id", user.id).maybeSingle();
      if (error || !data) return null;
      return { ...data, email: user.email };
    },

    async uploadImage(file, folder = "general") {
      if (!file) throw new Error("No image selected.");
      if (!file.type.startsWith("image/")) throw new Error("Please select an image file.");
      if (file.size > 8 * 1024 * 1024) throw new Error("Image must be 8MB or smaller.");

      // Keep website storage under control by resizing large photos in-browser.
      const { blob, contentType, extension } = await this.prepareImage(file);
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/\.[^.]+$/, "") + "." + extension;
      const path = `${folder}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      const { error } = await client.storage.from("school-images").upload(path, blob, {
        cacheControl: "31536000",
        contentType,
        upsert: false
      });
      if (error) throw error;

      const { data } = client.storage.from("school-images").getPublicUrl(path);
      return data.publicUrl;
    },

    async prepareImage(file) {
      // SVGs are already tiny and infinitely scalable — rasterizing them on a
      // canvas would both throw away that scalability AND (see below) strip
      // transparency, so they're stored as-is rather than run through the
      // resize pipeline.
      if (file.type === "image/svg+xml") {
        return { blob: file, contentType: "image/svg+xml", extension: "svg" };
      }

      const maxDimension = 1800;
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();

      // PNG/WEBP/GIF can carry transparency (e.g. logos). JPEG has no alpha
      // channel, so exporting those as JPEG makes the browser fill any
      // transparent area with black. Keep transparent-capable formats as PNG
      // and only convert genuine photos (JPEG sources) to JPEG for size.
      const keepsTransparency = ["image/png", "image/webp", "image/gif"].includes(file.type);
      const outType = keepsTransparency ? "image/png" : "image/jpeg";
      const extension = keepsTransparency ? "png" : "jpg";
      const quality = keepsTransparency ? undefined : 0.82;
      const blob = await new Promise(resolve => canvas.toBlob(resolve, outType, quality));
      return { blob, contentType: outType, extension };
    },

    async deleteStorageFileIfUnreferenced(url) {
      if (!url) return;
      const tables = [
        ["posts", "featured_image"],
        ["events", "image_url"],
        ["gallery", "image_url"]
      ];
      for (const [table, column] of tables) {
        const { data, error } = await client.from(table).select("id").eq(column, url).limit(1);
        if (!error && data?.length) return false;
      }
      await this.deleteStorageFileFromUrl(url);
      return true;
    },

    async deleteStorageFileFromUrl(url) {
      if (!url) return;
      try {
        const marker = "/storage/v1/object/public/school-images/";
        const index = url.indexOf(marker);
        if (index === -1) return;
        const path = decodeURIComponent(url.slice(index + marker.length).split("?")[0]);
        await client.storage.from("school-images").remove([path]);
      } catch (_) {
        // Do not block database deletion if a legacy/missing image cannot be removed.
      }
    },

    // Sizes and speeds a scrolling announcement ticker so message length doesn't change
    // perceived speed. Expects `root` to contain .namu-announcement__message (viewport,
    // overflow:hidden) wrapping .namu-announcement__ticker (the moving text). Re-measures
    // whenever the viewport or track resizes, so it stays correct across reflows/resizes.
    initAnnouncementTicker(root) {
      const viewport = root.querySelector(".namu-announcement__message");
      const track = root.querySelector(".namu-announcement__ticker");
      if (!viewport || !track) return;
      const pxPerSecond = 70;
      const minDuration = 8, maxDuration = 40;
      const apply = () => {
        const viewportWidth = viewport.clientWidth;
        const trackWidth = track.scrollWidth;
        if (!viewportWidth || !trackWidth) return;
        const distance = trackWidth + viewportWidth;
        const duration = Math.min(maxDuration, Math.max(minDuration, distance / pxPerSecond));
        track.style.setProperty("--ticker-start", `${viewportWidth}px`);
        track.style.setProperty("--ticker-end", `${-trackWidth}px`);
        track.style.setProperty("--ticker-duration", `${duration}s`);
      };
      apply();
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(apply);
        ro.observe(viewport); ro.observe(track);
      } else {
        window.addEventListener("resize", apply);
      }
    }
  };
})();
