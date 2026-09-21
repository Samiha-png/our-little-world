import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import GlassCard from "../components/GlassCard";
import {
  addPeriodCycle,
  deletePeriodCycle,
  listenPeriodCycles,
  addWorkout,
  deleteWorkout,
  listenWorkouts,
  setTrackerMode,
  todayKey,
} from "../services/data";
import "./MySpace.css";

const FLOW = ["light", "medium", "heavy"];

const SYMPTOMS = [
  "cramps",
  "headache",
  "fatigue",
  "bloating",
  "mood",
  "back pain",
];

const WORKOUT_TYPES = [
  "strength",
  "cardio",
  "gym",
  "legs",
  "upper body",
  "full body",
  "other",
];

const WEEK_DAYS = [
  { key: 1, short: "M", name: "Mon" },
  { key: 2, short: "T", name: "Tue" },
  { key: 3, short: "W", name: "Wed" },
  { key: 4, short: "T", name: "Thu" },
  { key: 5, short: "F", name: "Fri" },
  { key: 6, short: "S", name: "Sat" },
  { key: 0, short: "S", name: "Sun" },
];

const ASSISTANT_LINES = [
  "Consistency is built from ordinary sessions repeated over time.",
  "You do not need a perfect week. The next manageable session is enough.",
  "Training is only one part of progress. Food, hydration and recovery matter too.",
  "Keep the routine sustainable. Showing up regularly matters more than forcing every session.",
];

export default function MySpace({ ctx }) {
  const { user, profile } = ctx;

  const [mode, setMode] = useState(
    profile?.trackerMode || "period"
  );

  const [cycles, setCycles] = useState([]);
  const [workouts, setWorkouts] = useState([]);

  const [periodForm, setPeriodForm] = useState({
    startDate: todayKey(),
    duration: 5,
    flow: "medium",
    symptoms: [],
    notes: "",
  });

  const [workoutForm, setWorkoutForm] = useState({
    date: todayKey(),
    exercise: "",
    type: "gym",
    duration: "",
    notes: "",
  });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [workoutView, setWorkoutView] = useState("dashboard");

  /*
   * ----------------------------------------------------------
   * SYNC TRACKER MODE
   * ----------------------------------------------------------
   */

  useEffect(() => {
    if (profile?.trackerMode) {
      setMode(profile.trackerMode);
    }
  }, [profile?.trackerMode]);

  /*
   * ----------------------------------------------------------
   * FIREBASE LISTENERS
   * ----------------------------------------------------------
   */

  useEffect(() => {
    if (!user?.uid) return undefined;

    const unsubscribe =
      mode === "period"
        ? listenPeriodCycles(user.uid, setCycles)
        : listenWorkouts(user.uid, setWorkouts);

    return typeof unsubscribe === "function"
      ? unsubscribe
      : undefined;
  }, [mode, user?.uid]);

  /*
   * ----------------------------------------------------------
   * TOAST
   * ----------------------------------------------------------
   */

  useEffect(() => {
    if (!notice) return undefined;

    const timer = setTimeout(() => {
      setNotice("");
    }, 2800);

    return () => clearTimeout(timer);
  }, [notice]);

  /*
   * ----------------------------------------------------------
   * MODE SWITCH
   * ----------------------------------------------------------
   */

  async function switchMode(next) {
    const previous = mode;

    setMode(next);
    setError("");

    try {
      await setTrackerMode(user.uid, next);
    } catch (e) {
      setMode(previous);

      setError(
        e.message ||
          "Could not save your tracker preference."
      );
    }
  }

  /*
   * ----------------------------------------------------------
   * PERIOD TRACKER
   * ----------------------------------------------------------
   */

  function toggleSymptom(symptom) {
    setPeriodForm((current) => ({
      ...current,
      symptoms: current.symptoms.includes(symptom)
        ? current.symptoms.filter(
            (item) => item !== symptom
          )
        : [...current.symptoms, symptom],
    }));
  }

  async function submitPeriod(e) {
    e.preventDefault();

    if (!periodForm.startDate) {
      setError("Please choose a period start date.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      await addPeriodCycle(user.uid, {
        ...periodForm,
        duration: Number(periodForm.duration) || 1,
      });

      setPeriodForm({
        startDate: todayKey(),
        duration: 5,
        flow: "medium",
        symptoms: [],
        notes: "",
      });

      setNotice("Cycle entry saved.");
    } catch (e) {
      setError(
        e.message || "Could not save your cycle."
      );
    } finally {
      setBusy(false);
    }
  }

  /*
   * ----------------------------------------------------------
   * WORKOUT LOGGER
   * ----------------------------------------------------------
   */

  async function submitWorkout(e) {
    e.preventDefault();

    if (!workoutForm.exercise.trim()) {
      setError("Please enter a workout or exercise.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      await addWorkout(user.uid, {
        ...workoutForm,
        exercise: workoutForm.exercise.trim(),
        duration: workoutForm.duration
          ? Number(workoutForm.duration)
          : "",
      });

      setWorkoutForm({
        date: todayKey(),
        exercise: "",
        type: "gym",
        duration: "",
        notes: "",
      });

      setNotice("Workout logged successfully.");
      setWorkoutView("dashboard");
    } catch (e) {
      setError(
        e.message || "Could not save your workout."
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeWorkout(id) {
    try {
      setError("");
      await deleteWorkout(user.uid, id);
      setNotice("Workout removed.");
    } catch (e) {
      setError(
        e.message || "Could not delete the workout."
      );
    }
  }

  async function removeCycle(id) {
    try {
      setError("");
      await deletePeriodCycle(user.uid, id);
      setNotice("Cycle entry removed.");
    } catch (e) {
      setError(
        e.message || "Could not delete the cycle."
      );
    }
  }

  /*
   * ----------------------------------------------------------
   * SORTED DATA
   * ----------------------------------------------------------
   */

  const sortedCycles = useMemo(() => {
    return [...cycles].sort(
      (a, b) =>
        new Date(`${b.startDate}T00:00:00`) -
        new Date(`${a.startDate}T00:00:00`)
    );
  }, [cycles]);

  const sortedWorkouts = useMemo(() => {
    return [...workouts].sort(
      (a, b) =>
        new Date(`${b.date}T00:00:00`) -
        new Date(`${a.date}T00:00:00`)
    );
  }, [workouts]);

  /*
   * ----------------------------------------------------------
   * PERIOD CALCULATIONS
   * ----------------------------------------------------------
   */

  const averageCycle = useMemo(() => {
    if (sortedCycles.length < 2) return null;

    const dates = sortedCycles
      .map((cycle) =>
        new Date(
          `${cycle.startDate}T00:00:00`
        ).getTime()
      )
      .filter(Number.isFinite)
      .sort((a, b) => b - a);

    const gaps = [];

    for (let i = 0; i < dates.length - 1; i += 1) {
      gaps.push(
        Math.round(
          (dates[i] - dates[i + 1]) / 86400000
        )
      );
    }

    return gaps.length
      ? Math.round(
          gaps.reduce(
            (sum, value) => sum + value,
            0
          ) / gaps.length
        )
      : null;
  }, [sortedCycles]);

  const nextPeriod = useMemo(() => {
    if (!sortedCycles[0]?.startDate || !averageCycle) {
      return null;
    }

    const date = new Date(
      `${sortedCycles[0].startDate}T00:00:00`
    );

    date.setDate(
      date.getDate() + averageCycle
    );

    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }, [sortedCycles, averageCycle]);

  const currentCycle = sortedCycles[0] || null;

  /*
   * ----------------------------------------------------------
   * WORKOUT CALCULATIONS
   * ----------------------------------------------------------
   */

  const startOfToday = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);

  const last7 = useMemo(() => {
    const cutoff = new Date(startOfToday);
    cutoff.setDate(cutoff.getDate() - 6);

    return workouts.filter((workout) => {
      const date = new Date(
        `${workout.date}T00:00:00`
      );

      return date >= cutoff && date <= startOfToday;
    }).length;
  }, [workouts, startOfToday]);

  const totalWorkoutMinutes = useMemo(() => {
    return workouts.reduce((total, workout) => {
      const duration = Number(workout.duration);

      return (
        total +
        (Number.isFinite(duration) ? duration : 0)
      );
    }, 0);
  }, [workouts]);

  const uniqueWorkoutTypes = useMemo(() => {
    return new Set(
      workouts
        .map((workout) => workout.type)
        .filter(Boolean)
    ).size;
  }, [workouts]);

  const todayWorkouts = useMemo(() => {
    const today = todayKey();

    return sortedWorkouts.filter(
      (workout) => workout.date === today
    );
  }, [sortedWorkouts]);

  const thisWeekWorkouts = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const day = today.getDay();

    const mondayOffset = day === 0 ? 6 : day - 1;

    const monday = new Date(today);
    monday.setDate(
      monday.getDate() - mondayOffset
    );

    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);

    return sortedWorkouts.filter((workout) => {
      const date = new Date(
        `${workout.date}T00:00:00`
      );

      return date >= monday && date <= sunday;
    });
  }, [sortedWorkouts]);

  const weeklySessions = thisWeekWorkouts.length;

  const weeklyMinutes = useMemo(() => {
    return thisWeekWorkouts.reduce((total, workout) => {
      const value = Number(workout.duration);

      return (
        total +
        (Number.isFinite(value) ? value : 0)
      );
    }, 0);
  }, [thisWeekWorkouts]);

  /*
   * We use 5 sessions as a consistency reference,
   * but this is not a requirement.
   */
  const consistencyPercentage = Math.min(
    100,
    Math.round((weeklySessions / 5) * 100)
  );

  const consistencyLabel = useMemo(() => {
    if (weeklySessions >= 5) return "Strong rhythm";
    if (weeklySessions >= 3) return "Building well";
    if (weeklySessions >= 1) return "Getting started";

    return "Ready for the first session";
  }, [weeklySessions]);

  const recentTypes = useMemo(() => {
    const counts = {};

    thisWeekWorkouts.forEach((workout) => {
      if (!workout.type) return;

      counts[workout.type] =
        (counts[workout.type] || 0) + 1;
    });

    return Object.entries(counts).sort(
      (a, b) => b[1] - a[1]
    );
  }, [thisWeekWorkouts]);

  const weekMap = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const workoutDates = new Set(
      thisWeekWorkouts.map(
        (workout) => workout.date
      )
    );

    return WEEK_DAYS.map((day) => {
      const date = new Date(now);
      const currentDay = date.getDay();

      const mondayOffset =
        currentDay === 0 ? 6 : currentDay - 1;

      const monday = new Date(date);
      monday.setDate(
        monday.getDate() - mondayOffset
      );

      const targetDate = new Date(monday);
      const offset = day.key === 0 ? 6 : day.key - 1;

      targetDate.setDate(
        targetDate.getDate() + offset
      );

      const dateKey = `${targetDate.getFullYear()}-${String(
        targetDate.getMonth() + 1
      ).padStart(2, "0")}-${String(
        targetDate.getDate()
      ).padStart(2, "0")}`;

      return {
        ...day,
        date: dateKey,
        completed: workoutDates.has(dateKey),
        isToday: dateKey === todayKey(),
      };
    });
  }, [thisWeekWorkouts]);

  const assistantMessage = useMemo(() => {
    if (todayWorkouts.length) {
      return "Today's training is already logged. Let recovery and regular meals do their part.";
    }

    if (weeklySessions >= 5) {
      return "Your week already has a strong rhythm. Protect it with enough recovery instead of forcing extra sessions.";
    }

    if (weeklySessions >= 3) {
      return "You're building a consistent week. Focus on your next planned session and keep the basics steady.";
    }

    if (weeklySessions > 0) {
      return "You've already started this week. The next small win is simply another manageable session.";
    }

    return ASSISTANT_LINES[
      new Date().getDate() %
        ASSISTANT_LINES.length
    ];
  }, [todayWorkouts, weeklySessions]);

  const assistantActionText = todayWorkouts.length
    ? "Log another session"
    : "Log today's workout";

  const selectedSymptoms =
    periodForm.symptoms.length;

  /*
   * ----------------------------------------------------------
   * WEEKLY DAY HELPER
   * ----------------------------------------------------------
   */

  function workoutsForDate(date) {
    return sortedWorkouts.filter(
      (workout) => workout.date === date
    );
  }

  /*
   * ----------------------------------------------------------
   * RENDER
   * ----------------------------------------------------------
   */

  return (
    <div
      className={`page-container my-space-page ${
        mode === "workout"
          ? "mode-him"
          : "mode-samiha"
      }`}
    >
      <div className="my-space-orb my-space-orb-one" />
      <div className="my-space-orb my-space-orb-two" />
      <div className="my-space-grid" />

      {/* ======================================================
          HEADER
      ====================================================== */}

      <motion.div
        className="my-space-hero"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
      >
        <div className="my-space-hero-copy">
          <div className="my-space-kicker">
            <span className="kicker-line" />
            <span>private corner</span>
          </div>

          <h1 className="editorial-heading my-space-title">
            Your <em>space</em>
          </h1>

          <p className="my-space-sub">
            A quiet place for the things that belong
            only to you. Your private tracker stays
            connected to your account.
          </p>
        </div>

        <div className="my-space-private-badge">
          <span className="private-dot" />

          <div>
            <strong>Private log</strong>
            <small>Only your account</small>
          </div>
        </div>
      </motion.div>

      {/* ======================================================
          TRACKER SWITCHER
      ====================================================== */}

      <motion.div
        className="tracker-switcher"
        role="tablist"
        aria-label="Private tracker"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          delay: 0.1,
          duration: 0.4,
        }}
      >
        <button
          className={
            mode === "period"
              ? "is-active period-tab"
              : ""
          }
          onClick={() => switchMode("period")}
          type="button"
          role="tab"
          aria-selected={mode === "period"}
        >
          <span className="switcher-icon">
            ✿
          </span>

          <span>
            <strong>Period</strong>
            <small>Private cycle log</small>
          </span>
        </button>

        <button
          className={
            mode === "workout"
              ? "is-active workout-tab"
              : ""
          }
          onClick={() => switchMode("workout")}
          type="button"
          role="tab"
          aria-selected={mode === "workout"}
        >
          <span className="switcher-icon">
            ◒
          </span>

          <span>
            <strong>Workout</strong>
            <small>Private training log</small>
          </span>
        </button>
      </motion.div>

      {/* ======================================================
          ERROR
      ====================================================== */}

      <AnimatePresence>
        {error && (
          <motion.div
            className="tracker-error"
            initial={{
              opacity: 0,
              y: -6,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            exit={{
              opacity: 0,
              y: -6,
            }}
          >
            <span className="error-icon">
              !
            </span>

            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError("")}
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ======================================================
          PERIOD MODE
      ====================================================== */}

      {mode === "period" ? (
        <motion.div
          className="tracker-shell"
          key="period"
          initial={{
            opacity: 0,
            y: 14,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            duration: 0.4,
          }}
        >
          <div className="tracker-layout">
            <GlassCard
              accent="samiha"
              className="tracker-main"
            >
              <div className="tracker-heading-row">
                <div>
                  <p className="eyebrow">
                    samiha's private log
                  </p>

                  <h2>
                    Cycle <em>tracker</em>
                  </h2>

                  <p className="tracker-description">
                    Keep a simple private record of
                    your cycle, symptoms and notes.
                  </p>
                </div>

                <div className="tracker-symbol-wrap">
                  <span className="tracker-symbol">
                    ✿
                  </span>
                </div>
              </div>

              <form
                className="tracker-form"
                onSubmit={submitPeriod}
              >
                <div className="form-section-label">
                  <span>01</span>
                  Cycle details
                </div>

                <label>
                  <span>Period start</span>

                  <input
                    type="date"
                    value={periodForm.startDate}
                    onChange={(e) =>
                      setPeriodForm({
                        ...periodForm,
                        startDate:
                          e.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  <span>Duration</span>

                  <div className="input-with-suffix">
                    <input
                      type="number"
                      min="1"
                      max="14"
                      value={
                        periodForm.duration
                      }
                      onChange={(e) =>
                        setPeriodForm({
                          ...periodForm,
                          duration:
                            e.target.value,
                        })
                      }
                    />

                    <span>days</span>
                  </div>
                </label>

                <label>
                  <span>Flow</span>

                  <select
                    value={periodForm.flow}
                    onChange={(e) =>
                      setPeriodForm({
                        ...periodForm,
                        flow: e.target.value,
                      })
                    }
                  >
                    {FLOW.map((flow) => (
                      <option
                        key={flow}
                        value={flow}
                      >
                        {capitalize(flow)}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="form-field wide">
                  <div className="field-heading">
                    <span>Symptoms</span>

                    <small>
                      {selectedSymptoms
                        ? `${selectedSymptoms} selected`
                        : "Optional"}
                    </small>
                  </div>

                  <div className="choice-row">
                    {SYMPTOMS.map(
                      (symptom) => {
                        const active =
                          periodForm.symptoms.includes(
                            symptom
                          );

                        return (
                          <button
                            type="button"
                            key={symptom}
                            className={
                              active
                                ? "choice is-active"
                                : "choice"
                            }
                            onClick={() =>
                              toggleSymptom(
                                symptom
                              )
                            }
                          >
                            <span
                              className={
                                active
                                  ? "choice-check is-active"
                                  : "choice-check"
                              }
                            >
                              {active ? "✓" : ""}
                            </span>

                            {symptom}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                <label className="form-field wide">
                  <div className="field-heading">
                    <span>
                      Private note
                    </span>

                    <small>
                      Only you
                    </small>
                  </div>

                  <textarea
                    rows="4"
                    placeholder="Anything you want to remember…"
                    value={periodForm.notes}
                    onChange={(e) =>
                      setPeriodForm({
                        ...periodForm,
                        notes: e.target.value,
                      })
                    }
                  />
                </label>

                <button
                  className="tracker-submit"
                  disabled={busy}
                  type="submit"
                >
                  <span>
                    {busy
                      ? "Saving…"
                      : "Save cycle"}
                  </span>

                  {!busy && (
                    <span>→</span>
                  )}
                </button>
              </form>
            </GlassCard>

            <div className="tracker-sidebar">
              <GlassCard
                accent="samiha"
                className="tracker-side"
              >
                <div className="sidebar-label">
                  <span>
                    your rhythm
                  </span>
                  <i />
                </div>

                <div className="stat-pair">
                  <div className="tracker-stat-card">
                    <span>Average</span>

                    <strong>
                      {averageCycle
                        ? averageCycle
                        : "—"}
                    </strong>

                    {averageCycle && (
                      <small>days</small>
                    )}
                  </div>

                  <div className="tracker-stat-card">
                    <span>
                      Next estimate
                    </span>

                    <strong className="estimate-value">
                      {nextPeriod || "—"}
                    </strong>

                    <small>
                      {nextPeriod
                        ? "approximate"
                        : "add 2 cycles"}
                    </small>
                  </div>
                </div>

                <div className="current-log">
                  <div className="current-log-top">
                    <span>
                      Latest entry
                    </span>

                    <span className="current-dot" />
                  </div>

                  {currentCycle ? (
                    <>
                      <strong>
                        {formatDate(
                          currentCycle.startDate
                        )}
                      </strong>

                      <p>
                        {capitalize(
                          currentCycle.flow
                        )}{" "}
                        flow ·{" "}
                        {currentCycle.duration}{" "}
                        days
                      </p>
                    </>
                  ) : (
                    <>
                      <strong>
                        No entries yet
                      </strong>

                      <p>
                        Your first saved cycle
                        will appear here.
                      </p>
                    </>
                  )}
                </div>

                <div className="history-heading">
                  <div>
                    <span>
                      Private history
                    </span>

                    <small>
                      {cycles.length} entries
                    </small>
                  </div>
                </div>

                <div className="tracker-list">
                  {sortedCycles
                    .slice(0, 8)
                    .map(
                      (cycle, index) => (
                        <div
                          className="tracker-row"
                          key={cycle.id}
                        >
                          <div className="timeline-marker">
                            <span />

                            {index !==
                              Math.min(
                                sortedCycles.length -
                                  1,
                                7
                              ) && (
                              <i />
                            )}
                          </div>

                          <div className="tracker-row-content">
                            <strong>
                              {formatDate(
                                cycle.startDate
                              )}
                            </strong>

                            <small>
                              {capitalize(
                                cycle.flow
                              )}{" "}
                              flow ·{" "}
                              {cycle.duration}{" "}
                              days
                              {cycle.symptoms
                                ?.length
                                ? ` · ${cycle.symptoms.length} symptom${
                                    cycle.symptoms
                                      .length >
                                    1
                                      ? "s"
                                      : ""
                                  }`
                                : ""}
                            </small>
                          </div>

                          <button
                            className="delete-button"
                            type="button"
                            onClick={() =>
                              removeCycle(
                                cycle.id
                              )
                            }
                            aria-label="Delete cycle"
                          >
                            ×
                          </button>
                        </div>
                      )
                    )}

                  {!sortedCycles.length && (
                    <div className="empty-state">
                      <span>✿</span>

                      <strong>
                        No cycles logged
                      </strong>

                      <p>
                        Your private history
                        will appear here after
                        your first entry.
                      </p>
                    </div>
                  )}
                </div>
              </GlassCard>
            </div>
          </div>
        </motion.div>
      ) : (
        /* ====================================================
           WORKOUT MODE
        ==================================================== */

        <motion.div
          className="workout-space"
          key="workout"
          initial={{
            opacity: 0,
            y: 14,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            duration: 0.4,
          }}
        >
          {/* WORKOUT NAV */}

          <div className="workout-view-tabs">
            <button
              type="button"
              className={
                workoutView === "dashboard"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setWorkoutView(
                  "dashboard"
                )
              }
            >
              <span>01</span>
              Dashboard
            </button>

            <button
              type="button"
              className={
                workoutView === "assistant"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setWorkoutView(
                  "assistant"
                )
              }
            >
              <span>02</span>
              Assistant
            </button>

            <button
              type="button"
              className={
                workoutView === "log"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setWorkoutView("log")
              }
            >
              <span>03</span>
              Log workout
            </button>

            <button
              type="button"
              className={
                workoutView === "history"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setWorkoutView(
                  "history"
                )
              }
            >
              <span>04</span>
              History
            </button>
          </div>

          {/* ================================================
              DASHBOARD
          ================================================ */}

          {workoutView === "dashboard" && (
            <motion.div
              className="workout-dashboard"
              initial={{
                opacity: 0,
                y: 12,
              }}
              animate={{
                opacity: 1,
                y: 0,
              }}
            >
              <div className="workout-command-card">
                <div className="command-glow" />

                <div className="command-top">
                  <div>
                    <span className="command-kicker">
                      HIS PRIVATE TRAINING SPACE
                    </span>

                    <h2>
                      Build the
                      <br />
                      <em>routine.</em>
                    </h2>

                    <p>
                      Strength grows through
                      consistent training,
                      regular meals and
                      enough recovery.
                    </p>
                  </div>

                  <div className="command-number">
                    <span>GYM</span>
                    <strong>01</strong>
                  </div>
                </div>

                <div className="command-bottom">
                  <div>
                    <span>
                      THIS WEEK
                    </span>

                    <strong>
                      {weeklySessions}{" "}
                      <small>
                        sessions
                      </small>
                    </strong>
                  </div>

                  <div>
                    <span>
                      7 DAYS
                    </span>

                    <strong>
                      {last7}{" "}
                      <small>
                        logged
                      </small>
                    </strong>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setWorkoutView(
                        "log"
                      )
                    }
                  >
                    <span>+</span>
                    Log session
                  </button>
                </div>
              </div>

              {/* STATS */}

              <div className="training-stat-grid">
                <div className="training-stat">
                  <span>
                    WEEKLY RHYTHM
                  </span>

                  <strong>
                    {consistencyPercentage}%
                  </strong>

                  <small>
                    {consistencyLabel}
                  </small>
                </div>

                <div className="training-stat">
                  <span>
                    WEEKLY MINUTES
                  </span>

                  <strong>
                    {weeklyMinutes || "—"}
                  </strong>

                  <small>
                    Logged training time
                  </small>
                </div>

                <div className="training-stat">
                  <span>
                    TOTAL SESSIONS
                  </span>

                  <strong>
                    {workouts.length}
                  </strong>

                  <small>
                    All logged sessions
                  </small>
                </div>

                <div className="training-stat">
                  <span>
                    TRAINING TYPES
                  </span>

                  <strong>
                    {uniqueWorkoutTypes ||
                      "—"}
                  </strong>

                  <small>
                    Different categories
                  </small>
                </div>
              </div>

              {/* WEEK MAP */}

              <section className="training-section">
                <div className="section-heading">
                  <div>
                    <span>
                      THIS WEEK
                    </span>

                    <h3>
                      Training rhythm
                    </h3>
                  </div>

                  <small>
                    {weeklySessions}{" "}
                    sessions
                  </small>
                </div>

                <div className="week-map">
                  {weekMap.map((day) => {
                    const dayWorkouts =
                      workoutsForDate(
                        day.date
                      );

                    return (
                      <div
                        key={day.date}
                        className={`week-map-day ${
                          day.completed
                            ? "done"
                            : ""
                        } ${
                          day.isToday
                            ? "today"
                            : ""
                        }`}
                      >
                        <span>
                          {day.name}
                        </span>

                        <div className="week-circle">
                          {day.completed
                            ? "✓"
                            : day.short}
                        </div>

                        <small>
                          {day.completed
                            ? `${dayWorkouts.length} session${
                                dayWorkouts.length >
                                1
                                  ? "s"
                                  : ""
                              }`
                            : day.isToday
                            ? "today"
                            : "—"}
                        </small>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* TODAY */}

              <section className="training-section">
                <div className="section-heading">
                  <div>
                    <span>
                      TODAY
                    </span>

                    <h3>
                      Today's training
                    </h3>
                  </div>

                  <button
                    type="button"
                    className="section-action"
                    onClick={() =>
                      setWorkoutView(
                        "log"
                      )
                    }
                  >
                    + Log
                  </button>
                </div>

                {todayWorkouts.length ? (
                  <div className="today-workout-list">
                    {todayWorkouts.map(
                      (workout) => (
                        <div
                          className="today-workout"
                          key={workout.id}
                        >
                          <div className="today-workout-icon">
                            ✓
                          </div>

                          <div>
                            <strong>
                              {workout.exercise}
                            </strong>

                            <span>
                              {capitalize(
                                workout.type
                              )}

                              {workout.duration
                                ? ` · ${workout.duration} min`
                                : ""}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              removeWorkout(
                                workout.id
                              )
                            }
                          >
                            ×
                          </button>
                        </div>
                      )
                    )}
                  </div>
                ) : (
                  <div className="today-empty">
                    <div>
                      <span>+</span>
                    </div>

                    <div>
                      <strong>
                        Nothing logged today
                      </strong>

                      <p>
                        If today is a training
                        day, log the session
                        when you're done.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setWorkoutView(
                          "log"
                        )
                      }
                    >
                      Log workout →
                    </button>
                  </div>
                )}
              </section>

              {/* RECENT */}

              <section className="training-section">
                <div className="section-heading">
                  <div>
                    <span>
                      RECENT
                    </span>

                    <h3>
                      Latest sessions
                    </h3>
                  </div>

                  <button
                    type="button"
                    className="section-action"
                    onClick={() =>
                      setWorkoutView(
                        "history"
                      )
                    }
                  >
                    View all →
                  </button>
                </div>

                <div className="recent-session-grid">
                  {sortedWorkouts
                    .slice(0, 3)
                    .map((workout) => (
                      <div
                        className="recent-session"
                        key={workout.id}
                      >
                        <span className="session-date">
                          {formatDate(
                            workout.date
                          )}
                        </span>

                        <strong>
                          {workout.exercise}
                        </strong>

                        <small>
                          {capitalize(
                            workout.type
                          )}

                          {workout.duration
                            ? ` · ${workout.duration} min`
                            : ""}
                        </small>
                      </div>
                    ))}

                  {!sortedWorkouts.length && (
                    <div className="empty-state workout-empty">
                      <span>◒</span>

                      <strong>
                        No workouts yet
                      </strong>

                      <p>
                        Your first training
                        session will appear
                        here.
                      </p>
                    </div>
                  )}
                </div>
              </section>
            </motion.div>
          )}

          {/* ================================================
              ASSISTANT
          ================================================ */}

          {workoutView === "assistant" && (
            <motion.div
              className="assistant-page"
              initial={{
                opacity: 0,
                y: 12,
              }}
              animate={{
                opacity: 1,
                y: 0,
              }}
            >
              <div className="assistant-hero">
                <div className="assistant-symbol">
                  <span>AI</span>
                </div>

                <div>
                  <span>
                    PERSONAL TRAINING
                    COMPANION
                  </span>

                  <h2>
                    The consistency
                    <br />
                    <em>assistant.</em>
                  </h2>

                  <p>
                    Simple guidance for
                    keeping training,
                    regular meals,
                    hydration and recovery
                    in a steady rhythm.
                  </p>
                </div>

                <strong>02</strong>
              </div>

              <div className="assistant-message-card">
                <div className="assistant-message-top">
                  <span className="assistant-live-dot" />

                  <span>
                    TODAY'S NOTE
                  </span>
                </div>

                <blockquote>
                  “{assistantMessage}”
                </blockquote>

                <div className="assistant-message-footer">
                  <span>
                    Based on your
                    logged activity
                  </span>

                  <strong>
                    {weeklySessions}{" "}
                    sessions this week
                  </strong>
                </div>
              </div>

              <div className="assistant-grid">
                <div className="assistant-focus-card primary">
                  <span>
                    01 · TRAINING
                  </span>

                  <div className="assistant-focus-icon">
                    ↑
                  </div>

                  <h3>
                    Keep training
                    manageable.
                  </h3>

                  <p>
                    Focus on completing
                    your planned session
                    rather than trying to
                    make every workout
                    perfect.
                  </p>

                  <button
                    type="button"
                    onClick={() =>
                      setWorkoutView(
                        "log"
                      )
                    }
                  >
                    {assistantActionText}
                    <span>→</span>
                  </button>
                </div>

                <div className="assistant-focus-card">
                  <span>
                    02 · MEALS
                  </span>

                  <div className="assistant-focus-icon">
                    +
                  </div>

                  <h3>
                    Keep meals regular.
                  </h3>

                  <p>
                    Training is easier
                    to sustain when
                    meals aren't
                    constantly skipped.
                  </p>

                  <small>
                    Daily reminder
                  </small>
                </div>

                <div className="assistant-focus-card">
                  <span>
                    03 · RECOVERY
                  </span>

                  <div className="assistant-focus-icon">
                    ○
                  </div>

                  <h3>
                    Recovery counts.
                  </h3>

                  <p>
                    Rest days, sleep and
                    hydration are part
                    of a sustainable
                    training routine.
                  </p>

                  <small>
                    Protect the routine
                  </small>
                </div>
              </div>

              <div className="next-win-card">
                <div className="next-win-number">
                  01
                </div>

                <div>
                  <span>
                    NEXT SMALL WIN
                  </span>

                  <h3>
                    {todayWorkouts.length
                      ? "Keep today's recovery steady."
                      : "Complete your next planned session."}
                  </h3>

                  <p>
                    You don't need to make
                    the entire month perfect.
                    Focus on the next
                    healthy, manageable step.
                  </p>
                </div>
              </div>

              <div className="assistant-note">
                <span>NOTE</span>

                <p>
                  This assistant is a
                  routine companion, not a
                  medical or nutrition
                  professional. If there
                  are genuine concerns about
                  growth, weight or health,
                  talking with a qualified
                  healthcare professional is
                  the right next step.
                </p>
              </div>
            </motion.div>
          )}

          {/* ================================================
              LOG WORKOUT
          ================================================ */}

          {workoutView === "log" && (
            <motion.div
              className="log-workout-page"
              initial={{
                opacity: 0,
                y: 12,
              }}
              animate={{
                opacity: 1,
                y: 0,
              }}
            >
              <div className="log-heading">
                <div>
                  <span>
                    03 · TRAINING LOG
                  </span>

                  <h2>
                    Log a
                    <br />
                    <em>session.</em>
                  </h2>

                  <p>
                    Record what you trained,
                    how long you trained and
                    anything worth remembering.
                  </p>
                </div>

                <div className="log-index">
                  <span>
                    PRIVATE
                  </span>

                  <strong>
                    GYM
                  </strong>
                </div>
              </div>

              <div className="log-layout">
                <GlassCard
                  accent="him"
                  className="workout-form-card"
                >
                  <form
                    className="tracker-form"
                    onSubmit={submitWorkout}
                  >
                    <div className="form-section-label">
                      <span>01</span>
                      Training details
                    </div>

                    <label>
                      <span>Date</span>

                      <input
                        type="date"
                        value={
                          workoutForm.date
                        }
                        onChange={(e) =>
                          setWorkoutForm({
                            ...workoutForm,
                            date: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      <span>
                        Workout / exercise
                      </span>

                      <input
                        required
                        placeholder="e.g. Chest + triceps"
                        value={
                          workoutForm.exercise
                        }
                        onChange={(e) =>
                          setWorkoutForm({
                            ...workoutForm,
                            exercise:
                              e.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      <span>Type</span>

                      <select
                        value={
                          workoutForm.type
                        }
                        onChange={(e) =>
                          setWorkoutForm({
                            ...workoutForm,
                            type: e.target.value,
                          })
                        }
                      >
                        {WORKOUT_TYPES.map(
                          (type) => (
                            <option
                              key={type}
                              value={type}
                            >
                              {capitalize(
                                type
                              )}
                            </option>
                          )
                        )}
                      </select>
                    </label>

                    <label>
                      <span>
                        Duration
                      </span>

                      <div className="input-with-suffix">
                        <input
                          type="number"
                          min="1"
                          value={
                            workoutForm.duration
                          }
                          placeholder="60"
                          onChange={(e) =>
                            setWorkoutForm({
                              ...workoutForm,
                              duration:
                                e.target.value,
                            })
                          }
                        />

                        <span>min</span>
                      </div>
                    </label>

                    <label className="form-field wide">
                      <div className="field-heading">
                        <span>
                          Training notes
                        </span>

                        <small>
                          Optional
                        </small>
                      </div>

                      <textarea
                        rows="5"
                        placeholder="Sets, reps, how it went…"
                        value={
                          workoutForm.notes
                        }
                        onChange={(e) =>
                          setWorkoutForm({
                            ...workoutForm,
                            notes:
                              e.target.value,
                          })
                        }
                      />
                    </label>

                    <button
                      className="tracker-submit"
                      disabled={busy}
                      type="submit"
                    >
                      <span>
                        {busy
                          ? "Saving…"
                          : "Log workout"}
                      </span>

                      {!busy && (
                        <span>→</span>
                      )}
                    </button>
                  </form>
                </GlassCard>

                <div className="log-side">
                  <div className="log-side-card">
                    <span>
                      QUICK CONTEXT
                    </span>

                    <strong>
                      {weeklySessions}
                    </strong>

                    <p>
                      sessions already logged
                      this week.
                    </p>
                  </div>

                  <div className="log-side-card">
                    <span>
                      WEEKLY MINUTES
                    </span>

                    <strong>
                      {weeklyMinutes || "—"}
                    </strong>

                    <p>
                      Keep your focus on a
                      sustainable routine.
                    </p>
                  </div>

                  <div className="log-side-note">
                    <span>TIP</span>

                    <p>
                      Notes can be simple:
                      exercises, sets, reps or
                      how the session felt.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ================================================
              HISTORY
          ================================================ */}

          {workoutView === "history" && (
            <motion.div
              className="history-page"
              initial={{
                opacity: 0,
                y: 12,
              }}
              animate={{
                opacity: 1,
                y: 0,
              }}
            >
              <div className="history-header">
                <div>
                  <span>
                    04 · PRIVATE ARCHIVE
                  </span>

                  <h2>
                    Training
                    <br />
                    <em>history.</em>
                  </h2>

                  <p>
                    Every workout you have
                    logged stays connected to
                    your private account.
                  </p>
                </div>

                <div className="history-total">
                  <strong>
                    {workouts.length}
                  </strong>

                  <span>
                    total sessions
                  </span>
                </div>
              </div>

              <div className="history-summary">
                <div>
                  <span>
                    7 DAYS
                  </span>

                  <strong>
                    {last7}
                  </strong>

                  <small>
                    logged workouts
                  </small>
                </div>

                <div>
                  <span>
                    MINUTES
                  </span>

                  <strong>
                    {totalWorkoutMinutes ||
                      "—"}
                  </strong>

                  <small>
                    total training time
                  </small>
                </div>

                <div>
                  <span>
                    TYPES
                  </span>

                  <strong>
                    {uniqueWorkoutTypes ||
                      "—"}
                  </strong>

                  <small>
                    categories used
                  </small>
                </div>
              </div>

              <div className="history-list">
                {sortedWorkouts.map(
                  (workout) => (
                    <article
                      className="history-item"
                      key={workout.id}
                    >
                      <div className="history-date">
                        <span>
                          {formatDate(
                            workout.date
                          )}
                        </span>

                        <strong>
                          {capitalize(
                            workout.type
                          )}
                        </strong>
                      </div>

                      <div className="history-item-main">
                        <h3>
                          {workout.exercise}
                        </h3>

                        <div className="history-meta">
                          {workout.duration && (
                            <span>
                              {
                                workout.duration
                              }{" "}
                              min
                            </span>
                          )}

                          <span>
                            {capitalize(
                              workout.type
                            )}
                          </span>
                        </div>

                        {workout.notes && (
                          <p>
                            {workout.notes}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        className="history-delete"
                        onClick={() =>
                          removeWorkout(
                            workout.id
                          )
                        }
                        aria-label="Delete workout"
                      >
                        ×
                      </button>
                    </article>
                  )
                )}

                {!sortedWorkouts.length && (
                  <div className="history-empty">
                    <span>◒</span>

                    <strong>
                      Your archive is empty.
                    </strong>

                    <p>
                      Log your first session
                      and it will appear here.
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setWorkoutView(
                          "log"
                        )
                      }
                    >
                      Log first workout →
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </motion.div>
      )}

      {/* ======================================================
          TOAST
      ====================================================== */}

      <AnimatePresence>
        {notice && (
          <motion.div
            className="my-space-toast"
            initial={{
              opacity: 0,
              y: 16,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
            exit={{
              opacity: 0,
              y: 16,
            }}
          >
            <span>✓</span>
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================
   HELPERS
============================================================ */

function formatDate(value) {
  if (!value) return "—";

  return new Date(
    `${value}T00:00:00`
  ).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function capitalize(value = "") {
  return value
    .split(" ")
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1)
    )
    .join(" ");
}