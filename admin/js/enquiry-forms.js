// Namu Legacy public enquiry forms.
// Maps every public form field explicitly into the enquiries table.
document.addEventListener("DOMContentLoaded", () => {
  if (!window.NamuCMS?.configured) return;

  const get = (form, name) => String(new FormData(form).get(name) ?? "").trim();

  document.querySelectorAll("form[data-enquiry-form]").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      event.stopImmediatePropagation();

      const button = form.querySelector('button[type="submit"]');
      const original = button?.textContent || "Submit";
      if (button) { button.disabled = true; button.textContent = "Sending…"; }

      const type = form.dataset.enquiryForm === "admission" ? "admission" : "contact";
      const name = type === "admission" ? get(form,"parentName") : get(form,"name");
      const email = type === "admission" ? get(form,"parentEmail") : get(form,"cemail");
      const phone = type === "admission" ? get(form,"parentPhone") : get(form,"cphone");
      const subject = type === "admission"
        ? `Admission enquiry — ${get(form,"classApplying") || "New application"}`
        : get(form,"subject") || "General Inquiry";

      let message = "";
      if (type === "admission") {
        const child = get(form,"childName");
        const dob = get(form,"dob");
        const applying = get(form,"classApplying");
        const session = get(form,"session");
        const notes = get(form,"message");
        message = [
          "ADMISSION APPLICATION",
          "",
          `Parent / Guardian: ${name}`,
          `Phone: ${phone}`,
          `Email: ${email}`,
          `Child: ${child}`,
          `Date of birth: ${dob}`,
          `Class applying for: ${applying}`,
          `Academic session: ${session || "Not specified"}`,
          "",
          "Additional message:",
          notes || "No additional message provided."
        ].join("\n");
      } else {
        message = get(form,"cmessage");
      }

      const payload = {
        enquiry_type: type,
        name: name || "Website visitor",
        email: email || null,
        phone: phone || null,
        subject,
        message: message || "No message provided."
      };

      try {
        const { error } = await NamuCMS.client.from("enquiries").insert(payload);
        if (error) throw error;

        form.reset();
        const successBox = form.parentElement?.querySelector(".form-success");
        if (successBox) {
          successBox.textContent = type === "admission"
            ? "Thank you! Your application has been received. Our admissions team will contact you shortly."
            : "Thanks for reaching out! Your message has been sent to Namu Legacy Schools.";
          successBox.style.display = "block";
        }
      } catch (error) {
        const msg = document.createElement("div");
        msg.className = "notice error";
        msg.textContent = "We could not send your message right now. Please try again or use the school phone number.";
        form.prepend(msg);
        console.error("Namu enquiry submission failed:", error);
      } finally {
        if (button) { button.disabled = false; button.textContent = original; }
      }
    }, true);
  });
});
