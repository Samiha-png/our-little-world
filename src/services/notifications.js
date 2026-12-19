
import { app, auth, db } from "./firebase.js";
import {
  getMessaging,
  getToken,
  onMessage,
  isSupported,
} from "firebase/messaging";
import {
  doc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

const SERVICE_WORKER_PATH = "/firebase-messaging-sw.js";
const SERVICE_WORKER_SCOPE = "/firebase-cloud-messaging-push-scope";

function waitForServiceWorkerActive(registration, timeoutMs = 8000) {
  if (registration.active) {
    return Promise.resolve(registration.active);
  }

  const worker = registration.installing || registration.waiting;
  if (!worker) {
    return Promise.reject(
      new Error("Service worker failed to start. Reload the page and try again.")
    );
  }

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener("statechange", onStateChange);
      reject(
        new Error("Service worker activation timed out. Reload and try again.")
      );
    }, timeoutMs);

    function onStateChange() {
      if (worker.state === "activated" || registration.active) {
        window.clearTimeout(timer);
        worker.removeEventListener("statechange", onStateChange);
        resolve(registration.active || worker);
      } else if (worker.state === "redundant") {
        window.clearTimeout(timer);
        worker.removeEventListener("statechange", onStateChange);
        reject(new Error("Service worker installation failed."));
      }
    }

    worker.addEventListener("statechange", onStateChange);
  });
}

export async function enablePushNotifications() {
  if (!auth.currentUser) {
    throw new Error("Please log in before enabling notifications.");
  }

  if (!("Notification" in window)) {
    throw new Error("This browser does not support notifications.");
  }

  if (!("serviceWorker" in navigator)) {
    throw new Error("This browser does not support service workers.");
  }

  const supported = await isSupported();

  if (!supported) {
    throw new Error(
      "Firebase Messaging is not supported in this browser."
    );
  }

  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;

  if (!vapidKey) {
    throw new Error(
      "VAPID public key is missing. Check your .env file."
    );
  }

  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  // Register FCM on a dedicated scope so it never conflicts with VitePWA's /sw.js at "/".
  const registration = await navigator.serviceWorker.register(
    SERVICE_WORKER_PATH,
    { scope: SERVICE_WORKER_SCOPE }
  );

  await waitForServiceWorkerActive(registration);

  const messaging = getMessaging(app);

  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    throw new Error("Could not generate an FCM token.");
  }

  const user = auth.currentUser;

  if (!user) {
    throw new Error("Your session expired. Please log in again.");
  }

  // Save the token under the authenticated user's account.
  await setDoc(
    doc(db, "users", user.uid, "fcmTokens", token),
    {
      token,
      updatedAt: serverTimestamp(),
      platform: "web",
    },
    { merge: true }
  );

  return token;
}

export async function listenForForegroundMessages(callback) {
  if (!(await isSupported())) {
    return () => {};
  }

  const messaging = getMessaging(app);

  return onMessage(messaging, (payload) => {
    callback({
      title:
        payload.data?.title ||
        payload.notification?.title ||
        "Our Little World",
      body:
        payload.data?.body ||
        payload.notification?.body ||
        "You have a new notification.",
      url: payload.data?.url || "/",
    });
  });
}
