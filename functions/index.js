
const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {setGlobalOptions} = require("firebase-functions/v2");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");

initializeApp();

const db = getFirestore();

setGlobalOptions({
  maxInstances: 5,
});

exports.sendPartnerPushNotification = onDocumentCreated(
    {
      document: "spaces/{spaceId}/notifications/{notificationId}",
      region: "us-central1",
    },
    async (event) => {
      try {
        const snapshot = event.data;

        if (!snapshot) {
          console.log("Notification document is missing.");
          return;
        }

        const notification = snapshot.data();

        if (!notification) {
          console.log("Notification data is empty.");
          return;
        }

        const targetUid = notification.targetUid;
        const fromUid = notification.fromUid;
        const type = notification.type;

        if (!targetUid || !fromUid || targetUid === fromUid) {
          console.log("Invalid notification recipient or sender.");
          return;
        }

        const supportedTypes = ["note", "voice_note", "memory"];

        if (supportedTypes.indexOf(type) === -1) {
          console.log("Unsupported notification type:", type);
          return;
        }

        const userRef = db.collection("users").doc(targetUid);
        const userSnapshot = await userRef.get();

        if (!userSnapshot.exists) {
          console.log("Recipient user does not exist.");
          return;
        }

        const userData = userSnapshot.data();

        // Respect the notification preference if stored on this document.
        if (
          userData &&
        userData.settings &&
        userData.settings.notifications === false
        ) {
          console.log("Notifications are disabled for recipient.");
          return;
        }

        const tokensSnapshot = await userRef.collection("fcmTokens").get();

        if (tokensSnapshot.empty) {
          console.log("No FCM tokens found for:", targetUid);
          return;
        }

        const tokenDocuments = [];
        const tokens = [];

        tokensSnapshot.forEach((tokenDocument) => {
          const tokenData = tokenDocument.data();
          const token = tokenData && tokenData.token;

          if (typeof token === "string" && token.length > 0) {
            tokenDocuments.push(tokenDocument);
            tokens.push(token);
          }
        });

        if (tokens.length === 0) {
          console.log("No valid FCM tokens found.");
          return;
        }

        let notificationUrl = "/diary";

        if (type === "voice_note") {
          notificationUrl = "/voices";
        } else if (type === "memory") {
          notificationUrl = "/memories";
        }

        const title = String(
            notification.title || "Our Little World",
        ).substring(0, 100);

        const body = String(
            notification.message ||
        "Your partner shared something with you.",
        ).substring(0, 250);

        const response = await getMessaging().sendEachForMulticast({
          tokens: tokens,
          data: {
            title: title,
            body: body,
            url: notificationUrl,
            notificationId: event.params.notificationId,
            type: String(type),
          },
          webpush: {
            headers: {
              Urgency: "high",
            },
          },
        });

        console.log(
            "Push notifications sent successfully:",
            response.successCount,
            "Failed:",
            response.failureCount,
        );

        const invalidTokenCodes = [
          "messaging/registration-token-not-registered",
          "messaging/invalid-registration-token",
        ];

        const cleanupTasks = [];

        response.responses.forEach((result, index) => {
          const errorCode =
          result.error && result.error.code;

          if (
            !result.success &&
          invalidTokenCodes.indexOf(errorCode) !== -1
          ) {
            cleanupTasks.push(tokenDocuments[index].ref.delete());
          }
        });

        await Promise.all(cleanupTasks);
      } catch (error) {
        console.error("Push notification function failed:", error);
        throw error;
      }
    },
);
