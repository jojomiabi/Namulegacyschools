const esc = NamuCMS.escapeHtml;
const client = NamuCMS.client;

// In-memory cache of the records currently rendered in each admin table, keyed by row id.
// Populated by loadPosts/loadAnnouncements/loadEvents/loadGallery/loadEnquiries/chooseMedia,
// and read by the delegated click handler below so view/edit/delete buttons don't need to
// re-fetch or embed full records in data-* attributes.
const __NamuAdminRecords = {
  posts: new Map(),
  announcements: new Map(),
  events: new Map(),
  gallery: new Map(),
  enquiries: new Map()
};

function showNotice(text, type="notice"){
  const el=document.getElementById("notice");
  if(!el)return;
  el.textContent=text; el.className="notice "+type; el.hidden=false;
  clearTimeout(window._noticeTimer); window._noticeTimer=setTimeout(()=>el.hidden=true,5000);
}
function fmt(v){return NamuCMS.formatDate(v);}
function slug(v){return NamuCMS.slugify(v);}

async function requireAdmin(){
  if(!NamuCMS.configured){location.href="login.html";return null;}
  const admin=await NamuCMS.currentAdmin();
  if(!admin){location.href="login.html";return null;}
  document.querySelectorAll("[data-admin-name]").forEach(e=>e.textContent=admin.display_name||admin.email);
  return admin;
}

async function signOut(){
  await client.auth.signOut(); location.href="login.html";
}

function initNav(){
  const side=document.querySelector(".sidebar");
  const toggle=document.querySelector(".mobile-toggle");
  const closeMenu=()=>side?.classList.remove("open");
  if(toggle){
    toggle.addEventListener("click",(e)=>{
      e.preventDefault(); e.stopPropagation();
      side?.classList.toggle("open");
    });
  }
  document.addEventListener("click",(e)=>{
    if(window.innerWidth<=760 && side?.classList.contains("open") &&
       !side.contains(e.target) && !toggle?.contains(e.target)) closeMenu();
  });
  document.querySelectorAll(".side-nav a").forEach(a=>a.addEventListener("click",closeMenu));
  document.querySelector("[data-logout]")?.addEventListener("click",e=>{e.preventDefault();signOut();});
}

function ensureModal(){
  let backdrop=document.getElementById("cmsModal");
  if(backdrop)return backdrop;
  backdrop=document.createElement("div");
  backdrop.id="cmsModal"; backdrop.className="modal-backdrop";
  backdrop.innerHTML=`<div class="modal" role="dialog" aria-modal="true">
    <div class="modal-head"><h2 id="modalTitle">Details</h2><button class="modal-close" type="button" aria-label="Close">×</button></div>
    <div class="modal-body" id="modalBody"></div>
  </div>`;
  document.body.appendChild(backdrop);
  backdrop.querySelector(".modal-close").addEventListener("click",closeModal);
  backdrop.addEventListener("click",e=>{if(e.target===backdrop)closeModal();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();});
  return backdrop;
}
function closeModal(){
  const m=document.getElementById("cmsModal");
  if(m)m.classList.remove("open");
  document.body.classList.remove("modal-open");
}
function openModal(title,html){
  const m=ensureModal();
  document.getElementById("modalTitle").textContent=title;
  document.getElementById("modalBody").innerHTML=html;
  m.classList.add("open"); document.body.classList.add("modal-open");
}
function detailRows(rows){
  return `<div class="detail-grid">${rows.map(([label,value])=>`<div class="label">${esc(label)}</div><div class="value">${value||"—"}</div>`).join("")}</div>`;
}
function mailto(email,subject,body){
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject||"")}&body=${encodeURIComponent(body||"")}`;
}



async function chooseMedia(targetInputId, previewId){
  const {data,error}=await client.from("gallery").select("id,album,title,image_url").order("created_at",{ascending:false});
  if(error){showNotice(error.message,"error");return;}
  (data||[]).forEach(g=>__NamuAdminRecords.gallery.set(g.id,g));
  const items=(data||[]).map(g=>`<button class="media-picker-item" type="button" data-admin-action="select-media" data-id="${g.id}" data-target="${targetInputId}" data-preview="${previewId}"><img src="${esc(g.image_url)}" alt=""><small>${esc(g.title||g.album||"Image")}</small></button>`).join("");
  openModal("Choose image from Gallery",`<div class="media-picker-grid">${items||"<p class=empty>No gallery images yet.</p>"}</div>`);
}
function selectMedia(g,targetInputId,previewId){
  const input=document.getElementById(targetInputId); if(input) input.value=g.image_url||"";
  const preview=document.getElementById(previewId); if(preview) preview.innerHTML=g.image_url?`<img src="${esc(g.image_url)}" alt=""><span>${esc(g.title||g.album||"Selected image")}</span>`:"";
  closeModal();
}
async function uploadAndUseMedia(targetInputId,previewId,folder){
  const chooser=document.createElement("input"); chooser.type="file"; chooser.accept="image/*";
  chooser.addEventListener("change", async ()=>{const file=chooser.files[0];if(!file)return;try{showNotice("Uploading image…");const url=await NamuCMS.uploadImage(file,folder||"content");const title=file.name.replace(/\.[^.]+$/," ").trim();const {error}=await client.from("gallery").insert({album:"Uploaded from CMS",title,description:"",image_url:url});if(error)throw error;selectMedia({image_url:url,title,album:"Uploaded from CMS"},targetInputId,previewId);showNotice("Image uploaded and added to Gallery.","success");}catch(err){showNotice(err.message||"Upload failed.","error");}});chooser.click();
}

async function counts(){
  const tables=["posts","announcements","events","gallery"];
  for(const t of tables){
    const {count}=await client.from(t).select("*",{count:"exact",head:true});
    const el=document.querySelector(`[data-count="${t}"]`); if(el) el.textContent=count??0;
  }
}


async function usageWidget(){
  const mediaLimit=1024*1024*1024, dbLimit=500*1024*1024;
  const mediaEl=document.getElementById("mediaUsage"),dbEl=document.getElementById("dbUsage");
  const mediaBar=document.getElementById("mediaBar"),dbBar=document.getElementById("dbBar");
  const mediaMeta=document.getElementById("mediaMeta"),dbMeta=document.getElementById("dbMeta");
  if(!mediaEl&&!dbEl)return;
  try{
    const u=await NamuCMS.getUsage();
    const mp=NamuCMS.usagePercent(u.mediaBytes,mediaLimit);
    if(mediaEl)mediaEl.textContent=`${NamuCMS.formatBytes(u.mediaBytes)} / 1 GB`;
    if(mediaBar)mediaBar.style.width=`${mp}%`;
    if(mediaMeta)mediaMeta.textContent=`${u.mediaFiles} stored image${u.mediaFiles===1?"":"s"} · ${mp.toFixed(0)}% used`;
    if(u.databaseBytes!=null){
      const dp=NamuCMS.usagePercent(u.databaseBytes,dbLimit);
      if(dbEl)dbEl.textContent=`${NamuCMS.formatBytes(u.databaseBytes)} / 500 MB`;
      if(dbBar)dbBar.style.width=`${dp}%`;
      if(dbMeta)dbMeta.textContent=`Database size · ${dp.toFixed(0)}% of reference limit`;
    }else{
      if(dbEl)dbEl.textContent="Unavailable";
      if(dbMeta)dbMeta.textContent="Run the latest Supabase schema to enable this metric.";
    }
    if(mp>=90)showNotice("Media storage is above 90%. Delete unused gallery images or upgrade storage.","error");
    else if(mp>=80)showNotice("Media storage is above 80%. Consider cleaning up unused images.","notice");
  }catch(error){
    if(mediaMeta)mediaMeta.textContent="Usage could not be loaded.";
    if(dbMeta)dbMeta.textContent="Usage could not be loaded.";
  }
}

async function dashboard(){
  await requireAdmin(); initNav(); await counts(); await usageWidget();
  const {data}=await client.from("posts").select("title,status,published_at,created_at").order("created_at",{ascending:false}).limit(6);
  const body=document.getElementById("recentPosts");
  if(!body)return;
  body.innerHTML=(data||[]).map(p=>`<tr><td>${esc(p.title)}</td><td><span class="badge ${p.status==="published"?"pub":"draft"}">${esc(p.status)}</span></td><td>${fmt(p.published_at||p.created_at)}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">No posts yet.</td></tr>`;
}

async function postsPage(){
  await requireAdmin(); initNav(); loadPosts();
  document.getElementById("postForm")?.addEventListener("submit",savePost);
  document.getElementById("cancelPost")?.addEventListener("click",resetPostForm);
  document.getElementById("choosePostImage")?.addEventListener("click",()=>chooseMedia("imageUrl","postImagePreview"));
  document.getElementById("uploadPostImage")?.addEventListener("click",()=>uploadAndUseMedia("imageUrl","postImagePreview","posts"));
}
async function loadPosts(){
  const {data,error}=await client.from("posts").select("*").order("created_at",{ascending:false});
  const body=document.getElementById("postRows");
  if(error){showNotice(error.message,"error");return;}
  __NamuAdminRecords.posts.clear(); (data||[]).forEach(p=>__NamuAdminRecords.posts.set(p.id,p));
  body.innerHTML=(data||[]).map(p=>`
    <tr><td>${p.featured_image?`<img class="thumb" src="${esc(p.featured_image)}" alt="">`:"—"}</td>
    <td><strong>${esc(p.title)}</strong><br><small>${esc(p.category||"News")}</small></td>
    <td><span class="badge ${p.status==="published"?"pub":"draft"}">${esc(p.status)}</span></td>
    <td>${fmt(p.published_at||p.created_at)}</td>
    <td><button class="btn btn-outline btn-small" data-admin-action="view" data-type="posts" data-id="${p.id}">View</button>
    <button class="btn btn-outline btn-small" data-admin-action="edit" data-type="posts" data-id="${p.id}">Edit</button>
    <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="posts" data-id="${p.id}">Delete</button></td></tr>`).join("") || `<tr><td colspan="5" class="empty">No posts yet.</td></tr>`;
}

function viewPost(p){
  openModal("Post details",detailRows([
    ["Title",esc(p.title)],["Category",esc(p.category||"News")],["Author",esc(p.author||"")],
    ["Status",`<span class="badge ${p.status==="published"?"pub":"draft"}">${esc(p.status)}</span>`],
    ["Published",esc(fmt(p.published_at||""))],["Slug",esc(p.slug||"")]
  ])+`<div class="modal-message"><strong>Summary</strong><br>${esc(p.excerpt||"")}<br><br><strong>Content</strong><br>${esc(p.content||"")}</div>
  <div class="modal-actions"><button class="btn btn-primary" data-admin-action="modal-edit" data-type="posts" data-id="${p.id}">Edit post</button></div>`);
}

function editPost(p){
  document.getElementById("postId").value=p.id;document.getElementById("title").value=p.title||"";
  document.getElementById("slug").value=p.slug||"";document.getElementById("excerpt").value=p.excerpt||"";
  document.getElementById("content").value=p.content||"";document.getElementById("category").value=p.category||"News";
  document.getElementById("status").value=p.status||"draft";document.getElementById("author").value=p.author||"";
  document.getElementById("imageUrl").value=p.featured_image||"";document.getElementById("postImagePreview").innerHTML=p.featured_image?`<img src="${esc(p.featured_image)}" alt=""><span>Selected featured image</span>`:"";document.getElementById("formTitle").textContent="Edit post";
  scrollTo({top:0,behavior:"smooth"});
}
async function savePost(e){
  e.preventDefault();
  const id=document.getElementById("postId").value;
  const title=document.getElementById("title").value.trim();
  const record={title,slug:document.getElementById("slug").value.trim()||slug(title),excerpt:document.getElementById("excerpt").value.trim(),
    content:document.getElementById("content").value.trim(),category:document.getElementById("category").value.trim()||"News",
    author:document.getElementById("author").value.trim(),status:document.getElementById("status").value,
    featured_image:document.getElementById("imageUrl").value.trim()||null};
  if(record.status==="published" && !id) record.published_at=new Date().toISOString();
  if(record.status==="published" && id && !record.published_at) record.published_at=new Date().toISOString();
  const res=id?await client.from("posts").update(record).eq("id",id):await client.from("posts").insert(record);
  if(res.error){showNotice(res.error.message,"error");return;}
  showNotice("Post saved.","success");resetPostForm();loadPosts();
}
function resetPostForm(){document.getElementById("postForm")?.reset();document.getElementById("postImagePreview").innerHTML="";document.getElementById("postId").value="";document.getElementById("formTitle").textContent="New post";}
async function deletePost(id){
  if(!confirm("Delete this post permanently? Any featured image stored by this CMS will also be removed."))return;
  const {data}=await client.from("posts").select("featured_image").eq("id",id).single();
  const {error}=await client.from("posts").delete().eq("id",id);
  if(error){showNotice(error.message,"error");return;}
  if(data?.featured_image) await NamuCMS.deleteStorageFileIfUnreferenced(data.featured_image);
  showNotice("Post and associated image deleted.","success");loadPosts();
}

async function announcementsPage(){
  const admin=await requireAdmin();
  if(!admin)return;
  initNav();
  loadAnnouncements();
  document.getElementById("announcementForm")?.addEventListener("submit",saveAnnouncement);
  document.getElementById("cancelAnnouncement")?.addEventListener("click",resetAnnouncement);
  document.getElementById("previewAnnouncement")?.addEventListener("click",previewAnnouncement);
}

async function loadAnnouncements(){
  const body=document.getElementById("announcementRows");
  if(!body)return;
  body.innerHTML='<tr><td colspan="4" class="empty">Loading announcements…</td></tr>';
  const {data,error}=await client.from("announcements").select("*").order("created_at",{ascending:false});
  if(error){
    body.innerHTML='<tr><td colspan="4" class="empty">Unable to load announcements.</td></tr>';
    showNotice("Could not load announcements: "+error.message,"error");
    return;
  }
  __NamuAdminRecords.announcements.clear();
  (data||[]).forEach(a=>__NamuAdminRecords.announcements.set(a.id,a));
  body.innerHTML=(data||[]).map(a=>`<tr>
    <td><strong>${esc(a.title)}</strong><br><small>${esc(a.message||"").slice(0,120)}</small></td>
    <td><span class="badge ${String(a.status).toLowerCase()==="published"?"pub":"draft"}">${esc(a.status||"draft")}</span></td>
    <td>${a.expires_at?esc(fmt(a.expires_at)):"No expiry"}</td>
    <td>
      <button class="btn btn-outline btn-small" data-admin-action="view" data-type="announcements" data-id="${a.id}">View</button>
      <button class="btn btn-outline btn-small" data-admin-action="edit" data-type="announcements" data-id="${a.id}">Edit</button>
      <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="announcements" data-id="${a.id}">Delete</button>
    </td>
  </tr>`).join("")||'<tr><td colspan="4" class="empty">No announcements yet.</td></tr>';
}

function viewAnnouncement(a){
  const published=String(a.status||"").toLowerCase()==="published";
  openModal("Announcement details",detailRows([
    ["Title",esc(a.title)],
    ["Status",`<span class="badge ${published?"pub":"draft"}">${esc(a.status||"draft")}</span>`],
    ["Published",esc(fmt(a.published_at||""))||"Not published"],
    ["Expires",esc(fmt(a.expires_at||""))||"No expiry"],
    ["Button",a.button_text?esc(a.button_text):"None"]
  ])+`<div class="modal-message">${esc(a.message||"")}</div>
  <div class="modal-actions"><button class="btn btn-primary" data-admin-action="modal-edit" data-type="announcements" data-id="${a.id}">Edit announcement</button></div>`);
}

function editAnnouncement(a){
  document.getElementById("announcementId").value=a.id||"";
  document.getElementById("aTitle").value=a.title||"";
  document.getElementById("messageText").value=a.message||"";
  document.getElementById("aStatus").value=String(a.status||"draft").toLowerCase();
  document.getElementById("expiresAt").value=a.expires_at?new Date(a.expires_at).toISOString().slice(0,16):"";
  document.getElementById("buttonText").value=a.button_text||"";
  document.getElementById("buttonUrl").value=a.button_url||"";
  document.getElementById("announcementFormTitle").textContent="Edit announcement";
  scrollTo({top:0,behavior:"smooth"});
}

async function saveAnnouncement(e){
  e.preventDefault();
  const id=document.getElementById("announcementId").value.trim();
  const title=document.getElementById("aTitle").value.trim();
  const message=document.getElementById("messageText").value.trim();
  const status=String(document.getElementById("aStatus").value||"draft").toLowerCase();
  const expiresValue=document.getElementById("expiresAt").value;
  const current=id?__NamuAdminRecords.announcements.get(id):null;

  if(!title||!message){showNotice("Title and announcement message are required.","error");return;}

  const record={
    title,
    message,
    status,
    expires_at:expiresValue?new Date(expiresValue).toISOString():null,
    button_text:document.getElementById("buttonText")?.value.trim()||null,
    button_url:document.getElementById("buttonUrl")?.value.trim()||null,
    published_at:status==="published"?(current?.published_at||new Date().toISOString()):null
  };

  if(record.expires_at && new Date(record.expires_at).getTime()<=Date.now()){
    showNotice("Expiry must be a future date/time.","error");return;
  }
  if(record.button_url && !/^https?:\/\//i.test(record.button_url) && !record.button_url.startsWith("/")){
    showNotice("Button link must start with https:// or /.","error");return;
  }

  showNotice("Saving announcement…");
  const res=id?await client.from("announcements").update(record).eq("id",id):await client.from("announcements").insert(record);
  if(res.error){showNotice("Could not save announcement: "+res.error.message,"error");return;}
  showNotice(status==="published"?"Announcement published successfully.":"Announcement saved as draft.","success");
  resetAnnouncement();
  await loadAnnouncements();
}

function previewAnnouncement(){
  const title=document.getElementById("aTitle")?.value.trim();
  const message=document.getElementById("messageText")?.value.trim();
  const buttonText=document.getElementById("buttonText")?.value.trim();
  const buttonUrl=document.getElementById("buttonUrl")?.value.trim();
  if(!title||!message){showNotice("Enter a title and message before previewing.","error");return;}
  openModal("Announcement preview",`<div class="cms-announcement-preview">
    <div class="eyebrow">📢 Important Announcement</div>
    <h2>${esc(title)}</h2>
    <p>${esc(message).replace(/\n/g,"<br>")}</p>
    ${buttonText?`<div class="modal-actions"><span class="btn btn-primary">${esc(buttonText)}</span></div>`:""}
  </div>`);
}

function resetAnnouncement(){
  document.getElementById("announcementForm")?.reset();
  document.getElementById("announcementId").value="";
  document.getElementById("announcementFormTitle").textContent="New announcement";
}

async function deleteAnnouncement(id){
  if(!confirm("Delete this announcement permanently?"))return;
  const {error}=await client.from("announcements").delete().eq("id",id);
  if(error)showNotice("Could not delete announcement: "+error.message,"error");
  else{showNotice("Announcement deleted.","success");await loadAnnouncements();}
}

async function eventsPage(){
  await requireAdmin();initNav();loadEvents();
  document.getElementById("eventForm")?.addEventListener("submit",saveEvent);
  document.getElementById("chooseEventImage")?.addEventListener("click",()=>chooseMedia("eventImage","eventImagePreview"));
  document.getElementById("uploadEventImage")?.addEventListener("click",()=>uploadAndUseMedia("eventImage","eventImagePreview","events"));
  document.getElementById("cancelEvent")?.addEventListener("click",resetEvent);
}
async function loadEvents(){
  const {data,error}=await client.from("events").select("*").order("event_date",{ascending:false});const body=document.getElementById("eventRows");if(error){showNotice(error.message,"error");return;}
  __NamuAdminRecords.events.clear(); (data||[]).forEach(e=>__NamuAdminRecords.events.set(e.id,e));
  body.innerHTML=(data||[]).map(e=>`<tr><td><strong>${esc(e.title)}</strong><br><small>${esc(e.location||"")}</small></td><td>${fmt(e.event_date)}</td><td><span class="badge ${e.status==="published"?"pub":"draft"}">${esc(e.status)}</span></td><td><button class="btn btn-outline btn-small" data-admin-action="view" data-type="events" data-id="${e.id}">View</button>
  <button class="btn btn-outline btn-small" data-admin-action="edit" data-type="events" data-id="${e.id}">Edit</button> <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="events" data-id="${e.id}">Delete</button></td></tr>`).join("")||`<tr><td colspan="4" class="empty">No events yet.</td></tr>`;
}

function viewEvent(e){
  openModal("Event details",detailRows([
    ["Event",esc(e.title)],["Date",esc(fmt(e.event_date))],["Time",esc(e.event_time||"")],
    ["Location",esc(e.location||"")],["Status",`<span class="badge ${e.status==="published"?"pub":"draft"}">${esc(e.status)}</span>`]
  ])+`<div class="modal-message">${esc(e.description||"No description provided.")}</div>
  <div class="modal-actions"><button class="btn btn-primary" data-admin-action="modal-edit" data-type="events" data-id="${e.id}">Edit event</button></div>`);
}

function editEvent(e){document.getElementById("eventId").value=e.id;document.getElementById("eTitle").value=e.title||"";document.getElementById("eDescription").value=e.description||"";document.getElementById("eventDate").value=e.event_date||"";document.getElementById("eventTime").value=e.event_time||"";document.getElementById("location").value=e.location||"";document.getElementById("eventImage").value=e.image_url||"";document.getElementById("eventImagePreview").innerHTML=e.image_url?`<img src="${esc(e.image_url)}" alt=""><span>Selected event image</span>`:"";document.getElementById("eStatus").value=e.status||"draft";document.getElementById("eventFormTitle").textContent="Edit event";scrollTo({top:0,behavior:"smooth"});}
async function saveEvent(e){
  e.preventDefault();const id=document.getElementById("eventId").value;const status=document.getElementById("eStatus").value;
  const record={title:document.getElementById("eTitle").value.trim(),description:document.getElementById("eDescription").value.trim(),event_date:document.getElementById("eventDate").value,event_time:document.getElementById("eventTime").value.trim(),location:document.getElementById("location").value.trim(),image_url:document.getElementById("eventImage").value.trim()||null,status};
  const res=id?await client.from("events").update(record).eq("id",id):await client.from("events").insert(record);
  if(res.error){showNotice(res.error.message,"error");return;}showNotice("Event saved.","success");resetEvent();loadEvents();
}
function resetEvent(){document.getElementById("eventForm")?.reset();document.getElementById("eventImagePreview").innerHTML="";document.getElementById("eventId").value="";document.getElementById("eventFormTitle").textContent="New event";}
async function deleteEvent(id){if(!confirm("Delete this event?"))return;const {error}=await client.from("events").delete().eq("id",id);if(error)showNotice(error.message,"error");else{showNotice("Event deleted.","success");loadEvents();}}

async function galleryPage(){
  await requireAdmin();initNav();loadGallery();
  document.getElementById("galleryForm")?.addEventListener("submit",saveGallery);
}
async function loadGallery(){
  const {data,error}=await client.from("gallery").select("*").order("created_at",{ascending:false});const body=document.getElementById("galleryRows");if(error){showNotice(error.message,"error");return;}
  __NamuAdminRecords.gallery.clear(); (data||[]).forEach(g=>__NamuAdminRecords.gallery.set(g.id,g));
  body.innerHTML=(data||[]).map(g=>`<tr><td><img class="thumb" src="${esc(g.image_url)}" alt=""></td><td>${esc(g.album)}</td><td>${esc(g.title||"")}</td><td><button class="btn btn-outline btn-small" data-admin-action="view" data-type="gallery" data-id="${g.id}">View</button>
  <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="gallery" data-id="${g.id}">Delete</button></td></tr>`).join("")||`<tr><td colspan="4" class="empty">No gallery images yet.</td></tr>`;
}
async function saveGallery(e){
  e.preventDefault();const file=document.getElementById("galleryFile").files[0];if(!file){showNotice("Choose an image first.","error");return;}
  try{showNotice("Uploading image...");const url=await NamuCMS.uploadImage(file,"gallery");const {error}=await client.from("gallery").insert({album:document.getElementById("album").value.trim()||"General",title:document.getElementById("galleryTitle").value.trim(),description:document.getElementById("galleryDescription").value.trim(),image_url:url});if(error)throw error;showNotice("Image uploaded.","success");document.getElementById("galleryForm").reset();loadGallery();}catch(err){showNotice(err.message||"Upload failed.","error");}
}

function viewGallery(g){
  openModal("Gallery image",`<div style="text-align:center"><img src="${esc(g.image_url)}" alt="${esc(g.title||g.album)}" style="max-width:100%;max-height:430px;object-fit:contain;border-radius:10px"></div>`+
    detailRows([["Album",esc(g.album||"General")],["Title",esc(g.title||"")],["Description",esc(g.description||"")],["Added",esc(fmt(g.created_at||""))]])+
    `<div class="modal-actions"><button class="btn btn-danger" data-admin-action="modal-delete" data-type="gallery" data-id="${g.id}">Delete image</button></div>`);
}

async function deleteGallery(id){
  if(!confirm("Delete this gallery image permanently?"))return;
  const {data}=await client.from("gallery").select("image_url").eq("id",id).single();
  const {error}=await client.from("gallery").delete().eq("id",id);
  if(error){showNotice(error.message,"error");return;}
  if(data?.image_url) await NamuCMS.deleteStorageFileIfUnreferenced(data.image_url);
  showNotice("Gallery image and stored file deleted.","success");loadGallery();
}


async function enquiriesPage(){
  await requireAdmin(); initNav(); loadEnquiries();
}
async function loadEnquiries(){
  const {data,error}=await client.from("enquiries").select("*").order("created_at",{ascending:false});
  const body=document.getElementById("enquiryRows");
  if(error){showNotice(error.message,"error");return;}
  __NamuAdminRecords.enquiries.clear(); (data||[]).forEach(q=>__NamuAdminRecords.enquiries.set(q.id,q));
  body.innerHTML=(data||[]).map(q=>`
    <tr>
      <td><strong>${esc(q.name||"—")}</strong><br><small>${esc(q.email||"—")} ${q.phone?`· ${esc(q.phone)}`:""}</small></td>
      <td><span class="badge">${esc(q.enquiry_type||"contact")}</span></td>
      <td><strong>${esc(q.subject||"Website enquiry")}</strong><br><small>${esc((q.message||"").replace(/\s+/g," ").slice(0,140))}</small></td>
      <td><span class="badge ${q.status==="new"?"pub":"draft"}">${esc(q.status||"new")}</span></td>
      <td>${fmt(q.created_at)}</td>
      <td>
        <button class="btn btn-outline btn-small" data-admin-action="view" data-type="enquiries" data-id="${q.id}">View</button>
        <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="enquiries" data-id="${q.id}">Delete</button>
      </td>
    </tr>`).join("") || `<tr><td colspan="6" class="empty">No enquiries yet.</td></tr>`;
}

async function viewEnquiry(q){
  const subject=q.subject||"Your enquiry to Namu Legacy Schools";
  const replyBody=`Dear ${q.name||"Parent/Guardian"},\n\nThank you for contacting Namu Legacy Schools.\n\nWe received your enquiry:\n\n${q.message||""}\n\nKind regards,\nNamu Legacy Schools`;
  const emailButton=q.email?`<a class="btn btn-primary" href="${mailto(q.email,subject,replyBody)}">Email ${esc(q.name||"Visitor")}</a>`:"";
  const callButton=q.phone?`<a class="btn btn-outline" href="tel:${esc(q.phone)}">Call ${esc(q.name||"Visitor")}</a>`:"";
  const message=(q.message||"").trim() || "No message was submitted.";
  const details=detailRows([
    ["Name",esc(q.name||"—")],
    ["Email",q.email?`<a href="${mailto(q.email,subject,replyBody)}">${esc(q.email)}</a>`:"—"],
    ["Phone",q.phone?`<a href="tel:${esc(q.phone)}">${esc(q.phone)}</a>`:"—"],
    ["Type",esc(q.enquiry_type||"contact")],
    ["Subject",esc(q.subject||"Website enquiry")],
    ["Status",`<span class="badge ${q.status==="new"?"pub":"draft"}">${esc(q.status||"new")}</span>`],
    ["Received",esc(fmt(q.created_at))]
  ]);
  openModal(q.enquiry_type==="admission"?"Admission enquiry":"Contact enquiry",
    details+
    `<div class="modal-message"><strong>${q.enquiry_type==="admission"?"Application details & message":"Visitor message"}</strong><br><br>${esc(message).replace(/\n/g,"<br>")}</div>`+
    `<div class="modal-actions">${emailButton}${callButton}</div>`
  );
  await client.from("enquiries").update({status:"read"}).eq("id",q.id);
  loadEnquiries();
}

async function deleteEnquiry(id){
  if(!confirm("Delete this enquiry permanently?"))return;
  const {error}=await client.from("enquiries").delete().eq("id",id);
  if(error)showNotice(error.message,"error");else{showNotice("Enquiry deleted.","success");loadEnquiries();}
}

async function settingsPage(){
  await requireAdmin();initNav();loadSettings();
  document.getElementById("settingsForm")?.addEventListener("submit",saveSettings);
}
async function loadSettings(){
  const {data,error}=await client.from("website_settings").select("*").eq("id",1).single();if(error){showNotice(error.message,"error");return;}
  const map={schoolName:"school_name",logoUrl:"logo_url",phone:"phone",email:"email",address:"address",facebook:"facebook_url",instagram:"instagram_url",youtube:"youtube_url",principal:"principal_message"};
  Object.entries(map).forEach(([id,key])=>{const el=document.getElementById(id);if(el)el.value=data[key]||"";});
}
async function saveSettings(e){
  e.preventDefault();const record={school_name:schoolName.value.trim(),logo_url:logoUrl.value.trim(),phone:phone.value.trim(),email:email.value.trim(),address:address.value.trim(),facebook_url:facebook.value.trim(),instagram_url:instagram.value.trim(),youtube_url:youtube.value.trim(),principal_message:principal.value.trim()};
  const {error}=await client.from("website_settings").update(record).eq("id",1);if(error){showNotice(error.message,"error");return;}showNotice("School information saved.","success");
}

// Single delegated listener for every data-admin-action button (table View/Edit/Delete,
// modal View->Edit/Delete, and the media picker). Buttons carry data-type + data-id; the
// matching record is looked up from __NamuAdminRecords rather than re-fetched.
const __viewHandlers = {posts:viewPost, announcements:viewAnnouncement, events:viewEvent, gallery:viewGallery, enquiries:viewEnquiry};
const __editHandlers = {posts:editPost, announcements:editAnnouncement, events:editEvent};
const __deleteHandlers = {posts:deletePost, announcements:deleteAnnouncement, events:deleteEvent, gallery:deleteGallery, enquiries:deleteEnquiry};

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-admin-action]");
  if (!btn) return;
  const action = btn.dataset.adminAction;
  const type = btn.dataset.type;
  const id = btn.dataset.id;

  if (action === "select-media") {
    const record = __NamuAdminRecords.gallery.get(id);
    if (record) selectMedia(record, btn.dataset.target, btn.dataset.preview);
    return;
  }

  const record = type ? __NamuAdminRecords[type]?.get(id) : null;

  if (action === "view" && record) __viewHandlers[type]?.(record);
  else if (action === "edit" && record) __editHandlers[type]?.(record);
  else if (action === "modal-edit" && record) { closeModal(); __editHandlers[type]?.(record); }
  else if (action === "delete") __deleteHandlers[type]?.(id);
  else if (action === "modal-delete") { closeModal(); __deleteHandlers[type]?.(id); }
});

window.NamuAdmin={dashboard,postsPage,announcementsPage,eventsPage,galleryPage,settingsPage,enquiriesPage};


// Explicit global exports for CSP-safe delegated actions.
window.viewPost = viewPost;
window.editPost = editPost;
window.deletePost = deletePost;
window.viewAnnouncement = viewAnnouncement;
window.editAnnouncement = editAnnouncement;
window.deleteAnnouncement = deleteAnnouncement;
window.viewEvent = viewEvent;
window.editEvent = editEvent;
window.deleteEvent = deleteEvent;
window.viewGallery = viewGallery;
window.deleteGallery = deleteGallery;
window.viewEnquiry = viewEnquiry;
window.deleteEnquiry = deleteEnquiry;
window.selectMedia = selectMedia;
