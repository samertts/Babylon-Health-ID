(() => {
  "use strict";
  const PREFERENCE_KEY = "babylon_analytics_preference_v1";
  const LEGACY_CONSENT_KEY = "babylon_analytics_consent_v1";
  let analyticsInstance = null;
  let setCollectionEnabledFn = null;
  let logEventFn = null;

  function getPreference() {
    try {
      const current = localStorage.getItem(PREFERENCE_KEY);
      if (current) return current;
      const legacy = localStorage.getItem(LEGACY_CONSENT_KEY);
      if (legacy === "denied") return "disabled";
      if (legacy === "granted") return "owner-authorized";
    } catch {}
    return "owner-authorized";
  }

  function setPreference(value) {
    try {
      localStorage.setItem(PREFERENCE_KEY, value);
      localStorage.removeItem(LEGACY_CONSENT_KEY);
    } catch {}
  }

  function setStatus(message) {
    const status = document.querySelector("#analyticsConsentStatus");
    if (status) status.textContent = message;
  }

  function safePagePath() {
    const path = location.pathname;
    if (path === "/" || path === "/index.html") return "/";
    if (/^\/(login|register|portal|admin|badge|privacy)\/?$/.test(path)) {
      return path.replace(/\/$/, "") || "/";
    }
    return "/other";
  }

  function recordPageView() {
    if (!analyticsInstance || !logEventFn) return;
    const path = safePagePath();
    logEventFn(analyticsInstance, "page_view", {
      page_title: "Al-Hashimiyah Health Sector ID",
      page_location: location.origin + path,
      page_path: path
    });
  }

  async function startAnalytics() {
    if (analyticsInstance) {
      setCollectionEnabledFn?.(analyticsInstance, true);
      recordPageView();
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
    const [{ initializeApp, getApps }, { initializeAnalytics, isSupported, setAnalyticsCollectionEnabled, logEvent }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js")
    ]);
    if (!(await isSupported())) {
      setStatus("التحليلات غير مدعومة في هذا المتصفح.");
      return false;
    }
    const app = getApps().length ? getApps()[0] : initializeApp(payload.firebase);
    analyticsInstance = initializeAnalytics(app, { config: { send_page_view: false } });
    setCollectionEnabledFn = setAnalyticsCollectionEnabled;
    logEventFn = logEvent;
    setCollectionEnabledFn(analyticsInstance, true);
    recordPageView();
    return true;
  }

  function stopAnalytics() {
    if (analyticsInstance) setCollectionEnabledFn?.(analyticsInstance, false);
    setPreference("disabled");
    setStatus("تم إيقاف التحليلات على هذا المتصفح.");
  }

  function ensurePrivacyButton() {
    if (document.querySelector("#analyticsPrivacySettings")) return;
    const button = document.createElement("button");
    button.id = "analyticsPrivacySettings";
    button.type = "button";
    button.textContent = "إعدادات الخصوصية";
    button.setAttribute("aria-label", "إعدادات الخصوصية والتحليلات");
    button.style.cssText = "position:fixed;z-index:9998;left:12px;bottom:12px;padding:8px 12px;border:1px solid #94a3b8;border-radius:9px;background:#fff;color:#172033;font:13px Tahoma,Arial,sans-serif;box-shadow:0 3px 12px #0002";
    button.addEventListener("click", buildPrivacyPanel);
    document.body.append(button);
  }

  function buildPrivacyPanel() {
    if (document.querySelector("#analyticsConsentPanel")) return;
    let enabled = getPreference() !== "disabled";
    const panel = document.createElement("section");
    panel.id = "analyticsConsentPanel";
    panel.className = "notice";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "إعدادات الخصوصية والتحليلات");
    panel.style.cssText = "position:fixed;z-index:10000;inset:auto 12px 62px 12px;max-width:680px;margin:auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:16px;box-shadow:0 8px 30px #0002;color:#172033";
    const title = document.createElement("strong");
    title.textContent = "خصوصية الاستخدام";
    const description = document.createElement("p");
    description.textContent = "فعّل مالك المنصة إحصاءات استخدام عامة لتحسين الخدمة وقياس الأداء. قد تجمع Google معلومات تقنية ومعرّفات استخدام عامة، لكن المنصة لا ترسل الأسماء أو الأرقام الوظيفية أو الوطنية أو الهواتف أو الصور أو تفاصيل الباج. يمكنك إيقاف التحليلات على هذا المتصفح دون التأثير على أي وظيفة.";
    description.style.cssText = "line-height:1.7;margin:8px 0";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.textContent = enabled ? "إيقاف التحليلات" : "تفعيل التحليلات";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "secondary";
    close.textContent = "إغلاق";
    const status = document.createElement("span");
    status.id = "analyticsConsentStatus";
    status.className = "muted";
    status.setAttribute("role", "status");
    actions.append(toggle, close);
    panel.append(title, description, actions, status);
    document.body.append(panel);

    toggle.addEventListener("click", async () => {
      toggle.disabled = true;
      if (enabled) {
        stopAnalytics();
        enabled = false;
        toggle.textContent = "تفعيل التحليلات";
        toggle.disabled = false;
        return;
      }
      try {
        if (!(await startAnalytics())) {
          toggle.disabled = false;
          return;
        }
        setPreference("owner-authorized");
        enabled = true;
        toggle.textContent = "إيقاف التحليلات";
        toggle.disabled = false;
      } catch {
        toggle.disabled = false;
        setStatus("تعذر تفعيل التحليلات. يمكنك متابعة استخدام المنصة بصورة طبيعية.");
      }
    });
    close.addEventListener("click", () => panel.remove());
  }

  async function initialize() {
    ensurePrivacyButton();
    if (getPreference() === "disabled") return;
    try {
      if (await startAnalytics()) setPreference("owner-authorized");
    } catch {
      // Analytics failure must never block the portal or employee workflows.
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
