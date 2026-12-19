import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import GlassCard from "../components/GlassCard";

import {
  listenTasks,
  listenDay,
  todayKey,
  listenSharedMoodsToday,
  listenRecentDailyConnections,
  listenMemories,
  listenNotifications,
  markNotificationRead,
} from "../services/data";

import "./Home.css";

const DAYS_TO_TRACK = 30;

/* =========================================================
   DATE HELPERS
========================================================= */

function getDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function getPreviousDateKey(offset) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return getDateKey(d);
}

function getLastSevenDates() {
  return Array.from(
    { length: 7 },
    (_, i) => getPreviousDateKey(i)
  ).reverse();
}

function normalizeDate(value) {
  if (!value) return null;

  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  if (value?.toDate) {
    return getDateKey(value.toDate());
  }

  if (value instanceof Date) {
    return getDateKey(value);
  }

  return null;
}

function getMemoryDate(memory) {
  return (
    normalizeDate(memory?.date) ||
    normalizeDate(memory?.createdAt) ||
    normalizeDate(memory?.timestamp)
  );
}

/* =========================================================
   COMPONENT
========================================================= */

export default function Home({ ctx }) {
  const navigate = useNavigate();

  const {
    spaceId,
    space,
    user,
    profile,
    partner,
  } = ctx;

  const activeSpaceId = space?.id || null;

  const [tasks, setTasks] = useState([]);
  const [day, setDay] = useState({ users: {} });
  const [moods, setMoods] = useState([]);
  const [connections, setConnections] = useState([]);
  const [memories, setMemories] = useState([]);
  const [weeklyDays, setWeeklyDays] = useState({});
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [notifications, setNotifications] = useState([]);

  const dateStr = todayKey();

  /* =========================================================
     LISTENERS
  ========================================================= */

  useEffect(() => {
    if (!activeSpaceId || !user?.uid) return;

    const unsubscribers = [];

    unsubscribers.push(
      listenTasks(activeSpaceId, setTasks)
    );

    unsubscribers.push(
      listenDay(activeSpaceId, dateStr, setDay)
    );

    unsubscribers.push(
      listenSharedMoodsToday(
        activeSpaceId,
        dateStr,
        setMoods
      )
    );

    unsubscribers.push(
      listenRecentDailyConnections(
        activeSpaceId,
        1,
        setConnections
      )
    );

    unsubscribers.push(
      listenMemories(activeSpaceId, (items) => {
        setMemories(items || []);
        setLoadingMemories(false);
      })
    );

    unsubscribers.push(
      listenNotifications(
        activeSpaceId,
        user.uid,
        setNotifications
      )
    );

    return () => {
      unsubscribers.forEach((unsubscribe) => {
        if (typeof unsubscribe === "function") {
          unsubscribe();
        }
      });
    };
  }, [activeSpaceId, user?.uid, dateStr]);

  /* =========================================================
     30 DAY LISTENERS
  ========================================================= */

  useEffect(() => {
    if (!activeSpaceId) return;

    const unsubscribers = [];

    for (let i = 0; i < DAYS_TO_TRACK; i++) {
      const key = getPreviousDateKey(i);

      const unsubscribe = listenDay(
        activeSpaceId,
        key,
        (data) => {
          setWeeklyDays((prev) => ({
            ...prev,
            [key]: data || { users: {} },
          }));
        }
      );

      unsubscribers.push(unsubscribe);
    }

    return () => {
      unsubscribers.forEach((unsubscribe) => {
        if (typeof unsubscribe === "function") {
          unsubscribe();
        }
      });
    };
  }, [activeSpaceId]);

  /* =========================================================
     BASIC DATA
  ========================================================= */

  const myName =
    profile?.displayName ||
    user?.email?.split("@")[0] ||
    "You";

  const partnerName =
    partner?.displayName ||
    partner?.email?.split("@")[0] ||
    "Your person";

  const myTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.ownerUid === user?.uid
      ),
    [tasks, user?.uid]
  );

  const partnerTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.ownerUid === partner?.uid
      ),
    [tasks, partner?.uid]
  );

  const myProgress =
    day?.users?.[user?.uid] || {};

  const partnerProgress =
    day?.users?.[partner?.uid] || {};

  const myCompletions =
    myProgress?.taskCompletions || {};

  const partnerCompletions =
    partnerProgress?.taskCompletions || {};

  const myDone =
    Object.values(myCompletions).filter(Boolean)
      .length;

  const partnerDone =
    Object.values(partnerCompletions).filter(Boolean)
      .length;

  const myPercent = myTasks.length
    ? Math.min(
        100,
        Math.round(
          (myDone / myTasks.length) * 100
        )
      )
    : 0;

  const partnerPercent = partnerTasks.length
    ? Math.min(
        100,
        Math.round(
          (partnerDone / partnerTasks.length) * 100
        )
      )
    : 0;

  const combinedPercent = Math.round(
    (myPercent + partnerPercent) / 2
  );

  const myMood = moods.find(
    (mood) => mood.uid === user?.uid
  );

  const partnerMood = moods.find(
    (mood) => mood.uid === partner?.uid
  );

  const latestNote = connections?.[0];

  /* =========================================================
     WEEKLY STATS
  ========================================================= */

  const weeklyStats = useMemo(() => {
    const dates = getLastSevenDates();

    let mineCompleted = 0;
    let mineAvailable = 0;

    let partnerCompleted = 0;
    let partnerAvailable = 0;

    dates.forEach((key) => {
      const data = weeklyDays[key] || {};
      const users = data.users || {};

      const mine =
        users[user?.uid]?.taskCompletions || {};

      const theirs =
        users[partner?.uid]?.taskCompletions || {};

      mineAvailable += Object.keys(mine).length;
      partnerAvailable += Object.keys(theirs).length;

      mineCompleted += Object.values(mine).filter(Boolean)
        .length;

      partnerCompleted += Object.values(theirs).filter(
        Boolean
      ).length;
    });

    const minePercent = mineAvailable
      ? Math.round(
          (mineCompleted / mineAvailable) * 100
        )
      : 0;

    const partnerPercent = partnerAvailable
      ? Math.round(
          (partnerCompleted / partnerAvailable) * 100
        )
      : 0;

    return {
      mineCompleted,
      partnerCompleted,
      mineAvailable,
      partnerAvailable,
      minePercent,
      partnerPercent,
    };
  }, [
    weeklyDays,
    user?.uid,
    partner?.uid,
  ]);

  /* =========================================================
     STREAK
  ========================================================= */

  const streak = useMemo(() => {
    let count = 0;

    for (let i = 0; i < DAYS_TO_TRACK; i++) {
      const key = getPreviousDateKey(i);
      const data = weeklyDays[key] || {};
      const users = data.users || {};

      const mine =
        users[user?.uid]?.taskCompletions || {};

      const theirs =
        users[partner?.uid]?.taskCompletions || {};

      const mineActive =
        Object.values(mine).some(Boolean);

      const partnerActive =
        Object.values(theirs).some(Boolean);

      if (mineActive || partnerActive) {
        count++;
      } else {
        break;
      }
    }

    return count;
  }, [
    weeklyDays,
    user?.uid,
    partner?.uid,
  ]);

  /* =========================================================
     MEMORY
  ========================================================= */

  const memoryOfTheDay = useMemo(() => {
    if (!memories?.length) return null;

    const todayMemory = memories.find(
      (memory) =>
        getMemoryDate(memory) === dateStr
    );

    if (todayMemory) return todayMemory;

    return [...memories].sort((a, b) => {
      const dateA =
        getMemoryDate(a) || "";

      const dateB =
        getMemoryDate(b) || "";

      return dateB.localeCompare(dateA);
    })[0];
  }, [memories, dateStr]);

  /* =========================================================
     NOTIFICATIONS
  ========================================================= */

  const unreadNotifications =
    notifications.filter(
      (notification) => !notification.read
    );

  const visibleNotifications =
    notifications.slice(0, 4);

  async function openNotification(notification) {
    try {
      if (!notification.read && activeSpaceId) {
        await markNotificationRead(
          activeSpaceId,
          notification.id
        );
      }
    } catch (error) {
      console.error(
        "[Home] notification read failed",
        error
      );
    }

    if (notification.type === "voice_note") {
      navigate("/voices");
    } else if (notification.type === "memory") {
      navigate("/memories");
    } else {
      navigate("/diary");
    }
  }

  /* =========================================================
     LABELS
  ========================================================= */

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString(
      undefined,
      {
        weekday: "long",
        month: "long",
        day: "numeric",
      }
    );
  }, []);

  const moodTogetherText =
    myMood && partnerMood
      ? "Both of you shared a mood today"
      : myMood
      ? `${myName} has checked in`
      : partnerMood
      ? `${partnerName} has checked in`
      : "No moods shared yet";

  const dayStatus =
    combinedPercent >= 75
      ? "A beautiful amount of the day is already done."
      : combinedPercent > 0
      ? "Little things are already moving."
      : "Nothing rushed. Your day starts here.";

  return (
    <div className="page-container home-page home-redesign">

      {/* =====================================================
          HERO
      ===================================================== */}

      <section className="home-hero">

        <div className="home-hero-copy">

          <div className="home-kicker">
            <span className="home-kicker-line" />
            OUR LITTLE WORLD
          </div>

          <h1 className="home-title">
            A little space
            <br />
            <em>for us.</em>
          </h1>

          <p className="home-subtitle">
            Your tiny corner of the internet for
            ordinary days, little thoughts, routines,
            memories and everything in between.
          </p>

          <div className="home-hero-actions">

            <button
              className="home-primary-action"
              onClick={() => navigate("/today")}
            >
              <span>Open today</span>
              <b>↗</b>
            </button>

            <button
              className="home-secondary-action"
              onClick={() =>
                navigate("/memories")
              }
            >
              View memories
            </button>

          </div>

        </div>

        <div className="home-hero-side">

          <div className="home-date-panel">

            <span className="home-date-label">
              TODAY
            </span>

            <strong>
              {todayLabel}
            </strong>

            <div className="home-date-rule" />

            <span className="home-date-status">
              {dayStatus}
            </span>

          </div>

          <div className="home-hero-signature">
            <span>two people</span>
            <i>·</i>
            <span>one little world</span>
          </div>

        </div>

      </section>

      {/* =====================================================
          DAILY PULSE
      ===================================================== */}

      <section className="home-pulse">

        <div className="home-pulse-heading">

          <div>
            <span className="home-section-label">
              DAILY PULSE
            </span>

            <h2>
              Today,
              <em> together.</em>
            </h2>
          </div>

          <span className="home-pulse-percent">
            {combinedPercent}%
          </span>

        </div>

        <div className="home-pulse-people">

          <div className="home-person-progress">

            <div className="home-person-top">

              <div className="home-person-identity">

                <div className="home-avatar home-avatar-you">
                  {myName
                    .charAt(0)
                    .toUpperCase()}
                </div>

                <div>
                  <span>{myName}</span>
                  <small>
                    {myDone} of{" "}
                    {myTasks.length || 0} done
                  </small>
                </div>

              </div>

              <strong>{myPercent}%</strong>

            </div>

            <div className="home-progress-track">
              <motion.div
                className="home-progress-you"
                initial={{ width: 0 }}
                animate={{
                  width: `${myPercent}%`,
                }}
                transition={{
                  duration: 0.9,
                  ease: "easeOut",
                }}
              />
            </div>

          </div>

          <div className="home-pulse-heart">
            <span>+</span>
          </div>

          <div className="home-person-progress">

            <div className="home-person-top">

              <div className="home-person-identity">

                <div className="home-avatar home-avatar-him">
                  {partnerName
                    .charAt(0)
                    .toUpperCase()}
                </div>

                <div>
                  <span>{partnerName}</span>
                  <small>
                    {partnerDone} of{" "}
                    {partnerTasks.length || 0} done
                  </small>
                </div>

              </div>

              <strong>{partnerPercent}%</strong>

            </div>

            <div className="home-progress-track">
              <motion.div
                className="home-progress-him"
                initial={{ width: 0 }}
                animate={{
                  width: `${partnerPercent}%`,
                }}
                transition={{
                  duration: 0.9,
                  delay: 0.08,
                  ease: "easeOut",
                }}
              />
            </div>

          </div>

        </div>

        <div className="home-pulse-bottom">

          <span>
            <i className="legend-dot you" />
            {myName}
          </span>

          <span>
            <i className="legend-dot him" />
            {partnerName}
          </span>

          <button
            onClick={() => navigate("/today")}
          >
            Continue the day
            <b>→</b>
          </button>

        </div>

      </section>

      {/* =====================================================
          BENTO
      ===================================================== */}

      <section className="home-bento">

        {/* ===================================================
            BETWEEN US
        =================================================== */}

        <GlassCard
          interactive
          accent="gold"
          className="home-bento-card home-between-card"
          onClick={() =>
            navigate("/connection")
          }
        >
          <div className="home-card-orbit" />

          <div className="home-card-header">

            <span className="home-section-label">
              BETWEEN US
            </span>

            <span className="home-card-arrow">
              ↗
            </span>

          </div>

          <div className="home-between-inner">

            <span className="home-quote-mark">
              “
            </span>

            <p className="home-between-text">
              {latestNote?.text
                ? latestNote.text.slice(0, 170)
                : "Leave something small here for the other person to find."}
            </p>

            <div className="home-between-bottom">

              <span>
                {latestNote
                  ? "A recent little thought"
                  : "Your space is waiting"}
              </span>

              <span className="home-spark">
                ✦
              </span>

            </div>

          </div>

        </GlassCard>

        {/* ===================================================
            LITTLE THINGS
        =================================================== */}

        <GlassCard
          className="home-bento-card home-activity-card"
        >
          <div className="home-card-header">

            <div>
              <span className="home-section-label">
                LITTLE THINGS
              </span>

              <h3>
                Waiting for you
              </h3>
            </div>

            {unreadNotifications.length > 0 && (
              <span className="home-unread-count">
                {unreadNotifications.length}
              </span>
            )}

          </div>

          <div className="home-notification-list">

            {visibleNotifications.length ? (
              visibleNotifications.map(
                (notification) => (
                  <button
                    key={notification.id}
                    className={`home-notification-item ${
                      !notification.read
                        ? "is-unread"
                        : ""
                    }`}
                    onClick={() =>
                      openNotification(
                        notification
                      )
                    }
                  >

                    <span className="home-notification-icon">
                      {notification.type === "voice_note"
                        ? "◉"
                        : notification.type === "memory"
                          ? "♡"
                          : "✦"}
                    </span>

                    <span className="home-notification-body">

                      <span className="home-notification-topline">
                        <span className="home-notification-type">
                          {notification.type === "voice_note"
                            ? "VOICE"
                            : notification.type === "memory"
                              ? "MEMORY"
                              : "NOTE"}
                        </span>

                        {!notification.read && (
                          <span className="home-notification-new">
                            NEW
                          </span>
                        )}
                      </span>

                      <strong className="home-notification-title">
                        {notification.title ||
                          (notification.type === "voice_note"
                            ? "A little voice from them"
                            : notification.type === "memory"
                              ? "A new memory together"
                              : "A little note for you")}
                      </strong>

                      <span className="home-notification-preview">
                        {notification.message ||
                          (notification.type === "voice_note"
                            ? "Someone left you a voice note."
                            : notification.type === "memory"
                              ? "Someone added a new memory."
                              : "Someone left a little something for you.")}
                      </span>

                      <span className="home-notification-meta">
                        {notification.type === "voice_note"
                          ? "◉ Tap to listen"
                          : notification.type === "memory"
                            ? "♡ Tap to view"
                            : "✎ Tap to read"}
                      </span>

                    </span>

                    {!notification.read && (
                      <span className="home-notification-dot" />
                    )}

                  </button>
                )
              )
            ) : (
              <div className="home-empty-notifications">
                <span>✦</span>
                <p>
                  Nothing waiting right now.
                </p>
              </div>
            )}

          </div>

          <button
            className="home-text-link"
            onClick={() => navigate("/diary")}
          >
            Open diary
            <span>→</span>
          </button>

        </GlassCard>

        {/* ===================================================
            MOOD
        =================================================== */}

        <GlassCard
          interactive
          accent="samiha"
          className="home-bento-card home-mood-card"
          onClick={() => navigate("/today")}
        >

          <div className="home-card-header">

            <span className="home-section-label">
              MOOD ZONE
            </span>

            <span className="home-card-arrow">
              ↗
            </span>

          </div>

          <div className="home-mood-main">

            <div className="home-mood-person">

              <span className="home-mood-value">
                {myMood?.mood || "—"}
              </span>

              <span className="home-mood-name">
                {myName}
              </span>

            </div>

            <div className="home-mood-plus">
              +
            </div>

            <div className="home-mood-person">

              <span className="home-mood-value">
                {partnerMood?.mood || "—"}
              </span>

              <span className="home-mood-name">
                {partnerName}
              </span>

            </div>

          </div>

          <div className="home-mood-footer">
            <span />
            <p>{moodTogetherText}</p>
            <span />
          </div>

        </GlassCard>

        {/* ===================================================
            WEEK
        =================================================== */}

        <GlassCard
          interactive
          accent="him"
          className="home-bento-card home-week-card"
          onClick={() =>
            navigate("/our-world")
          }
        >

          <div className="home-card-header">

            <span className="home-section-label">
              THIS WEEK
            </span>

            <span className="home-card-arrow">
              ↗
            </span>

          </div>

          <div className="home-week-summary">
            <span>Shared rhythm</span>
            <strong>
              {Math.round(
                (weeklyStats.minePercent +
                  weeklyStats.partnerPercent) /
                  2
              )}
              %
            </strong>
          </div>

          <div className="home-week-list">

            <div className="home-week-person">

              <div className="home-week-label">
                <span>{myName}</span>
                <strong>
                  {weeklyStats.minePercent}%
                </strong>
              </div>

              <div className="home-week-track">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{
                    width: `${weeklyStats.minePercent}%`,
                  }}
                  className="home-week-fill home-week-you"
                />
              </div>

              <small>
                {weeklyStats.mineCompleted} completed
              </small>

            </div>

            <div className="home-week-person">

              <div className="home-week-label">
                <span>{partnerName}</span>
                <strong>
                  {weeklyStats.partnerPercent}%
                </strong>
              </div>

              <div className="home-week-track">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{
                    width: `${weeklyStats.partnerPercent}%`,
                  }}
                  className="home-week-fill home-week-him"
                />
              </div>

              <small>
                {weeklyStats.partnerCompleted} completed
              </small>

            </div>

          </div>

        </GlassCard>

        {/* ===================================================
            MEMORY
        =================================================== */}

        <GlassCard
          interactive
          accent="samiha"
          className="home-bento-card home-memory-card"
          onClick={() =>
            navigate("/memories")
          }
        >

          {memoryOfTheDay?.imageUrl ? (
            <img
              src={memoryOfTheDay.imageUrl}
              alt={
                memoryOfTheDay.title ||
                "A memory"
              }
              className="home-memory-image"
            />
          ) : (
            <div className="home-memory-placeholder">
              <span>✦</span>
              <p>
                {loadingMemories
                  ? "Finding a memory..."
                  : "Your memories live here."}
              </p>
            </div>
          )}

          <div className="home-memory-overlay" />

          <div className="home-memory-content">

            <div className="home-memory-top">

              <span className="home-section-label">
                MEMORY VAULT
              </span>

              <span className="home-card-arrow">
                ↗
              </span>

            </div>

            <div className="home-memory-bottom">

              <span className="home-memory-small">
                {memoryOfTheDay
                  ? "A little piece of your story"
                  : "Start collecting moments"}
              </span>

              <h3>
                {memoryOfTheDay?.title ||
                  "Something worth remembering"}
              </h3>

              {memoryOfTheDay?.caption && (
                <p>
                  {memoryOfTheDay.caption}
                </p>
              )}

            </div>

          </div>

        </GlassCard>

        {/* ===================================================
            STREAK
        =================================================== */}

        <GlassCard
          interactive
          accent="gold"
          className="home-bento-card home-streak-card"
          onClick={() =>
            navigate("/our-world")
          }
        >

          <div className="home-streak-glow" />

          <div className="home-card-header">

            <span className="home-section-label">
              OUR STREAK
            </span>

            <span className="home-card-arrow">
              ↗
            </span>

          </div>

          <div className="home-streak-content">

            <div className="home-streak-number">
              {streak}
            </div>

            <span className="home-streak-unit">
              {streak === 1
                ? "day together"
                : "days together"}
            </span>

            <p>
              Every small thing counts.
            </p>

          </div>

          <div className="home-streak-days">

            {Array.from(
              { length: 7 },
              (_, index) => {
                const offset = 6 - index;
                const key =
                  getPreviousDateKey(
                    offset
                  );

                const data =
                  weeklyDays[key] || {};

                const users =
                  data.users || {};

                const mine =
                  users[user?.uid]
                    ?.taskCompletions || {};

                const theirs =
                  users[partner?.uid]
                    ?.taskCompletions || {};

                const active =
                  Object.values(mine).some(
                    Boolean
                  ) ||
                  Object.values(theirs).some(
                    Boolean
                  );

                return (
                  <span
                    key={key}
                    className={
                      active
                        ? "is-active"
                        : ""
                    }
                  />
                );
              }
            )}

          </div>

        </GlassCard>

      </section>

      {/* =====================================================
          FOOTER
      ===================================================== */}

      <footer className="home-footer">
        <span />
        <p>
          made for two · one little world
        </p>
        <span />
      </footer>

    </div>
  );
}