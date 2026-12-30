"use strict";

const printRoot = document.querySelector("[data-request-id]");
const printButton = document.querySelector("#printBadge");
const markButton = document.querySelector("#markPrinted");
const status = document.querySelector("#printStatus");

if (printRoot && printButton && markButton && status) {
  const requestId = printRoot.dataset.requestId;
  printButton.addEventListener("click", () => window.print());
  markButton.addEventListener("click", async () => {
    markButton.disabled = true;
    status.textContent = "جارٍ تسجيل الطباعة…";
    try {
      const response = await fetch("/api/admin/requests/" + encodeURIComponent(requestId) + "/printed", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Accept": "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "print_status_update_failed");
      status.textContent = "تم تسجيل الباج كمطبوع.";
    } catch {
      status.textContent = "تعذر تسجيل الطباعة. تحقق من الاتصال والصلاحية ثم أعد المحاولة.";
      markButton.disabled = false;
    }
  });
}
