import { initializeApp } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import {
  getMessaging, getToken, deleteToken, isSupported, onMessage
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js";

(() => {
  "use strict";
  let configPromise;
  let registrationPromise;
  let app = null;
  let messaging = null;
  let currentToken = null;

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
    if (!registrationPromise) {
      registrationPromise = navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(async (registration) => {
        await navigator.serviceWorker.ready;
        return registration;
      });
    }
    return registrationPromise;
  }

  async function getMessagingInstance(config) {
    if (!config.firebase || !config.vapidKey) throw new Error("إعدادات Firebase للمتصفح غير مكتملة.");
    if (!app) app = initializeApp(config.firebase);
    if (!messaging) {
      messaging = getMessaging(app);
      onMessage(messaging, (payload) => {
        if (Notification.permission !== "granted") return;
        const title = payload.data?.title || "منصة الهويات الوظيفية";
        const body = payload.data?.body || "لديك تحديث جديد في طلب الباج.";
        const target = payload.data?.url || "/";
        navigator.serviceWorker.ready
          .then((registration) => registration.showNotification(title, {
            body,
            icon: "/icons/icon.svg",
            badge: "/icons/icon.svg",
            data: { url: target },
            dir: "rtl",
            lang: "ar"
          }))
          .catch(() => {});
      });
    }
    return messaging;
  }

  async function enable(verificationToken) {
    if (!verificationToken) throw new Error("انتهت جلسة التحقق. أعد مطابقة بياناتك.");
    const config = await loadConfig();
    if (!config.enabled) throw new Error("خدمة الإشعارات لم تُهيأ بعد من مسؤول النظام.");
    if (!("Notification" in window)) throw new Error("المتصفح لا يدعم الإشعارات.");
    if (!(await isSupported())) throw new Error("إشعارات هذا المتصفح غير مدعومة حالياً. استخدم Chrome على Android.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("لم تمنح إذن الإشعارات. يمكنك تفعيله من إعدادات المتصفح.");
    const registration = await getRegistration();
    const instance = await getMessagingInstance(config);
    const token = await getToken(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
    if (!token || token.length < 40) throw new Error("لم يصدر Firebase رمز تسجيل صالحاً لهذا الجهاز.");
    const response = await fetch("/api/employee/push/register", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verification_token: verificationToken, token })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "تعذر ربط هذا الهاتف بحساب الموظف.");
    currentToken = token;
    return { registered: true, channel: "fcm_registration_token" };
  }

  async function disable(verificationToken) {
    if (!verificationToken) throw new Error("انتهت جلسة التحقق. أعد مطابقة بياناتك أولاً.");
    const config = await loadConfig();
    if (!config.enabled) throw new Error("خدمة الإشعارات غير مهيأة.");
    const registration = await getRegistration();
    const instance = await getMessagingInstance(config);
    const token = currentToken || await getToken(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
    if (!token) throw new Error("لا يوجد تسجيل إشعارات لهذا الجهاز.");
    const response = await fetch("/api/employee/push/unregister", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verification_token: verificationToken, token })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "تعذر إيقاف تسجيل الجهاز في الخادم.");
    await deleteToken(instance);
    currentToken = null;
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
  // Reattach the foreground message listener after reload without prompting for permission.
  if ("Notification" in window && Notification.permission === "granted") {
    Promise.all([loadConfig(), isSupported()])
      .then(([config, supported]) => supported && config.enabled ? getMessagingInstance(config) : null)
      .catch(() => {});
  }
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
