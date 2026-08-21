// Public contact/admission form handler for Namu Legacy Schools.
document.addEventListener("DOMContentLoaded", () => {
  if (!window.NamuCMS?.configured) return;
  document.querySelectorAll("form[data-enquiry-form]").forEach(form => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button=form.querySelector('button[type="submit"]');
      const original=button?.textContent;
      if(button){button.disabled=true;button.textContent="Sending…";}
      const data=new FormData(form);
      const payload={
        enquiry_type: form.dataset.enquiryForm || "contact",
        name:String(data.get("name")||"").trim(),
        email:String(data.get("email")||"").trim()||null,
        phone:String(data.get("phone")||"").trim()||null,
        subject:String(data.get("subject")||"").trim()||null,
        message:String(data.get("message")||"").trim()
      };
      try{
        const {error}=await NamuCMS.client.from("enquiries").insert(payload);
        if(error)throw error;
        form.reset();
        let success=form.querySelector("[data-form-success]");
        if(!success){success=document.createElement("div");success.dataset.formSuccess="";success.className="notice success";form.prepend(success);}
        success.textContent="Thank you. Your message has been sent to Namu Legacy Schools.";
      }catch(error){
        let msg=form.querySelector("[data-form-error]");
        if(!msg){msg=document.createElement("div");msg.dataset.formError="";msg.className="notice error";form.prepend(msg);}
        msg.textContent="We could not send your message right now. Please try again or use the school phone number.";
      }finally{if(button){button.disabled=false;button.textContent=original;}}
    });
  });
});
