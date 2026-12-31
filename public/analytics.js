import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import { getAnalytics, isSupported, setConsent } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-analytics.js";

(() => {
  "use strict";
  const CONSENT_KEY = "babylon_analytics_consent_v1";
  const firebaseConfig = {
    apiKey: "AIzaSyBBxP9XpoqIPj1Yvx94SUXD5p4-SrMZtcc",
    authDomain: "babylon-health-id.firebaseapp.com",
    projectId: "babylon-health-id",
    storageBucket: "babylon-health-id.firebasestorage.app",
    messagingSenderId: "575751846531",
    appId: "1:575751846531:web:a3782c80b6db09033639b6",
    measurementId: "G-GHPE7L32HB"
  };

  let analyticsInstance = null;
  function setStatus(message) {
    const status = document.querySelector("#analyticsConsentStatus");
    if (status) status.textContent = message;
  }

  async function startAnalytics() {
    if (analyticsInstance) return true;
    if (!(await isSupported())) {
      setStatus("التحليلات غير مدعومة في هذا المتصفح.");
      return false;
    }
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    analyticsInstance = getAnalytics(app);
    setConsent(analyticsInstance, {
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
        if (!(await startAnalytics())) return;
        localStorage.setItem(CONSENT_KEY, "granted");
        panel.remove();
      } catch {
        accept.disabled = false;
        setStatus("تعذر تفعيل التحليلات. ستبقى متوقفة ويمكنك متابعة استخدام المنصة.");
      }
    });
    reject.addEventListener("click", () => {
      localStorage.setItem(CONSENT_KEY, "denied");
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
