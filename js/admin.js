const esc = NamuCMS.escapeHtml;
const client = NamuCMS.client;

// In-memory cache of the records currently rendered in each admin table, keyed by row id.
// Populated by loadPosts/loadEvents/loadGallery/loadEnquiries/chooseMedia,
// and read by the delegated click handler below so view/edit/delete buttons don't need to
// re-fetch or embed full records in data-* attributes.
const __NamuAdminRecords = {
  posts: new Map(),
  events: new Map(),
  announcements: new Map(),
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

// Finds the exact button that triggered a submit (works even when the button lives
// outside the <form> and is linked via the form="..." attribute, as on Website Settings)
// and puts it into a busy state. Pair with a try/finally so it's always restored.
function busyButton(e, form, busyText){
  const btn = e.submitter || form?.querySelector('button[type="submit"]');
  return NamuCMS.setButtonBusy(btn, busyText);
}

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
  const tables=["posts","events","announcements","gallery"];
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
  const restore=busyButton(e,document.getElementById("postForm"),"Saving…");
  try{
    const id=document.getElementById("postId").value;
    const existing=id?__NamuAdminRecords.posts.get(id):null;
    const title=document.getElementById("title").value.trim();
    const record={title,slug:document.getElementById("slug").value.trim()||slug(title),excerpt:document.getElementById("excerpt").value.trim(),
      content:document.getElementById("content").value.trim(),category:document.getElementById("category").value.trim()||"News",
      author:document.getElementById("author").value.trim(),status:document.getElementById("status").value,
      featured_image:document.getElementById("imageUrl").value.trim()||null};
    // Keep the original publish date on every edit; only stamp a fresh one the
    // first time a post becomes published (new post, or a draft going live).
    if(record.status==="published") record.published_at=existing?.published_at||new Date().toISOString();
    const res=id?await client.from("posts").update(record).eq("id",id):await client.from("posts").insert(record);
    if(res.error){showNotice(res.error.message,"error");return;}
    showNotice("Post saved.","success");resetPostForm();loadPosts();
  } finally { restore(); }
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
  e.preventDefault();
  const restore=busyButton(e,document.getElementById("eventForm"),"Saving…");
  try{
    const id=document.getElementById("eventId").value;const status=document.getElementById("eStatus").value;
    const record={title:document.getElementById("eTitle").value.trim(),description:document.getElementById("eDescription").value.trim(),event_date:document.getElementById("eventDate").value,event_time:document.getElementById("eventTime").value.trim(),location:document.getElementById("location").value.trim(),image_url:document.getElementById("eventImage").value.trim()||null,status};
    const res=id?await client.from("events").update(record).eq("id",id):await client.from("events").insert(record);
    if(res.error){showNotice(res.error.message,"error");return;}showNotice("Event saved.","success");resetEvent();loadEvents();
  } finally { restore(); }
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
  const restore=busyButton(e,document.getElementById("galleryForm"),"Uploading…");
  try{showNotice("Uploading image...");const url=await NamuCMS.uploadImage(file,"gallery");const {error}=await client.from("gallery").insert({album:document.getElementById("album").value.trim()||"General",title:document.getElementById("galleryTitle").value.trim(),description:document.getElementById("galleryDescription").value.trim(),image_url:url});if(error)throw error;showNotice("Image uploaded.","success");document.getElementById("galleryForm").reset();loadGallery();}catch(err){showNotice(err.message||"Upload failed.","error");} finally { restore(); }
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


async function announcementsPage(){
  await requireAdmin();initNav();loadAnnouncements();
  document.getElementById("announcementForm")?.addEventListener("submit",saveAnnouncement);
  document.getElementById("cancelAnnouncement")?.addEventListener("click",resetAnnouncement);
  document.querySelectorAll("#aTitle,#aMessage,#aPriority").forEach(el=>el.addEventListener("input",updateAnnouncementPreview));
  updateAnnouncementPreview();
}
function announcementStatus(a){
  if(a.status!=="published") return a.status||"draft";
  const now=Date.now();
  if(a.publish_at && new Date(a.publish_at).getTime()>now) return "scheduled";
  if(a.expires_at && new Date(a.expires_at).getTime()<=now) return "expired";
  return "published";
}
function announcementPreviewHtml(a={}){
  const priority=a.priority||"normal";
  const icon=priority==="urgent"?"!":priority==="important"?"✦":"📢";
  return `<div class="namu-announcement" data-priority="${esc(priority)}"><div class="namu-announcement__inner"><span class="namu-announcement__icon">${icon}</span><div class="namu-announcement__copy"><span class="namu-announcement__badge">${esc(priority)}</span><strong class="namu-announcement__title">${esc(a.title||"Your announcement title")}</strong><span class="namu-announcement__message"><span class="namu-announcement__ticker">${esc(a.message||"Your announcement message will appear here.")}</span></span></div><button class="namu-announcement__close" type="button" aria-label="Close preview">×</button></div></div>`;
}
function updateAnnouncementPreview(){
  const el=document.getElementById("announcementPreview"); if(!el)return;
  el.innerHTML=announcementPreviewHtml({title:document.getElementById("aTitle")?.value,message:document.getElementById("aMessage")?.value,priority:document.getElementById("aPriority")?.value});
  const banner=el.querySelector(".namu-announcement"); if(banner) NamuCMS.initAnnouncementTicker(banner);
}
async function loadAnnouncements(){
  const {data,error}=await client.from("announcements").select("*").order("created_at",{ascending:false});
  const body=document.getElementById("announcementRows"); if(!body)return;
  if(error){showNotice(error.message,"error");return;}
  __NamuAdminRecords.announcements.clear();(data||[]).forEach(a=>__NamuAdminRecords.announcements.set(a.id,a));
  body.innerHTML=(data||[]).map(a=>{const st=announcementStatus(a);return `<tr><td><strong>${esc(a.title)}</strong><br><small>${esc((a.message||"").slice(0,100))}</small></td><td><span class="priority-pill ${esc(a.priority||"normal")}">${esc(a.priority||"normal")}</span></td><td><span class="status-pill ${st}">${esc(st)}</span></td><td>${esc(fmt(a.publish_at||a.created_at))}</td><td>${a.expires_at?esc(fmt(a.expires_at)):"Never"}</td><td><button class="btn btn-outline btn-small" data-admin-action="edit" data-type="announcements" data-id="${a.id}">Edit</button> <button class="btn btn-danger btn-small" data-admin-action="delete" data-type="announcements" data-id="${a.id}">Delete</button></td></tr>`}).join("")||`<tr><td colspan="6" class="empty">No announcements yet.</td></tr>`;
}
function editAnnouncement(a){
  document.getElementById("announcementId").value=a.id;document.getElementById("aTitle").value=a.title||"";document.getElementById("aMessage").value=a.message||"";document.getElementById("aPriority").value=a.priority||"normal";document.getElementById("aStatus").value=a.status||"draft";document.getElementById("aPublishAt").value=a.publish_at?new Date(a.publish_at).toISOString().slice(0,16):"";document.getElementById("aExpiresAt").value=a.expires_at?new Date(a.expires_at).toISOString().slice(0,16):"";document.getElementById("announcementFormTitle").textContent="Edit announcement";updateAnnouncementPreview();scrollTo({top:0,behavior:"smooth"});
}
async function saveAnnouncement(e){
  e.preventDefault();
  const id=document.getElementById("announcementId").value;
  const record={title:document.getElementById("aTitle").value.trim(),message:document.getElementById("aMessage").value.trim(),priority:document.getElementById("aPriority").value,status:document.getElementById("aStatus").value,publish_at:document.getElementById("aPublishAt").value?new Date(document.getElementById("aPublishAt").value).toISOString():null,expires_at:document.getElementById("aExpiresAt").value?new Date(document.getElementById("aExpiresAt").value).toISOString():null};
  if(!record.title||!record.message){showNotice("Title and message are required.","error");return;}
  if(record.expires_at && record.publish_at && new Date(record.expires_at)<=new Date(record.publish_at)){showNotice("Expiry must be after publish time.","error");return;}
  const restore=busyButton(e,document.getElementById("announcementForm"),"Saving…");
  try{
    if(!id){ const {data:{user}}=await client.auth.getUser(); if(user) record.created_by=user.id; }
    const res=id?await client.from("announcements").update(record).eq("id",id):await client.from("announcements").insert(record);
    if(res.error){showNotice(res.error.message,"error");return;}showNotice("Announcement saved.","success");resetAnnouncement();loadAnnouncements();
  } finally { restore(); }
}
function resetAnnouncement(){document.getElementById("announcementForm")?.reset();document.getElementById("announcementId").value="";document.getElementById("announcementFormTitle").textContent="New announcement";document.getElementById("aPriority").value="normal";document.getElementById("aStatus").value="draft";updateAnnouncementPreview();}
function viewAnnouncement(a){openModal("Announcement details",detailRows([["Title",esc(a.title)], ["Message",esc(a.message).replace(/\n/g,"<br>")],["Priority",esc(a.priority||"normal")],["Status",esc(announcementStatus(a))],["Publish",esc(fmt(a.publish_at||a.created_at))],["Expires",a.expires_at?esc(fmt(a.expires_at)):"Never"]])+`<div class="modal-actions"><button class="btn btn-primary" data-admin-action="modal-edit" data-type="announcements" data-id="${a.id}">Edit announcement</button></div>`);}
async function deleteAnnouncement(id){if(!confirm("Delete this announcement permanently?"))return;const {error}=await client.from("announcements").delete().eq("id",id);if(error)showNotice(error.message,"error");else{showNotice("Announcement deleted.","success");loadAnnouncements();}}

async function settingsPage(){
  await requireAdmin();
  initNav();
  await loadSettings();
  document.getElementById("settingsForm")?.addEventListener("submit",saveSettings);
  document.getElementById("uploadLogo")?.addEventListener("click",uploadWebsiteLogo);
  document.getElementById("removeLogo")?.addEventListener("click",removeWebsiteLogo);
}
// The logo url that is actually saved in the database right now (as of the last
// load or successful save). Used so we only delete a Storage file once the new
// state is safely persisted — never on click, which could orphan a live reference
// if the admin removes/replaces the logo and then navigates away without saving.
let __savedLogoUrl="";
async function loadSettings(){
  const {data,error}=await client.from("website_settings").select("*").eq("id",1).maybeSingle();
  if(error){showNotice(error.message,"error");return;}
  const map={schoolName:"school_name",tagline:"tagline",logoUrl:"logo_url",phone:"phone",email:"email",address:"address",facebook:"facebook_url",instagram:"instagram_url",tiktok:"tiktok_url",youtube:"youtube_url"};
  Object.entries(map).forEach(([id,key])=>{const el=document.getElementById(id);if(el)el.value=data?.[key]||"";});
  __savedLogoUrl=data?.logo_url||"";
  renderWebsiteLogo(data?.logo_url);
}
function renderWebsiteLogo(url){
  const preview=document.getElementById("logoPreview");
  if(!preview)return;
  preview.innerHTML=url?`<img src="${esc(url)}" alt="School logo preview">`:`<span>No logo selected</span>`;
  const removeBtn=document.getElementById("removeLogo");
  if(removeBtn)removeBtn.hidden=!url;
}
function removeWebsiteLogo(){
  const url=document.getElementById("logoUrl")?.value;
  if(!url)return;
  if(!confirm("Remove the current logo? It will be deleted from the media library once you save Identity."))return;
  // Only clear the field here — the file itself is deleted from Storage in
  // saveSettings(), after the database row no longer points to it.
  document.getElementById("logoUrl").value="";
  renderWebsiteLogo("");
  showNotice("Logo removed. Save Identity to apply it.","success");
}
async function uploadWebsiteLogo(){
  const chooser=document.createElement("input");
  chooser.type="file"; chooser.accept="image/png,image/jpeg,image/webp,image/svg+xml";
  chooser.addEventListener("change",async()=>{
    const file=chooser.files?.[0]; if(!file)return;
    try{
      showNotice("Uploading logo…");
      const url=await NamuCMS.uploadImage(file,"branding");
      document.getElementById("logoUrl").value=url;
      renderWebsiteLogo(url);
      showNotice("Logo uploaded. Save Identity to apply it.","success");
    }catch(err){showNotice(err.message||"Logo upload failed.","error");}
  });
  chooser.click();
}
async function saveSettings(e){
  e.preventDefault();
  const restore=busyButton(e,document.getElementById("settingsForm"),"Saving…");
  try{
    const value=id=>document.getElementById(id)?.value.trim()||"";
    const record={
      school_name:value("schoolName"),logo_url:value("logoUrl"),tagline:value("tagline"),
      phone:value("phone"),email:value("email"),address:value("address"),
      facebook_url:value("facebook"),instagram_url:value("instagram"),tiktok_url:value("tiktok"),youtube_url:value("youtube")
    };
    const {error}=await client.from("website_settings").update(record).eq("id",1);
    if(error){showNotice(error.message,"error");return;}
    // The database now reflects the new (or cleared) logo. If it replaced or
    // removed a previous file, that old file is no longer referenced anywhere
    // (logo isn't used by posts/events/gallery), so it's safe to delete now.
    if(__savedLogoUrl && __savedLogoUrl!==record.logo_url) await NamuCMS.deleteStorageFileFromUrl(__savedLogoUrl);
    __savedLogoUrl=record.logo_url;
    showNotice("Website settings saved.","success");
  } finally { restore(); }
}

// Single delegated listener for every data-admin-action button (table View/Edit/Delete,
// modal View->Edit/Delete, and the media picker). Buttons carry data-type + data-id; the
// matching record is looked up from __NamuAdminRecords rather than re-fetched.
const __viewHandlers = {posts:viewPost, events:viewEvent, announcements:viewAnnouncement, gallery:viewGallery, enquiries:viewEnquiry};
const __editHandlers = {posts:editPost, events:editEvent, announcements:editAnnouncement};
const __deleteHandlers = {posts:deletePost, events:deleteEvent, announcements:deleteAnnouncement, gallery:deleteGallery, enquiries:deleteEnquiry};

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

window.NamuAdmin={dashboard,postsPage,eventsPage,announcementsPage,galleryPage,settingsPage,enquiriesPage,mediaPage};


// Explicit global exports for CSP-safe delegated actions.
window.viewPost = viewPost;
window.editPost = editPost;
window.deletePost = deletePost;
window.viewEvent = viewEvent;
window.editEvent = editEvent;
window.deleteEvent = deleteEvent;
window.viewAnnouncement = viewAnnouncement;
window.editAnnouncement = editAnnouncement;
window.deleteAnnouncement = deleteAnnouncement;
window.viewGallery = viewGallery;
window.deleteGallery = deleteGallery;
window.viewEnquiry = viewEnquiry;
window.deleteEnquiry = deleteEnquiry;
window.selectMedia = selectMedia;

// ---------------- Media Library ----------------
let __mediaItems = [];
let __mediaFilter = "all";
let __mediaSelected = new Set();

function mediaNormalizeUrl(url){
  if(!url)return "";
  try{return String(url).split("?")[0].replace(/\\/g,"/");}catch(_){return String(url);}
}

async function listAllSchoolImages(){
  const bucket = client.storage.from("school-images");
  const output = [];
  async function walk(prefix=""){
    let offset=0;
    while(true){
      const {data,error}=await bucket.list(prefix,{limit:1000,offset,sortBy:{column:"name",order:"asc"}});
      if(error)throw error;
      if(!data?.length)break;
      for(const item of data){
        const path = prefix ? `${prefix}/${item.name}` : item.name;
        if(item.id){
          const {data:urlData}=bucket.getPublicUrl(path);
          output.push({
            name:item.name,
            path,
            url:urlData?.publicUrl||"",
            metadata:item.metadata||{},
            created_at:item.created_at||null,
            updated_at:item.updated_at||null,
            last_accessed_at:item.last_accessed_at||null,
            folder:prefix.split("/")[0]||"general"
          });
        }else{
          await walk(path);
        }
      }
      if(data.length<1000)break;
      offset+=1000;
    }
  }
  await walk("");
  return output;
}

async function getMediaReferences(){
  const refs = new Map();
  const add = (url,label)=>{
    const key=mediaNormalizeUrl(url);
    if(!key)return;
    if(!refs.has(key))refs.set(key,[]);
    refs.get(key).push(label);
  };
  const [settings,posts,events,gallery]=await Promise.all([
    client.from("website_settings").select("logo_url").eq("id",1).maybeSingle(),
    client.from("posts").select("id,title,featured_image"),
    client.from("events").select("id,title,image_url"),
    client.from("gallery").select("id,title,album,image_url")
  ]);
  if(!settings.error) add(settings.data?.logo_url,"Website Settings → School Logo");
  if(!posts.error)(posts.data||[]).forEach(p=>add(p.featured_image,`News → ${p.title||"Untitled"}`));
  if(!events.error)(events.data||[]).forEach(e=>add(e.image_url,`Event → ${e.title||"Untitled"}`));
  if(!gallery.error)(gallery.data||[]).forEach(g=>add(g.image_url,`Gallery → ${g.title||g.album||"Untitled"}`));
  return refs;
}

async function loadMediaLibrary(){
  const grid=document.getElementById("mediaGrid");
  if(!grid)return;
  grid.innerHTML=`<div class="media-empty">Loading media…</div>`;
  __mediaSelected.clear(); updateMediaSelectionUI();
  try{
    const [files,refs]=await Promise.all([listAllSchoolImages(),getMediaReferences()]);
    __mediaItems=files.map(f=>({...f,used:refs.has(mediaNormalizeUrl(f.url)),references:refs.get(mediaNormalizeUrl(f.url))||[]}));
    renderMediaLibrary();
  }catch(error){
    grid.innerHTML=`<div class="media-empty">Could not load media: ${esc(error?.message||"Unknown error")}</div>`;
    showNotice(error?.message||"Could not load media.","error");
  }
}

function mediaMatches(item){
  const search=(document.getElementById("mediaSearch")?.value||"").trim().toLowerCase();
  if(search && !`${item.name} ${item.path}`.toLowerCase().includes(search))return false;
  if(__mediaFilter==="used" && !item.used)return false;
  if(__mediaFilter==="unused" && item.used)return false;
  if(["branding","gallery","posts","events"].includes(__mediaFilter) && item.folder!==__mediaFilter)return false;
  return true;
}

function renderMediaLibrary(){
  const grid=document.getElementById("mediaGrid"); if(!grid)return;
  const visible=__mediaItems.filter(mediaMatches);
  const used=__mediaItems.filter(x=>x.used).length;
  const unused=__mediaItems.length-used;
  const bytes=__mediaItems.reduce((n,x)=>n+Number(x.metadata?.size||0),0);
  document.getElementById("mediaTotal")?.replaceChildren(document.createTextNode(__mediaItems.length));
  document.getElementById("mediaUsed")?.replaceChildren(document.createTextNode(used));
  document.getElementById("mediaUnused")?.replaceChildren(document.createTextNode(unused));
  document.getElementById("mediaBytes")?.replaceChildren(document.createTextNode(NamuCMS.formatBytes(bytes)));
  const title=document.getElementById("mediaResultTitle");
  if(title)title.textContent=`${visible.length} ${visible.length===1?"file":"files"}`;
  if(!visible.length){grid.innerHTML=`<div class="media-empty">No media matches this filter.</div>`;return;}
  grid.innerHTML=visible.map(item=>{
    const selected=__mediaSelected.has(item.path);
    const size=NamuCMS.formatBytes(Number(item.metadata?.size||0));
    const safeName=esc(item.name);
    const status=item.used?`<span class="media-status used">Used</span>`:`<span class="media-status unused">Unused</span>`;
    return `<article class="media-card ${selected?"selected":""}">
      ${!item.used?`<input class="media-check" type="checkbox" aria-label="Select ${safeName}" data-media-select="${esc(item.path)}" ${selected?"checked":""}>`:""}
      <button type="button" data-media-action="view" data-media-path="${esc(item.path)}" style="border:0;background:none;padding:0;width:100%;cursor:pointer"><img class="media-thumb" src="${esc(item.url)}" alt="${safeName}" loading="lazy"></button>
      <div class="media-card-body"><div class="media-name" title="${safeName}">${safeName}</div><div class="media-meta">${esc(item.folder)} · ${size}</div>${status}
      <div class="media-actions"><button class="btn btn-outline btn-small" type="button" data-media-action="view" data-media-path="${esc(item.path)}">Details</button>${!item.used?`<button class="btn btn-danger btn-small" type="button" data-media-action="delete" data-media-path="${esc(item.path)}">Delete</button>`:""}</div></div>
    </article>`;
  }).join("");
  grid.querySelectorAll("[data-media-select]").forEach(cb=>cb.addEventListener("change",()=>{
    const path=cb.dataset.mediaSelect; if(cb.checked)__mediaSelected.add(path); else __mediaSelected.delete(path); updateMediaSelectionUI();
    cb.closest(".media-card")?.classList.toggle("selected",cb.checked);
  }));
}

function updateMediaSelectionUI(){
  const btn=document.getElementById("deleteSelectedMedia");
  if(btn)btn.disabled=__mediaSelected.size===0;
}

function mediaView(path){
  const item=__mediaItems.find(x=>x.path===path); if(!item)return;
  const refs=item.references.length?`<ul class="media-used-list">${item.references.map(r=>`<li>${esc(r)}</li>`).join("")}</ul>`:`<p class="media-meta">This file is not referenced by the CMS and is safe to delete.</p>`;
  openModal("Media details",`<div class="media-detail-grid"><img src="${esc(item.url)}" alt="${esc(item.name)}"><div class="media-detail-list"><div><b>Filename</b><span>${esc(item.name)}</span></div><div><b>Path</b><span>${esc(item.path)}</span></div><div><b>Folder</b><span>${esc(item.folder)}</span></div><div><b>Size</b><span>${esc(NamuCMS.formatBytes(Number(item.metadata?.size||0)))}</span></div><div><b>Type</b><span>${esc(item.metadata?.mimetype||"image")}</span></div><div><b>Status</b><span>${item.used?"Used by the website":"Unused"}</span></div></div></div>${item.used?`<strong style="display:block;margin-top:18px">Currently used by</strong>${refs}`:`<div class="media-actions"><button class="btn btn-danger" type="button" data-media-modal-delete="${esc(item.path)}">Delete permanently</button></div>`}`);
  document.querySelector("[data-media-modal-delete]")?.addEventListener("click",()=>{closeModal();deleteMediaPath(path);});
}

async function deleteMediaPath(path){
  const item=__mediaItems.find(x=>x.path===path); if(!item)return;
  if(item.used){showNotice("This image is currently in use and cannot be deleted.","error");return;}
  if(!confirm(`Delete ${item.name} permanently from Storage? This cannot be undone.`))return;
  try{
    const {error}=await client.storage.from("school-images").remove([path]);
    if(error)throw error;
    showNotice("Media deleted successfully.","success");
    await loadMediaLibrary();
  }catch(error){showNotice(error?.message||"Could not delete media.","error");}
}

async function deleteSelectedMedia(){
  const items=__mediaItems.filter(x=>__mediaSelected.has(x.path) && !x.used);
  if(!items.length){showNotice("Select unused media to delete.","error");return;}
  if(!confirm(`Delete ${items.length} selected image${items.length===1?"":"s"} permanently from Storage? This cannot be undone.`))return;
  try{
    const {error}=await client.storage.from("school-images").remove(items.map(x=>x.path));
    if(error)throw error;
    showNotice(`${items.length} media file${items.length===1?"":"s"} deleted successfully.`,"success");
    await loadMediaLibrary();
  }catch(error){showNotice(error?.message||"Could not delete selected media.","error");}
}

async function uploadMediaLibrary(){
  const chooser=document.createElement("input"); chooser.type="file"; chooser.accept="image/*"; chooser.multiple=true;
  chooser.addEventListener("change",async()=>{
    const files=Array.from(chooser.files||[]); if(!files.length)return;
    try{
      let done=0;
      for(const file of files){showNotice(`Uploading ${done+1} of ${files.length}…`);await NamuCMS.uploadImage(file,"media");done++;}
      showNotice(`${done} media file${done===1?"":"s"} uploaded.`,"success");
      await loadMediaLibrary();
    }catch(error){showNotice(error?.message||"Upload failed.","error");}
  });
  chooser.click();
}

async function mediaPage(){
  await requireAdmin(); initNav();
  document.getElementById("refreshMedia")?.addEventListener("click",loadMediaLibrary);
  document.getElementById("uploadMedia")?.addEventListener("click",uploadMediaLibrary);
  document.getElementById("deleteSelectedMedia")?.addEventListener("click",deleteSelectedMedia);
  document.getElementById("mediaSearch")?.addEventListener("input",renderMediaLibrary);
  document.querySelectorAll("[data-media-filter]").forEach(btn=>btn.addEventListener("click",()=>{
    __mediaFilter=btn.dataset.mediaFilter||"all";
    document.querySelectorAll("[data-media-filter]").forEach(b=>b.classList.toggle("active",b===btn));
    renderMediaLibrary();
  }));
  document.getElementById("selectAllMedia")?.addEventListener("click",()=>{
    document.querySelectorAll("[data-media-select]").forEach(cb=>{cb.checked=true;__mediaSelected.add(cb.dataset.mediaSelect);cb.closest(".media-card")?.classList.add("selected");});
    updateMediaSelectionUI();
  });
  document.getElementById("mediaGrid")?.addEventListener("click",e=>{
    const btn=e.target.closest("[data-media-action]"); if(!btn)return;
    const path=btn.dataset.mediaPath;
    if(btn.dataset.mediaAction==="view")mediaView(path);
    if(btn.dataset.mediaAction==="delete")deleteMediaPath(path);
  });
  await loadMediaLibrary();
}
