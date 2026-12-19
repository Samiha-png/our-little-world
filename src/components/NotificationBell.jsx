
import React from "react";
import { useNavigate } from "react-router-dom";
import {
  listenNotifications,
  markNotificationRead,
} from "../services/data";

export default function NotificationBell({ spaceId, uid }) {
  const navigate = useNavigate();
  const [notifications, setNotifications] = React.useState([]);
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busyId, setBusyId] = React.useState("");

  React.useEffect(() => {
    if (!spaceId || !uid) {
      setNotifications([]);
      return undefined;
    }

    setError("");

    const unsubscribe = listenNotifications(
      spaceId,
      uid,
      (items) => {
        setNotifications(items);
        setError("");
      },
      (err) => {
        setNotifications([]);
        setError(
          err?.code === "permission-denied"
            ? "Notifications unavailable — check your Space membership."
            : "Could not load notifications right now."
        );
      }
    );

    return unsubscribe;
  }, [spaceId, uid]);

  const unreadCount = notifications.filter(
    (item) => item.read !== true
  ).length;

  function getRoute(item) {
    if (item.type === "memory") return "/memories";
    if (item.type === "voice_note") return "/voices";
    if (item.type === "note") return "/diary";
    return "/home";
  }

  function getTime(item) {
    const date = item.createdAt;

    if (!date || typeof date.toDate !== "function") {
      return "Just now";
    }

    return date.toDate().toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  async function handleNotificationClick(item) {
    if (busyId) return;

    setBusyId(item.id);

    try {
      if (item.read !== true) {
        await markNotificationRead(spaceId, item.id);
      }

      setOpen(false);
      navigate(getRoute(item));
    } catch (err) {
      console.error("Could not open notification:", err);
      setError("Notification open nahi hui. Dobara try karo.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        right: 16,
        zIndex: 9999,
        fontFamily: "inherit",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={
          unreadCount > 0
            ? `${unreadCount} unread notifications`
            : "Notifications"
        }
        aria-expanded={open}
        style={{
          position: "relative",
          width: 46,
          height: 46,
          borderRadius: 16,
          border: "1px solid rgba(255,255,255,0.15)",
          background: "rgba(30,20,30,0.92)",
          color: "#fff",
          fontSize: 21,
          cursor: "pointer",
          backdropFilter: "blur(14px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
        }}
      >
        ♡
        {unreadCount > 0 && (
          <span
            style={{
              position: "absolute",
              top: -5,
              right: -5,
              minWidth: 19,
              height: 19,
              padding: "0 4px",
              borderRadius: 20,
              background: "#e85d86",
              color: "#fff",
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxSizing: "border-box",
            }}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: 56,
            right: 0,
            width: "min(350px, calc(100vw - 32px))",
            maxHeight: "min(470px, 75vh)",
            overflowY: "auto",
            border: "1px solid rgba(255,255,255,0.13)",
            borderRadius: 20,
            background: "#211923",
            color: "#fff",
            boxShadow: "0 18px 50px rgba(0,0,0,0.38)",
            padding: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 5px 13px",
            }}
          >
            <strong style={{ fontSize: 15 }}>
              Little updates ♡
            </strong>

            <span
              style={{
                fontSize: 12,
                color: "#d5b9cc",
              }}
            >
              {unreadCount} unread
            </span>
          </div>

          {error && (
            <p
              role="alert"
              style={{
                color: "#ff9aaa",
                fontSize: 12,
                padding: 8,
              }}
            >
              {error}
            </p>
          )}

          {notifications.length === 0 ? (
            <div
              style={{
                padding: "28px 12px",
                textAlign: "center",
                color: "#cbbdca",
                fontSize: 13,
                lineHeight: 1.7,
              }}
            >
              <div style={{ fontSize: 27, marginBottom: 8 }}>
                ♡
              </div>
              Nothing new yet.
              <br />
              Your little updates will appear here.
            </div>
          ) : (
            notifications.map((item) => (
              <button
                type="button"
                key={item.id}
                disabled={busyId !== ""}
                onClick={() => handleNotificationClick(item)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 11,
                  textAlign: "left",
                  padding: 12,
                  marginBottom: 6,
                  border: "1px solid rgba(255,255,255,0.07)",
                  borderRadius: 13,
                  background:
                    item.read === true
                      ? "rgba(255,255,255,0.025)"
                      : "rgba(232,93,134,0.12)",
                  color: "#fff",
                  cursor: "pointer",
                  opacity: busyId !== "" ? 0.7 : 1,
                }}
              >
                <span
                  style={{
                    width: 35,
                    height: 35,
                    flexShrink: 0,
                    borderRadius: 12,
                    display: "grid",
                    placeItems: "center",
                    background: "rgba(232,93,134,0.16)",
                    fontSize: 17,
                  }}
                >
                  {item.type === "memory"
                    ? "♡"
                    : item.type === "voice_note"
                    ? "♫"
                    : "✉"}
                </span>

                <span style={{ flex: 1, minWidth: 0 }}>
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    <span>{item.title || "New notification"}</span>

                    {item.read !== true && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: "#f080a2",
                          flexShrink: 0,
                        }}
                      />
                    )}
                  </span>

                  <span
                    style={{
                      display: "block",
                      marginTop: 5,
                      color: "#d4c7d4",
                      fontSize: 12,
                      lineHeight: 1.5,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {item.message || "Your partner shared an update."}
                  </span>

                  <span
                    style={{
                      display: "block",
                      marginTop: 7,
                      color: "#ad9aaa",
                      fontSize: 10,
                    }}
                  >
                    {getTime(item)}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
