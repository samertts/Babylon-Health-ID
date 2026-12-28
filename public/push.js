import { initializeApp } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import {
  getMessaging, isSupported, onMessage, onRegistered, onUnregistered, register, unregister
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js";

(() => {
  "use strict";
  let configPromise;
  let registrationPromise;
  let app = null;
  let messaging = null;
  let currentFid = null;
  let fidWaiter = null;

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
        const worker = registration.active || registration.waiting || registration.installing;
        worker?.postMessage({ type: "INIT_FCM" });
        return registration;
      });
    }
    return registrationPromise;
  }

  async function getMessagingInstance(config) {
    if (!config.firebase || !config.vapidKey) {
      throw new Error("إعدادات Firebase للمتصفح غير مكتملة.");
    }
    if (!app) app = initializeApp(config.firebase);
    if (!messaging) {
      messaging = getMessaging(app);
      onRegistered(messaging, async (fid) => {
        currentFid = fid;
        if (!fidWaiter) return;
        const waiter = fidWaiter;
        fidWaiter = null;
        try {
          if (waiter.verificationToken) {
            const response = await fetch("/api/employee/push/register", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ verification_token: waiter.verificationToken, fid })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || "تعذر ربط هذا الهاتف بحساب الموظف.");
          }
          waiter.resolve(fid);
        } catch (error) {
          waiter.reject(error);
        }
      });
      onUnregistered(messaging, async (fid) => {
        currentFid = null;
        try {
          await fetch("/api/employee/push/unregister", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fid })
          });
        } catch {}
      });
      onMessage(messaging, (payload) => {
        const title = payload.data?.title || "منصة الهويات الوظيفية";
        const body = payload.data?.body || "لديك تحديث جديد في طلب الباج.";
        if (Notification.permission === "granted") new Notification(title, { body, icon: "/icons/icon.svg" });
      });
    }
    return messaging;
  }

  function waitForFid(verificationToken = null) {
    if (fidWaiter) throw new Error("هناك عملية تسجيل إشعارات قيد التنفيذ.");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (fidWaiter?.timer === timer) fidWaiter = null;
        reject(new Error("لم يصل معرّف الجهاز من Firebase. تحقق من الاتصال وحاول مجدداً."));
      }, 20000);
      fidWaiter = {
        verificationToken,
        resolve: (fid) => { clearTimeout(timer); resolve(fid); },
        reject: (error) => { clearTimeout(timer); reject(error); },
        timer
      };
    });
  }

  async function enable(verificationToken) {
    if (!verificationToken) throw new Error("انتهت جلسة التحقق. أعد مطابقة بياناتك.");
    if (!("Notification" in window)) throw new Error("المتصفح لا يدعم الإشعارات.");
    const supported = await isSupported();
    if (!supported) throw new Error("إشعارات هذا المتصفح غير مدعومة حالياً. استخدم Chrome على Android.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("لم تمنح إذن الإشعارات. يمكنك تفعيله من إعدادات المتصفح.");
    const config = await loadConfig();
    if (!config.enabled) throw new Error("خدمة الإشعارات لم تُهيأ بعد من مسؤول النظام.");
    const registration = await getRegistration();
    const instance = await getMessagingInstance(config);
    const fidPromise = waitForFid(verificationToken);
    try {
      await register(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
      await fidPromise;
    } catch (error) {
      if (fidWaiter) { clearTimeout(fidWaiter.timer); fidWaiter = null; }
      throw error;
    }
    return { registered: true, channel: "fcm_web_push_fid" };
  }

  async function disable() {
    const config = await loadConfig();
    const registration = await getRegistration();
    const instance = await getMessagingInstance(config);
    let fid = currentFid;
    if (!fid) {
      const fidPromise = waitForFid();
      try {
        await register(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
        fid = await fidPromise;
      } catch (error) {
        if (fidWaiter) { clearTimeout(fidWaiter.timer); fidWaiter = null; }
        throw error;
      }
    }
    const response = await fetch("/api/employee/push/unregister", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fid })
    });
    if (!response.ok) throw new Error("تعذر إيقاف تسجيل الجهاز في الخادم.");
    await unregister(instance);
    currentFid = null;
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
