(() => {
  "use strict";
  const CONSENT_KEY = "babylon_analytics_consent_v1";
  let analyticsInstance = null;
  let setConsentFn = null;
  let setCollectionEnabledFn = null;
  let logEventFn = null;

  const grantedConsent = {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied"
  };
  const deniedConsent = {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied"
  };

  function getConsent() {
    try { return localStorage.getItem(CONSENT_KEY); } catch { return null; }
  }

  function setStoredConsent(value) {
    try { localStorage.setItem(CONSENT_KEY, value); } catch {}
  }

  function setStatus(message) {
    const status = document.querySelector("#analyticsConsentStatus");
    if (status) status.textContent = message;
  }

  async function startAnalytics() {
    if (analyticsInstance) {
      setConsentFn?.(grantedConsent);
      setCollectionEnabledFn?.(analyticsInstance, true);
      logEventFn?.(analyticsInstance, "page_view", {
        page_title: document.title,
        page_location: location.origin + location.pathname,
        page_path: location.pathname
      });
      return true;
    }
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
    const [{ initializeApp, getApps }, { initializeAnalytics, isSupported, setConsent, setAnalyticsCollectionEnabled, logEvent }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js")
    ]);
    if (!(await isSupported())) {
      setStatus("التحليلات غير مدعومة في هذا المتصفح.");
      return false;
    }
    const app = getApps().length ? getApps()[0] : initializeApp(payload.firebase);
    // Disable automatic page_view so no event can be emitted before consent is applied.
    analyticsInstance = initializeAnalytics(app, { config: { send_page_view: false } });
    setConsentFn = setConsent;
    setCollectionEnabledFn = setAnalyticsCollectionEnabled;
    logEventFn = logEvent;
    setConsentFn(grantedConsent);
    setCollectionEnabledFn(analyticsInstance, true);
    logEventFn(analyticsInstance, "page_view", {
      page_title: document.title,
      page_location: location.origin + location.pathname,
      page_path: location.pathname
    });
    return true;
  }

  function stopAnalytics() {
    if (analyticsInstance) {
      setCollectionEnabledFn?.(analyticsInstance, false);
      setConsentFn?.(deniedConsent);
    }
    setStoredConsent("denied");
  }

  function ensurePrivacyButton() {
    if (document.querySelector("#analyticsPrivacySettings")) return;
    const button = document.createElement("button");
    button.id = "analyticsPrivacySettings";
    button.type = "button";
    button.textContent = "إعدادات الخصوصية";
    button.setAttribute("aria-label", "تغيير إعدادات الخصوصية والتحليلات");
    button.style.cssText = "position:fixed;z-index:9998;left:12px;bottom:12px;padding:8px 12px;border:1px solid #94a3b8;border-radius:9px;background:#fff;color:#172033;font:13px Tahoma,Arial,sans-serif;box-shadow:0 3px 12px #0002";
    button.addEventListener("click", buildConsentPanel);
    document.body.append(button);
  }

  function buildConsentPanel() {
    if (document.querySelector("#analyticsConsentPanel")) return;
    const currentConsent = getConsent();
    const panel = document.createElement("section");
    panel.id = "analyticsConsentPanel";
    panel.className = "notice";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "إعدادات الخصوصية والتحليلات");
    panel.style.cssText = "position:fixed;z-index:10000;inset:auto 12px 62px 12px;max-width:680px;margin:auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:16px;box-shadow:0 8px 30px #0002;color:#172033";
    const title = document.createElement("strong");
    title.textContent = "خصوصية الاستخدام";
    const description = document.createElement("p");
    description.textContent = "يمكنك السماح بإحصاءات استخدام عامة لتحسين أداء المنصة. لن نرسل الأسماء أو الأرقام الوظيفية أو الوطنية أو أرقام الهواتف أو الصور أو بيانات الباج إلى Google Analytics. يمكنك الرفض دون التأثير على أي وظيفة، وتغيير اختيارك لاحقاً من إعدادات الخصوصية.";
    description.style.cssText = "line-height:1.7;margin:8px 0";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.textContent = currentConsent === "granted" ? "الإبقاء على الموافقة" : "السماح بالتحليلات";
    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "secondary";
    reject.textContent = currentConsent === "granted" ? "سحب الموافقة وإيقاف التحليلات" : "رفض";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "secondary";
    close.textContent = "إغلاق";
    const status = document.createElement("span");
    status.id = "analyticsConsentStatus";
    status.className = "muted";
    status.setAttribute("role", "status");
    actions.append(accept, reject, close);
    panel.append(title, description, actions, status);
    document.body.append(panel);

    accept.addEventListener("click", async () => {
      accept.disabled = true;
      try {
        if (!(await startAnalytics())) {
          accept.disabled = false;
          return;
        }
        setStoredConsent("granted");
        panel.remove();
      } catch {
        accept.disabled = false;
        setStatus("تعذر تفعيل التحليلات. ستبقى متوقفة ويمكنك متابعة استخدام المنصة.");
      }
    });
    reject.addEventListener("click", () => {
      stopAnalytics();
      panel.remove();
    });
    close.addEventListener("click", () => panel.remove());
  }

  async function initialize() {
    ensurePrivacyButton();
    const consent = getConsent();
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
