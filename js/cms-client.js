// Namu Legacy CMS shared client
window.NamuCMS = (() => {
  const ready = window.NAMU_SUPABASE_URL &&
    !window.NAMU_SUPABASE_URL.includes("YOUR_") &&
    window.NAMU_SUPABASE_ANON_KEY &&
    !window.NAMU_SUPABASE_ANON_KEY.includes("YOUR_");

  if (!ready) {
    console.error("[Namu CMS] Supabase configuration is missing.");
    return { configured: false, error: "Supabase configuration is missing." };
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("[Namu CMS] Local Supabase client failed to load.");
    return { configured: false, error: "Local Supabase client failed to load." };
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
      const processed = await this.prepareImage(file);
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/\.[^.]+$/, "") + ".jpg";
      const path = `${folder}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      const { error } = await client.storage.from("school-images").upload(path, processed, {
        cacheControl: "31536000",
        contentType: "image/jpeg",
        upsert: false
      });
      if (error) throw error;

      const { data } = client.storage.from("school-images").getPublicUrl(path);
      return data.publicUrl;
    },

    async prepareImage(file) {
      const maxDimension = 1800;
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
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
    }
  };
})();
