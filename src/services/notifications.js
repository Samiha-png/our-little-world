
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

  // Register the service worker from the public folder.
  const registration = await navigator.serviceWorker.register(
    SERVICE_WORKER_PATH,
    { scope: "/" }
  );

  // Wait until a service worker is active for this page.
  await navigator.serviceWorker.ready;

  if (!registration.active) {
    throw new Error(
      "Service worker is not active yet. Reload the page and try again."
    );
  }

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
