(() => {
  "use strict";
  let configPromise;
  let registrationPromise;
  let foregroundHandlerAdded = false;

  async function loadConfig() {
    if (!configPromise) {
      configPromise = fetch("/api/public/push-config", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : { enabled: false })
        .catch(() => ({ enabled: false }));
    }
    return configPromise;
  }

  async function getRegistration() {
    if (!("serviceWorker" in navigator)) throw new Error("هذا المتصفح لا يدعم إشعارات الويب.");
    if (!registrationPromise) registrationPromise = navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(async (registration) => {
      await navigator.serviceWorker.ready;
      const worker = registration.active || registration.waiting || registration.installing;
      worker?.postMessage({ type: "INIT_FCM" });
      return registration;
    });
    return registrationPromise;
  }

  async function enable(verificationToken) {
    if (!verificationToken) throw new Error("انتهت جلسة التحقق. أعد مطابقة بياناتك.");
    if (!("Notification" in window)) throw new Error("المتصفح لا يدعم الإشعارات.");
    const config = await loadConfig();
    if (!config.enabled || !config.firebase || !config.vapidKey) {
      throw new Error("خدمة الإشعارات لم تُهيأ بعد من مسؤول النظام.");
    }
    if (!window.firebase?.messaging) throw new Error("تعذر تحميل مكتبة الإشعارات. تحقق من الاتصال بالإنترنت.");
    const supported = await firebase.messaging.isSupported();
    if (!supported) throw new Error("إشعارات هذا المتصفح غير مدعومة حالياً. استخدم Chrome على Android.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("لم تمنح إذن الإشعارات. يمكنك تفعيله من إعدادات المتصفح.");
    if (!firebase.apps.length) firebase.initializeApp(config.firebase);
    const registration = await getRegistration();
    const worker = registration.active || registration.waiting || registration.installing;
    worker?.postMessage({ type: "INIT_FCM" });
    const messaging = firebase.messaging();
    const token = await messaging.getToken({
      vapidKey: config.vapidKey,
      serviceWorkerRegistration: registration
    });
    if (!token) throw new Error("لم يتمكن المتصفح من إنشاء رمز جهاز الإشعارات.");
    if (!foregroundHandlerAdded) {
      messaging.onMessage((payload) => {
        const title = payload.data?.title || "منصة الهويات الوظيفية";
        const body = payload.data?.body || "لديك تحديث جديد في طلب الباج.";
        if (Notification.permission === "granted") new Notification(title, { body, icon: "/icons/icon.svg" });
      });
      foregroundHandlerAdded = true;
    }
    const response = await fetch("/api/employee/push/register", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verification_token: verificationToken, fcm_token: token })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "تعذر ربط هذا الهاتف بحساب الموظف.");
    return result;
  }

  async function disable() {
    const config = await loadConfig();
    if (!config.enabled || !config.firebase) throw new Error("خدمة الإشعارات غير مهيأة حالياً.");
    if (!window.firebase?.messaging) throw new Error("تعذر تحميل مكتبة الإشعارات.");
    if (!firebase.apps.length) firebase.initializeApp(config.firebase);
    const registration = await getRegistration();
    const messaging = firebase.messaging();
    const token = await messaging.getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
    if (token) {
      const response = await fetch("/api/employee/push/unregister", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fcm_token: token })
      });
      if (!response.ok) throw new Error("تعذر إيقاف تسجيل الجهاز في الخادم.");
    }
    await messaging.deleteToken();
    return true;
  }

  async function install() {
    if (!window.__badgeInstallPrompt) throw new Error("من قائمة المتصفح اختر إضافة إلى الشاشة الرئيسية أو تثبيت التطبيق.");
    const promptEvent = window.__badgeInstallPrompt;
    window.__badgeInstallPrompt = null;
    await promptEvent.prompt();
    return promptEvent.userChoice;
  }

  window.BadgePush = { enable, disable, install, getRegistration };
  getRegistration().catch(() => {});
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    window.__badgeInstallPrompt = event;
    const button = document.querySelector("#installApp");
    if (button) button.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    const button = document.querySelector("#installApp");
    if (button) button.hidden = true;
  });
})();
