(() => {
  "use strict";
  const CONSENT_KEY = "babylon_analytics_consent_v1";
  let analyticsInstance = null;

  function setStatus(message) {
    const status = document.querySelector("#analyticsConsentStatus");
    if (status) status.textContent = message;
  }

  async function startAnalytics() {
    if (analyticsInstance) return true;
    const response = await fetch("/api/public/push-config", {
      method: "GET",
      headers: { "Accept": "application/json" },
      cache: "no-store",
      credentials: "same-origin"
    });
    if (!response.ok) throw new Error("Firebase configuration is unavailable.");
    const payload = await response.json();
    if (!payload.firebase || !payload.firebase.measurementId) {
      setStatus("إعدادات Firebase Analytics غير مكتملة. التحليلات متوقفة حالياً.");
      return false;
    }
    const [{ initializeApp, getApps }, { getAnalytics, isSupported, setConsent }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.0.0/firebase-analytics.js")
    ]);
    if (!(await isSupported())) {
      setStatus("التحليلات غير مدعومة في هذا المتصفح.");
      return false;
    }
    const app = getApps().length ? getApps()[0] : initializeApp(payload.firebase);
    analyticsInstance = getAnalytics(app);
    // Firebase Web SDK setConsent accepts one ConsentSettings object (not an Analytics instance).
    // The SDK is imported only after opt-in, so initialization cannot occur before consent.
    setConsent({
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    return true;
  }

  function buildConsentPanel() {
    if (document.querySelector("#analyticsConsentPanel")) return;
    const panel = document.createElement("section");
    panel.id = "analyticsConsentPanel";
    panel.className = "notice";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "إعدادات الخصوصية والتحليلات");
    panel.style.cssText = "position:fixed;z-index:10000;inset:auto 12px 12px 12px;max-width:680px;margin:auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:16px;box-shadow:0 8px 30px #0002;color:#172033";
    const title = document.createElement("strong");
    title.textContent = "خصوصية الاستخدام";
    const description = document.createElement("p");
    description.textContent = "يمكنك السماح بإحصاءات استخدام عامة لتحسين أداء المنصة. لن نرسل الأسماء أو الأرقام الوظيفية أو الوطنية أو أرقام الهواتف أو الصور أو بيانات الباج إلى Google Analytics. يمكنك الرفض دون التأثير على أي وظيفة.";
    description.style.cssText = "line-height:1.7;margin:8px 0";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.textContent = "موافقة على التحليلات";
    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "secondary";
    reject.textContent = "رفض";
    const status = document.createElement("span");
    status.id = "analyticsConsentStatus";
    status.className = "muted";
    status.setAttribute("role", "status");
    actions.append(accept, reject);
    panel.append(title, description, actions, status);
    document.body.append(panel);

    accept.addEventListener("click", async () => {
      accept.disabled = true;
      try {
        if (!(await startAnalytics())) {
          accept.disabled = false;
          return;
        }
        try { localStorage.setItem(CONSENT_KEY, "granted"); } catch {}
        panel.remove();
      } catch {
        accept.disabled = false;
        setStatus("تعذر تفعيل التحليلات. ستبقى متوقفة ويمكنك متابعة استخدام المنصة.");
      }
    });
    reject.addEventListener("click", () => {
      try { localStorage.setItem(CONSENT_KEY, "denied"); } catch {}
      panel.remove();
    });
  }

  async function initialize() {
    let consent = null;
    try { consent = localStorage.getItem(CONSENT_KEY); } catch {}
    if (consent === "granted") {
      try { await startAnalytics(); } catch { /* Analytics must never block the portal. */ }
      return;
    }
    if (consent !== "denied") buildConsentPanel();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
