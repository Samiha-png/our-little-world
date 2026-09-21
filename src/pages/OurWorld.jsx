import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import GlassCard from "../components/GlassCard";

import {
  listenGoals,
  addGoal,
  updateGoalProgress,
  listenDailyQuestion,
  answerDailyQuestion,
  pickDailyQuestion,
  listenMemories,
  listenDailyConnection,
  listenNotes,
  addNote,
  deleteNote,
  listenDay,
  todayKey,
} from "../services/data";

import "./OurWorld.css";

export default function OurWorld({ ctx }) {
  const { spaceId, user, profile, partner } = ctx;

  const dateStr = todayKey();

  const myName =
    profile?.displayName ||
    user?.email?.split("@")[0] ||
    "You";

  const partnerName =
    partner?.displayName ||
    "Your partner";

  /* =========================================================
     STATE
  ========================================================= */

  const [goals, setGoals] = useState([]);
  const [todaysQuestion, setTodaysQuestion] = useState(null);
  const [memories, setMemories] = useState([]);
  const [connections, setConnections] = useState([]);
  const [notes, setNotes] = useState([]);
  const [dayProgress, setDayProgress] = useState(null);

  const [weeklyProgress, setWeeklyProgress] = useState({});

  const [answer, setAnswer] = useState("");
  const [noteText, setNoteText] = useState("");
  const [goalTitle, setGoalTitle] = useState("");

  const [savingAnswer, setSavingAnswer] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);

  /* =========================================================
     REALTIME LISTENERS
  ========================================================= */

  useEffect(() => {
    if (!spaceId || !user?.uid) return;

    const cleanups = [];

    try {
      const cleanupGoals = listenGoals(
        spaceId,
        setGoals
      );

      if (typeof cleanupGoals === "function") {
        cleanups.push(cleanupGoals);
      }
    } catch (error) {
      console.error(
        "Goals listener failed:",
        error
      );
    }

    try {
      const cleanupQuestion =
        listenDailyQuestion(
          spaceId,
          dateStr,
          setTodaysQuestion
        );

      if (typeof cleanupQuestion === "function") {
        cleanups.push(cleanupQuestion);
      }
    } catch (error) {
      console.error(
        "Daily question listener failed:",
        error
      );
    }

    try {
      const cleanupMemories =
        listenMemories(
          spaceId,
          setMemories
        );

      if (typeof cleanupMemories === "function") {
        cleanups.push(cleanupMemories);
      }
    } catch (error) {
      console.error(
        "Memories listener failed:",
        error
      );
    }

    try {
      const cleanupConnection =
        listenDailyConnection(
          spaceId,
          dateStr,
          setConnections
        );

      if (typeof cleanupConnection === "function") {
        cleanups.push(cleanupConnection);
      }
    } catch (error) {
      console.error(
        "Connection listener failed:",
        error
      );
    }

    try {
      const cleanupNotes = listenNotes(
        spaceId,
        setNotes
      );

      if (typeof cleanupNotes === "function") {
        cleanups.push(cleanupNotes);
      }
    } catch (error) {
      console.error(
        "Notes listener failed:",
        error
      );
    }

    try {
      const cleanupDay = listenDay(
        spaceId,
        dateStr,
        setDayProgress
      );

      if (typeof cleanupDay === "function") {
        cleanups.push(cleanupDay);
      }
    } catch (error) {
      console.error(
        "Day listener failed:",
        error
      );
    }

    return () => {
      cleanups.forEach((cleanup) => {
        try {
          cleanup();
        } catch (error) {
          console.error(
            "Listener cleanup failed:",
            error
          );
        }
      });
    };
  }, [
    spaceId,
    user?.uid,
    dateStr,
  ]);

  /* =========================================================
     WEEKLY REALTIME LISTENERS
  ========================================================= */

  useEffect(() => {
    if (!spaceId || !user?.uid) return;

    const cleanups = [];
    const weekDates = getCurrentWeekDates();

    weekDates.forEach((date) => {
      try {
        const cleanup = listenDay(
          spaceId,
          date,
          (data) => {
            setWeeklyProgress((previous) => ({
              ...previous,
              [date]: data || null,
            }));
          }
        );

        if (typeof cleanup === "function") {
          cleanups.push(cleanup);
        }
      } catch (error) {
        console.error(
          `Weekly listener failed for ${date}:`,
          error
        );
      }
    });

    return () => {
      cleanups.forEach((cleanup) => {
        try {
          cleanup();
        } catch (error) {
          console.error(
            "Weekly listener cleanup failed:",
            error
          );
        }
      });
    };
  }, [
    spaceId,
    user?.uid,
  ]);

  /* =========================================================
     HANDLERS
  ========================================================= */

  async function handleAnswer(event) {
    event.preventDefault();

    if (
      !answer.trim() ||
      savingAnswer
    ) {
      return;
    }

    setSavingAnswer(true);

    try {
      await answerDailyQuestion(
        spaceId,
        dateStr,
        user.uid,
        todaysQuestion,
        answer.trim()
      );

      setAnswer("");
    } catch (error) {
      console.error(
        "Question answer failed:",
        error
      );
    } finally {
      setSavingAnswer(false);
    }
  }

  async function handleAddGoal(event) {
    event.preventDefault();

    if (
      !goalTitle.trim() ||
      savingGoal
    ) {
      return;
    }

    setSavingGoal(true);

    try {
      await addGoal(
        spaceId,
        user.uid,
        myName,
        {
          title: goalTitle.trim(),
        }
      );

      setGoalTitle("");
    } catch (error) {
      console.error(
        "Goal creation failed:",
        error
      );
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleGoalProgress(
    goalId,
    value
  ) {
    try {
      await updateGoalProgress(
        spaceId,
        goalId,
        Number(value)
      );
    } catch (error) {
      console.error(
        "Goal progress update failed:",
        error
      );
    }
  }

  async function handleAddNote(event) {
    event.preventDefault();

    if (
      !noteText.trim() ||
      savingNote
    ) {
      return;
    }

    setSavingNote(true);

    try {
      await addNote(
        spaceId,
        user.uid,
        myName,
        noteText.trim()
      );

      setNoteText("");
    } catch (error) {
      console.error(
        "Note creation failed:",
        error
      );
    } finally {
      setSavingNote(false);
    }
  }

  async function handleDeleteNote(noteId) {
    if (!noteId) return;

    try {
      await deleteNote(
        spaceId,
        noteId
      );
    } catch (error) {
      console.error(
        "Note deletion failed:",
        error
      );
    }
  }

  async function handlePickQuestion() {
    try {
      await pickDailyQuestion(
        spaceId,
        dateStr
      );
    } catch (error) {
      console.error(
        "Question selection failed:",
        error
      );
    }
  }

  /* =========================================================
     TODAY PROGRESS
  ========================================================= */

  const myProgress = useMemo(() => {
    if (!dayProgress) return 0;

    const progress =
      dayProgress.progress ||
      dayProgress;

    const completions =
      progress?.taskCompletions ||
      {};

    const routines =
      progress?.routineCompletions ||
      {};

    const habits =
      progress?.habits ||
      {};

    const goalsProgress =
      progress?.goals ||
      {};

    const completedTasks =
      Object.values(completions)
        .filter(Boolean)
        .length;

    const completedRoutines =
      Object.values(routines)
        .filter(Boolean)
        .length;

    const completedHabits =
      Object.values(habits)
        .filter(Boolean)
        .length;

    const completedGoals =
      Object.values(goalsProgress)
        .filter(Boolean)
        .length;

    const total =
      completedTasks +
      completedRoutines +
      completedHabits +
      completedGoals;

    return Math.min(
      100,
      Math.round(
        (total / 10) * 100
      )
    );
  }, [dayProgress]);

  const partnerProgress = useMemo(() => {
    if (!dayProgress) return 0;

    const partnerUid =
      partner?.uid ||
      partner?.id;

    if (!partnerUid) return 0;

    const partnerData =
      dayProgress?.members?.[partnerUid] ||
      dayProgress?.users?.[partnerUid] ||
      dayProgress?.[partnerUid];

    if (!partnerData) return 0;

    const completions =
      partnerData?.taskCompletions ||
      {};

    const routines =
      partnerData?.routineCompletions ||
      {};

    const habits =
      partnerData?.habits ||
      {};

    const completed =
      Object.values(completions)
        .filter(Boolean)
        .length +
      Object.values(routines)
        .filter(Boolean)
        .length +
      Object.values(habits)
        .filter(Boolean)
        .length;

    return Math.min(
      100,
      Math.round(
        (completed / 10) * 100
      )
    );
  }, [
    dayProgress,
    partner,
  ]);

  const myTotalToday = useMemo(() => {
    if (!dayProgress) return 0;

    const progress =
      dayProgress.progress ||
      dayProgress;

    const tasks =
      Object.values(
        progress?.taskCompletions || {}
      ).filter(Boolean).length;

    const routines =
      Object.values(
        progress?.routineCompletions || {}
      ).filter(Boolean).length;

    const habits =
      Object.values(
        progress?.habits || {}
      ).filter(Boolean).length;

    return (
      tasks +
      routines +
      habits
    );
  }, [dayProgress]);

  const partnerTotalToday = useMemo(() => {
    const partnerUid =
      partner?.uid ||
      partner?.id;

    if (
      !partnerUid ||
      !dayProgress
    ) {
      return 0;
    }

    const partnerData =
      dayProgress?.members?.[partnerUid] ||
      dayProgress?.users?.[partnerUid] ||
      dayProgress?.[partnerUid];

    if (!partnerData) return 0;

    return (
      Object.values(
        partnerData?.taskCompletions || {}
      ).filter(Boolean).length +
      Object.values(
        partnerData?.routineCompletions || {}
      ).filter(Boolean).length +
      Object.values(
        partnerData?.habits || {}
      ).filter(Boolean).length
    );
  }, [
    dayProgress,
    partner,
  ]);

  /* =========================================================
     WEEKLY REVIEW
  ========================================================= */

  const weeklyDates = useMemo(() => {
    return getCurrentWeekDates();
  }, []);

  const weeklyStats = useMemo(() => {
    let myCompleted = 0;
    let partnerCompleted = 0;

    let myActiveDays = 0;
    let partnerActiveDays = 0;

    let sharedActiveDays = 0;

    weeklyDates.forEach((date) => {
      const rawDay =
        weeklyProgress?.[date];

      if (!rawDay) return;

      const myData =
        rawDay?.progress ||
        rawDay?.users?.[user?.uid] ||
        rawDay?.members?.[user?.uid] ||
        rawDay?.[user?.uid] ||
        {};

      const partnerUid =
        partner?.uid ||
        partner?.id;

      const partnerData =
        rawDay?.members?.[partnerUid] ||
        rawDay?.users?.[partnerUid] ||
        rawDay?.[partnerUid] ||
        {};

      const myCount =
        countCompletedItems(
          myData
        );

      const partnerCount =
        countCompletedItems(
          partnerData
        );

      myCompleted += myCount;
      partnerCompleted += partnerCount;

      if (myCount > 0) {
        myActiveDays += 1;
      }

      if (partnerCount > 0) {
        partnerActiveDays += 1;
      }

      if (
        myCount > 0 &&
        partnerCount > 0
      ) {
        sharedActiveDays += 1;
      }
    });

    const totalCompleted =
      myCompleted +
      partnerCompleted;

    const totalActiveDays =
      weeklyDates.filter((date) => {
        const rawDay =
          weeklyProgress?.[date];

        if (!rawDay) return false;

        const myData =
          rawDay?.progress ||
          rawDay?.users?.[user?.uid] ||
          rawDay?.members?.[user?.uid] ||
          rawDay?.[user?.uid] ||
          {};

        const partnerUid =
          partner?.uid ||
          partner?.id;

        const partnerData =
          rawDay?.members?.[partnerUid] ||
          rawDay?.users?.[partnerUid] ||
          rawDay?.[partnerUid] ||
          {};

        return (
          countCompletedItems(
            myData
          ) > 0 ||
          countCompletedItems(
            partnerData
          ) > 0
        );
      }).length;

    return {
      myCompleted,
      partnerCompleted,
      totalCompleted,
      myActiveDays,
      partnerActiveDays,
      sharedActiveDays,
      totalActiveDays,
    };
  }, [
    weeklyDates,
    weeklyProgress,
    user?.uid,
    partner,
  ]);

  const weeklyCompletionPercent =
    useMemo(() => {
      const possible =
        weeklyDates.length *
        10 *
        2;

      if (!possible) return 0;

      return Math.min(
        100,
        Math.round(
          (weeklyStats.totalCompleted /
            possible) *
            100
        )
      );
    }, [
      weeklyDates,
      weeklyStats,
    ]);

  const weekMemoryCount =
    useMemo(() => {
      if (!Array.isArray(memories)) {
        return 0;
      }

      return memories.filter(
        (memory) => {
          const memoryDate =
            getMemoryDateKey(
              memory
            );

          return (
            memoryDate &&
            weeklyDates.includes(
              memoryDate
            )
          );
        }
      ).length;
    }, [
      memories,
      weeklyDates,
    ]);

  const isSunday = useMemo(() => {
    return new Date().getDay() === 0;
  }, []);

  /* =========================================================
     CONNECTION
  ========================================================= */

  const myConnection = useMemo(() => {
    return connections.find(
      (item) =>
        item.authorUid === user?.uid ||
        item.uid === user?.uid ||
        item.userId === user?.uid
    );
  }, [
    connections,
    user?.uid,
  ]);

  const partnerConnection =
    useMemo(() => {
      const partnerUid =
        partner?.uid ||
        partner?.id;

      if (!partnerUid) return null;

      return connections.find(
        (item) =>
          item.authorUid === partnerUid ||
          item.uid === partnerUid ||
          item.userId === partnerUid
      );
    }, [
      connections,
      partner,
    ]);

  const connectionCount =
    connections.length;

  /* =========================================================
     GOALS
  ========================================================= */

  const activeGoals = useMemo(() => {
    return goals.filter(
      (goal) =>
        goal.status !== "completed" &&
        !goal.completed
    );
  }, [goals]);

  const completedGoals =
    useMemo(() => {
      return goals.filter(
        (goal) =>
          goal.status === "completed" ||
          goal.completed
      );
    }, [goals]);

  const nextGoal =
    activeGoals[0] ||
    goals[0] ||
    null;

  const goalProgressValue = (
    goal
  ) => {
    const value = Number(
      goal?.progress ??
      goal?.percent ??
      0
    );

    return Math.max(
      0,
      Math.min(
        100,
        value
      )
    );
  };

  /* =========================================================
     MEMORY
  ========================================================= */

  const recentMemories =
    useMemo(() => {
      return Array.isArray(memories)
        ? memories.slice(0, 6)
        : [];
    }, [memories]);

  const featuredMemory =
    recentMemories[0] ||
    null;

  /* =========================================================
     DATE
  ========================================================= */

  const formattedDate =
    useMemo(() => {
      try {
        return new Intl.DateTimeFormat(
          "en-US",
          {
            weekday: "long",
            month: "long",
            day: "numeric",
          }
        ).format(new Date());
      } catch {
        return dateStr;
      }
    }, [dateStr]);

  /* =========================================================
     NOTES
  ========================================================= */

  const sortedNotes =
    useMemo(() => {
      if (!Array.isArray(notes)) {
        return [];
      }

      return [...notes].sort(
        (a, b) => {
          const aTime =
            a?.createdAt?.seconds ||
            a?.createdAt?._seconds ||
            a?.createdAt ||
            0;

          const bTime =
            b?.createdAt?.seconds ||
            b?.createdAt?._seconds ||
            b?.createdAt ||
            0;

          return (
            Number(bTime) -
            Number(aTime)
          );
        }
      );
    }, [notes]);

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <main className="ourworld-page">

      {/* =====================================================
          AMBIENT BACKGROUND
      ===================================================== */}

      <div
        className="ourworld-orb ourworld-orb-one"
        aria-hidden="true"
      />

      <div
        className="ourworld-orb ourworld-orb-two"
        aria-hidden="true"
      />

      <div
        className="ourworld-grain"
        aria-hidden="true"
      />

      {/* =====================================================
          INTRO
      ===================================================== */}

      <motion.section
        className="ourworld-intro-block"
        initial={{
          opacity: 0,
          y: 24,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          duration: 0.6,
        }}
      >
        <div className="ourworld-intro-copy">

          <p className="ourworld-kicker">
            OUR LITTLE WORLD
          </p>

          <h1 className="ourworld-title">
            A life we're
            <span>
              {" "}building together.
            </span>
          </h1>

          <p className="ourworld-subtitle">
            Small routines, quiet thoughts,
            shared goals and all the little
            things that make this space ours.
          </p>

        </div>

        <div className="ourworld-date-panel">

          <span className="ourworld-date-label">
            TODAY
          </span>

          <strong>
            {formattedDate}
          </strong>

          <span className="ourworld-date-status">
            {connectionCount > 0
              ? "Connected in our little world"
              : "A quiet day together"}
          </span>

        </div>
      </motion.section>

      {/* =====================================================
          SUNDAY WEEKLY REVIEW
      ===================================================== */}

      <motion.section
        className={`weekly-review ${
          isSunday
            ? "weekly-review-sunday"
            : ""
        }`}
        initial={{
          opacity: 0,
          y: 24,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          delay: 0.08,
          duration: 0.6,
        }}
      >

        <div className="weekly-review-top">

          <div>

            <p className="world-label">
              {isSunday
                ? "SUNDAY WEEKLY REVIEW"
                : "THIS WEEK"}
            </p>

            <h2>
              A little look
              <em>
                {" "}at our week.
              </em>
            </h2>

            <p className="weekly-review-subtitle">
              Small wins, shared effort and
              all the little things we did
              together.
            </p>

          </div>

          <div className="weekly-review-badge">

            <span>
              WEEK
            </span>

            <strong>
              {formatWeekRange(
                weeklyDates
              )}
            </strong>

          </div>

        </div>

        {/* MAIN WEEKLY SCORE */}

        <div className="weekly-review-main">

          <div className="weekly-score">

            <span className="weekly-score-label">
              OUR WEEK
            </span>

            <strong>
              {weeklyCompletionPercent}%
            </strong>

            <p>
              combined weekly progress
            </p>

            <div className="weekly-score-line">
              <span
                style={{
                  width: `${weeklyCompletionPercent}%`,
                }}
              />
            </div>

          </div>

          <div className="weekly-people">

            {/* YOU */}

            <div className="weekly-person">

              <div className="weekly-person-avatar weekly-avatar-you">
                {myName
                  ?.charAt(0)
                  ?.toUpperCase()}
              </div>

              <div>

                <span>
                  {myName}
                </span>

                <strong>
                  {weeklyStats.myCompleted}
                </strong>

                <small>
                  things done
                </small>

              </div>

            </div>

            {/* HIM */}

            <div className="weekly-person">

              <div className="weekly-person-avatar weekly-avatar-him">
                {partnerName
                  ?.charAt(0)
                  ?.toUpperCase()}
              </div>

              <div>

                <span>
                  {partnerName}
                </span>

                <strong>
                  {weeklyStats.partnerCompleted}
                </strong>

                <small>
                  things done
                </small>

              </div>

            </div>

          </div>

        </div>

        {/* WEEKLY STATS */}

        <div className="weekly-stats-grid">

          <div className="weekly-stat-card">

            <span className="weekly-stat-icon">
              ◷
            </span>

            <strong>
              {weeklyStats.totalActiveDays}
            </strong>

            <span>
              active days
            </span>

          </div>

          <div className="weekly-stat-card">

            <span className="weekly-stat-icon">
              ♡
            </span>

            <strong>
              {weeklyStats.sharedActiveDays}
            </strong>

            <span>
              days together
            </span>

          </div>

          <div className="weekly-stat-card">

            <span className="weekly-stat-icon">
              ✦
            </span>

            <strong>
              {connectionCount}
            </strong>

            <span>
              today's connections
            </span>

          </div>

          <div className="weekly-stat-card">

            <span className="weekly-stat-icon">
              ▫
            </span>

            <strong>
              {weekMemoryCount}
            </strong>

            <span>
              memories this week
            </span>

          </div>

        </div>

        {/* 7 DAY TIMELINE */}

        <div className="weekly-timeline">

          <div className="weekly-timeline-heading">

            <div>

              <span>
                THE WEEK
              </span>

              <strong>
                Seven little chapters.
              </strong>

            </div>

            <small>
              {weeklyStats.totalCompleted} total wins
            </small>

          </div>

          <div className="weekly-days">

            {weeklyDates.map((date) => {

              const rawDay =
                weeklyProgress?.[date];

              const myData =
                rawDay?.progress ||
                rawDay?.users?.[user?.uid] ||
                rawDay?.members?.[user?.uid] ||
                rawDay?.[user?.uid] ||
                {};

              const partnerUid =
                partner?.uid ||
                partner?.id;

              const partnerData =
                rawDay?.members?.[partnerUid] ||
                rawDay?.users?.[partnerUid] ||
                rawDay?.[partnerUid] ||
                {};

              const myCount =
                countCompletedItems(
                  myData
                );

              const partnerCount =
                countCompletedItems(
                  partnerData
                );

              const dayHasActivity =
                myCount > 0 ||
                partnerCount > 0;

              const isToday =
                date === dateStr;

              return (
                <div
                  className={`weekly-day ${
                    dayHasActivity
                      ? "has-activity"
                      : ""
                  } ${
                    isToday
                      ? "is-today"
                      : ""
                  }`}
                  key={date}
                >

                  <span className="weekly-day-name">
                    {getDayShortName(
                      date
                    )}
                  </span>

                  <div className="weekly-day-bars">

                    <span
                      className="weekly-day-bar weekly-day-bar-you"
                      style={{
                        height: `${Math.max(
                          8,
                          Math.min(
                            100,
                            myCount * 10
                          )
                        )}%`,
                      }}
                    />

                    <span
                      className="weekly-day-bar weekly-day-bar-him"
                      style={{
                        height: `${Math.max(
                          8,
                          Math.min(
                            100,
                            partnerCount * 10
                          )
                        )}%`,
                      }}
                    />

                  </div>

                  <span className="weekly-day-date">
                    {new Date(
                      `${date}T00:00:00`
                    ).getDate()}
                  </span>

                </div>
              );
            })}

          </div>

        </div>

        {/* WEEKLY MESSAGE */}

        <div className="weekly-review-message">

          <span className="weekly-message-mark">
            “
          </span>

          <div>

            <span>
              A LITTLE NOTE ABOUT THIS WEEK
            </span>

            <p>
              {weeklyStats.totalCompleted === 0
                ? "The week is still waiting for its little wins."
                : weeklyStats.sharedActiveDays >= 4
                ? "You both showed up through the week. That's a lot of little moments adding up."
                : weeklyStats.totalActiveDays >= 4
                ? "There were quite a few little wins this week. Keep building your rhythm together."
                : "Even the quieter weeks count. Every little thing you do together becomes part of your story."}
            </p>

          </div>

        </div>

      </motion.section>

      {/* =====================================================
          TODAY TOGETHER
      ===================================================== */}

      <motion.section
        className="ourworld-together"
        initial={{
          opacity: 0,
          y: 22,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          delay: 0.12,
          duration: 0.55,
        }}
      >

        <div className="together-heading">

          <div>

            <p className="world-label">
              TODAY TOGETHER
            </p>

            <h2>
              Same day.
              <em>
                {" "}Different little wins.
              </em>
            </h2>

          </div>

          <div className="together-total">

            <strong>
              {myTotalToday +
                partnerTotalToday}
            </strong>

            <span>
              things done
            </span>

          </div>

        </div>

        <div className="together-people">

          {/* YOU */}

          <div className="together-person">

            <div className="person-top">

              <div className="person-avatar person-avatar-you">
                {myName
                  ?.charAt(0)
                  ?.toUpperCase()}
              </div>

              <div>

                <span className="person-label">
                  YOU
                </span>

                <strong>
                  {myName}
                </strong>

              </div>

              <span className="person-percent">
                {myProgress}%
              </span>

            </div>

            <div className="person-progress">

              <span
                style={{
                  width: `${myProgress}%`,
                }}
              />

            </div>

            <p>
              {myTotalToday > 0
                ? `${myTotalToday} little wins today`
                : "Your day is just getting started"}
            </p>

          </div>

          <div className="together-divider">
            <span>
              +
            </span>
          </div>

          {/* PARTNER */}

          <div className="together-person">

            <div className="person-top">

              <div className="person-avatar person-avatar-him">
                {partnerName
                  ?.charAt(0)
                  ?.toUpperCase()}
              </div>

              <div>

                <span className="person-label">
                  HIM
                </span>

                <strong>
                  {partnerName}
                </strong>

              </div>

              <span className="person-percent">
                {partnerProgress}%
              </span>

            </div>

            <div className="person-progress">

              <span
                style={{
                  width: `${partnerProgress}%`,
                }}
              />

            </div>

            <p>
              {partnerTotalToday > 0
                ? `${partnerTotalToday} little wins today`
                : "His day is just getting started"}
            </p>

          </div>

        </div>

      </motion.section>

      {/* =====================================================
          BENTO
      ===================================================== */}

      <section className="ourworld-bento">

        {/* ===================================================
            GOALS
        =================================================== */}

        <motion.section
          className="world-bento-card goals-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.16,
          }}
        >

          <GlassCard
            accent="samiha"
            className="world-bento-inner"
          >

            <div className="world-card-heading">

              <div>

                <p className="world-label">
                  SHARED GOALS
                </p>

                <h3>
                  Things we're
                  <em>
                    {" "}working toward.
                  </em>
                </h3>

              </div>

              <div className="world-stat">

                <strong>
                  {activeGoals.length}
                </strong>

                <small>
                  active
                </small>

              </div>

            </div>

            <form
              onSubmit={handleAddGoal}
              className="goal-form"
            >

              <input
                type="text"
                value={goalTitle}
                onChange={(event) =>
                  setGoalTitle(
                    event.target.value
                  )
                }
                placeholder="Add a little goal..."
              />

              <button
                type="submit"
                disabled={savingGoal}
              >
                {savingGoal
                  ? "..."
                  : "Add"}
              </button>

            </form>

            <div className="goals-list">

              {goals
                .slice(0, 5)
                .map((goal) => {

                  const progress =
                    goalProgressValue(
                      goal
                    );

                  return (
                    <article
                      className="goal-item"
                      key={goal.id}
                    >

                      <div className="goal-item-top">

                        <div>

                          <strong>
                            {goal.title ||
                              "Untitled goal"}
                          </strong>

                          <span>
                            {goal.ownerName ||
                              goal.authorName ||
                              "Us"}
                          </span>

                        </div>

                        <b>
                          {progress}%
                        </b>

                      </div>

                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={progress}
                        onChange={(event) =>
                          handleGoalProgress(
                            goal.id,
                            event.target.value
                          )
                        }
                        aria-label={`Progress for ${
                          goal.title ||
                          "goal"
                        }`}
                      />

                    </article>
                  );
                })}

              {goals.length === 0 && (
                <div className="world-empty-state">

                  <span>
                    ○
                  </span>

                  <strong>
                    Nothing planned yet.
                  </strong>

                  <p>
                    Add one small thing
                    you're both moving toward.
                  </p>

                </div>
              )}

            </div>

            {completedGoals.length > 0 && (
              <div className="completed-goals-note">

                {completedGoals.length} goal
                {completedGoals.length !== 1
                  ? "s"
                  : ""}{" "}
                completed

              </div>
            )}

          </GlassCard>

        </motion.section>

        {/* ===================================================
            NEXT LITTLE THING
        =================================================== */}

        <motion.section
          className="world-bento-card next-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.20,
          }}
        >

          <GlassCard
            accent="gold"
            className="world-bento-inner next-inner"
          >

            <p className="world-label">
              NEXT LITTLE THING
            </p>

            {nextGoal ? (
              <>

                <h3 className="next-goal-title">
                  {nextGoal.title ||
                    "Something we're building"}
                </h3>

                <div className="next-goal-progress">

                  <span
                    style={{
                      width: `${
                        goalProgressValue(
                          nextGoal
                        )
                      }%`,
                    }}
                  />

                </div>

                <div className="next-goal-meta">

                  <span>
                    {goalProgressValue(
                      nextGoal
                    )}
                    % complete
                  </span>

                  <span>
                    {nextGoal.ownerName ||
                      "Together"}
                  </span>

                </div>

              </>
            ) : (
              <div className="next-empty">

                <span>
                  ✦
                </span>

                <h3>
                  Make something
                  <em>
                    {" "}yours.
                  </em>
                </h3>

                <p>
                  Your next shared goal
                  will appear here.
                </p>

              </div>
            )}

          </GlassCard>

        </motion.section>

        {/* ===================================================
            CONNECTION
        =================================================== */}

        <motion.section
          className="world-bento-card connection-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.24,
          }}
        >

          <GlassCard
            accent="him"
            className="world-bento-inner"
          >

            <div className="world-card-heading">

              <div>

                <p className="world-label">
                  CONNECTION
                </p>

                <h3>
                  How we're
                  <em>
                    {" "}showing up.
                  </em>
                </h3>

              </div>

              <div className="connection-count">
                {connectionCount}/2
              </div>

            </div>

            <div className="connection-people">

              <div
                className={`connection-person ${
                  myConnection
                    ? "is-active"
                    : ""
                }`}
              >

                <div className="connection-dot" />

                <div>

                  <strong>
                    {myName}
                  </strong>

                  <span>
                    {myConnection
                      ? "Checked in today"
                      : "Not checked in yet"}
                  </span>

                </div>

              </div>

              <div
                className={`connection-person ${
                  partnerConnection
                    ? "is-active"
                    : ""
                }`}
              >

                <div className="connection-dot" />

                <div>

                  <strong>
                    {partnerName}
                  </strong>

                  <span>
                    {partnerConnection
                      ? "Checked in today"
                      : "Not checked in yet"}
                  </span>

                </div>

              </div>

            </div>

            <div className="connection-message">

              <span className="connection-quote">
                “
              </span>

              <p>
                {myConnection?.text ||
                partnerConnection?.text
                  ? "A little connection was shared today."
                  : "Sometimes showing up is the whole point."}
              </p>

            </div>

          </GlassCard>

        </motion.section>

        {/* ===================================================
            MEMORIES
        =================================================== */}

        <motion.section
          className="world-bento-card memories-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.28,
          }}
        >

          <GlassCard
            accent="samiha"
            className="world-bento-inner memories-inner"
          >

            <div className="world-card-heading">

              <div>

                <p className="world-label">
                  MEMORY CORNER
                </p>

                <h3>
                  Little moments
                  <em>
                    {" "}worth keeping.
                  </em>
                </h3>

              </div>

              <div className="world-stat">

                <strong>
                  {memories.length}
                </strong>

                <small>
                  memories
                </small>

              </div>

            </div>

            {featuredMemory ? (
              <div className="memory-feature">

                {featuredMemory.imageUrl ||
                featuredMemory.url ? (
                  <img
                    src={
                      featuredMemory.imageUrl ||
                      featuredMemory.url
                    }
                    alt={
                      featuredMemory.title ||
                      "Our memory"
                    }
                  />
                ) : (
                  <div className="memory-placeholder">
                    <span>
                      ♡
                    </span>
                  </div>
                )}

                <div className="memory-feature-overlay">

                  <span>
                    MEMORY
                  </span>

                  <strong>
                    {featuredMemory.title ||
                      featuredMemory.caption ||
                      "A moment worth remembering"}
                  </strong>

                </div>

              </div>
            ) : (
              <div className="world-empty-state memory-empty">

                <span>
                  ♡
                </span>

                <strong>
                  Your memories live here.
                </strong>

                <p>
                  Save little moments
                  you'll want to revisit.
                </p>

              </div>
            )}

            {recentMemories.length > 1 && (
              <div className="memory-mini-grid">

                {recentMemories
                  .slice(1, 4)
                  .map((memory) => (
                    <div
                      className="memory-mini"
                      key={memory.id}
                    >

                      {memory.imageUrl ||
                      memory.url ? (
                        <img
                          src={
                            memory.imageUrl ||
                            memory.url
                          }
                          alt={
                            memory.title ||
                            "Memory"
                          }
                        />
                      ) : (
                        <span>
                          ♡
                        </span>
                      )}

                    </div>
                  ))}

              </div>
            )}

          </GlassCard>

        </motion.section>

        {/* ===================================================
            DAILY QUESTION
        =================================================== */}

        <motion.section
          className="world-bento-card question-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.32,
          }}
        >

          <GlassCard
            accent="gold"
            className="world-bento-inner question-inner"
          >

            <div className="world-card-heading">

              <div>

                <p className="world-label">
                  QUESTION FOR US
                </p>

                <h3>
                  A reason to
                  <em>
                    {" "}talk a little deeper.
                  </em>
                </h3>

              </div>

              <button
                type="button"
                className="question-refresh"
                onClick={
                  handlePickQuestion
                }
              >
                New question
              </button>

            </div>

            <div className="question-box">

              <span className="question-mark">
                ?
              </span>

              <p>
                {todaysQuestion?.question ||
                  todaysQuestion?.text ||
                  "What is one little thing that made you smile today?"}
              </p>

            </div>

            <form
              onSubmit={handleAnswer}
              className="question-form"
            >

              <textarea
                rows="3"
                value={answer}
                onChange={(event) =>
                  setAnswer(
                    event.target.value
                  )
                }
                placeholder="Write your answer..."
              />

              <button
                type="submit"
                disabled={
                  savingAnswer ||
                  !answer.trim()
                }
              >
                {savingAnswer
                  ? "Saving..."
                  : "Share answer"}
              </button>

            </form>

          </GlassCard>

        </motion.section>

        {/* ===================================================
            NOTES
        =================================================== */}

        <motion.section
          className="world-bento-card notes-card"
          initial={{
            opacity: 0,
            y: 22,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.36,
          }}
        >

          <GlassCard
            accent="gold"
            className="world-bento-inner notes-inner"
          >

            <div className="world-card-heading">

              <div>

                <p className="world-label">
                  OUR NOTES
                </p>

                <h3>
                  Don't forget
                  <em>
                    {" "}this.
                  </em>
                </h3>

                <p className="notes-description">
                  Little reminders, random
                  thoughts and things worth
                  keeping between us.
                </p>

              </div>

              <div className="world-stat notes-count">

                <strong>
                  {notes.length}
                </strong>

                <small>
                  {notes.length === 1
                    ? "note"
                    : "notes"}
                </small>

              </div>

            </div>

            <form
              onSubmit={handleAddNote}
              className="notes-form"
            >

              <textarea
                rows="3"
                value={noteText}
                onChange={(event) =>
                  setNoteText(
                    event.target.value
                  )
                }
                placeholder="Leave a little note for us..."
              />

              <button
                type="submit"
                disabled={
                  savingNote ||
                  !noteText.trim()
                }
              >
                {savingNote
                  ? "Saving..."
                  : "Save note"}
              </button>

            </form>

            <div className="notes-divider">

              <span>
                SAVED NOTES
              </span>

              <span>
                {notes.length}
              </span>

            </div>

            <div className="notes-stream">

              {sortedNotes.map((note) => (
                <article
                  className="note-item"
                  key={note.id}
                >

                  <div className="note-mark">
                    “
                  </div>

                  <div className="note-content">

                    <p>
                      {note.text ||
                        note.content ||
                        ""}
                    </p>

                    <div className="note-meta">

                      <div className="note-author">

                        <span className="note-author-dot" />

                        <span>
                          {note.authorName ||
                            note.name ||
                            "Us"}
                        </span>

                      </div>

                      {note.createdAt && (
                        <span className="note-date">
                          {formatNoteDate(
                            note.createdAt
                          )}
                        </span>
                      )}

                      {note.authorUid ===
                        user.uid && (
                        <button
                          type="button"
                          className="note-delete"
                          onClick={() =>
                            handleDeleteNote(
                              note.id
                            )
                          }
                          aria-label="Delete note"
                        >
                          Delete
                        </button>
                      )}

                    </div>

                  </div>

                </article>
              ))}

              {notes.length === 0 && (
                <div className="world-empty-state notes-empty">

                  <span>
                    ✎
                  </span>

                  <strong>
                    Leave the first note.
                  </strong>

                  <p>
                    Something small worth
                    remembering can live here.
                  </p>

                </div>
              )}

            </div>

          </GlassCard>

        </motion.section>

      </section>

      {/* =====================================================
          FOOTER STATS
      ===================================================== */}

      <motion.footer
        className="ourworld-footer"
        initial={{
          opacity: 0,
        }}
        animate={{
          opacity: 1,
        }}
        transition={{
          delay: 0.44,
        }}
      >

        <div className="footer-stat">

          <strong>
            {goals.length}
          </strong>

          <span>
            shared goals
          </span>

        </div>

        <div className="footer-line" />

        <div className="footer-stat">

          <strong>
            {notes.length}
          </strong>

          <span>
            little notes
          </span>

        </div>

        <div className="footer-line" />

        <div className="footer-stat">

          <strong>
            {memories.length}
          </strong>

          <span>
            memories
          </span>

        </div>

      </motion.footer>

    </main>
  );
}

/* =========================================================
   NOTE DATE HELPER
========================================================= */

function formatNoteDate(value) {
  try {
    if (!value) return "";

    if (
      typeof value === "object" &&
      typeof value.toDate === "function"
    ) {
      return value
        .toDate()
        .toLocaleDateString(
          "en-US",
          {
            month: "short",
            day: "numeric",
          }
        );
    }

    if (
      typeof value === "object" &&
      typeof value.seconds === "number"
    ) {
      return new Date(
        value.seconds * 1000
      ).toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
        }
      );
    }

    if (
      typeof value === "object" &&
      typeof value._seconds === "number"
    ) {
      return new Date(
        value._seconds * 1000
      ).toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
        }
      );
    }

    const date = new Date(value);

    if (
      Number.isNaN(
        date.getTime()
      )
    ) {
      return "";
    }

    return date.toLocaleDateString(
      "en-US",
      {
        month: "short",
        day: "numeric",
      }
    );
  } catch {
    return "";
  }
}

/* =========================================================
   WEEKLY HELPERS
========================================================= */

function getCurrentWeekDates() {
  const now = new Date();

  const day =
    now.getDay();

  /*
    Monday = first day
    Sunday = last day
  */

  const mondayOffset =
    day === 0
      ? -6
      : 1 - day;

  const monday =
    new Date(now);

  monday.setDate(
    now.getDate() +
      mondayOffset
  );

  monday.setHours(
    0,
    0,
    0,
    0
  );

  return Array.from(
    {
      length: 7,
    },
    (_, index) => {
      const date =
        new Date(monday);

      date.setDate(
        monday.getDate() +
          index
      );

      return toDateKey(
        date
      );
    }
  );
}

function countCompletedItems(
  data
) {
  if (!data) return 0;

  const tasks =
    Object.values(
      data?.taskCompletions || {}
    ).filter(Boolean).length;

  const routines =
    Object.values(
      data?.routineCompletions || {}
    ).filter(Boolean).length;

  const habits =
    Object.values(
      data?.habits || {}
    ).filter(Boolean).length;

  return (
    tasks +
    routines +
    habits
  );
}

function getDayShortName(
  dateString
) {
  try {
    return new Intl.DateTimeFormat(
      "en-US",
      {
        weekday: "short",
      }
    ).format(
      new Date(
        `${dateString}T00:00:00`
      )
    );
  } catch {
    return "";
  }
}

function formatWeekRange(
  dates
) {
  if (!dates?.length) {
    return "";
  }

  try {
    const start =
      new Date(
        `${dates[0]}T00:00:00`
      );

    const end =
      new Date(
        `${dates[dates.length - 1]}T00:00:00`
      );

    const startText =
      start.toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
        }
      );

    const endText =
      end.toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
        }
      );

    return `${startText} — ${endText}`;
  } catch {
    return "";
  }
}

function getMemoryDateKey(
  memory
) {
  if (!memory) return null;

  const value =
    memory.date ||
    memory.createdAt ||
    memory.created_at;

  if (!value) return null;

  try {
    if (
      typeof value === "object" &&
      typeof value.toDate === "function"
    ) {
      return toDateKey(
        value.toDate()
      );
    }

    if (
      typeof value === "object" &&
      typeof value.seconds === "number"
    ) {
      return toDateKey(
        new Date(
          value.seconds * 1000
        )
      );
    }

    if (
      typeof value === "object" &&
      typeof value._seconds === "number"
    ) {
      return toDateKey(
        new Date(
          value._seconds * 1000
        )
      );
    }

    return toDateKey(
      new Date(value)
    );
  } catch {
    return null;
  }
}

function toDateKey(date) {
  if (
    !date ||
    Number.isNaN(
      date.getTime()
    )
  ) {
    return null;
  }

  const year =
    date.getFullYear();

  const month =
    String(
      date.getMonth() + 1
    ).padStart(2, "0");

  const day =
    String(
      date.getDate()
    ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}