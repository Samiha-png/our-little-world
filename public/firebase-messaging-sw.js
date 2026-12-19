
importScripts(
  "https://www.gstatic.com/firebasejs/10.4.0/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.4.0/firebase-messaging-compat.js"
);

firebase.initializeApp({
  apiKey: "AIzaSyDDl5W8V582C1LBLdXrhO4J8hBpaSIxP1A",
  authDomain: "our-little-space-6f128.firebaseapp.com",
  projectId: "our-little-space-6f128",
  storageBucket: "our-little-space-6f128.firebasestorage.app",
  messagingSenderId: "380778121059",
  appId: "1:380778121059:web:6970e03feaa38819f0b556",
  measurementId: "G-R76FZ0NQDX",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title =
    payload.data?.title ||
    payload.notification?.title ||
    "Our Little World";

  const options = {
    body:
      payload.data?.body ||
      payload.notification?.body ||
      "You have a new notification.",
    icon: "/assets/icons/icon-192.png",
    badge: "/assets/icons/icon-192.png",
    data: {
      url: payload.data?.url || "/",
    },
    tag: payload.data?.tag || "our-little-world",
  };

  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = new URL(
    event.notification.data?.url || "/",
    self.location.origin
  ).href;

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(
      (windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            return client.focus().then((focusedClient) => {
              if (focusedClient && "navigate" in focusedClient) {
                return focusedClient.navigate(url);
              }
              return focusedClient;
            });
          }
        }

        return clients.openWindow(url);
      }
    )
  );
});
