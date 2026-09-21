import {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import GlassCard from "../components/GlassCard";

import {
  listenTasks,
  addTask,
  renameTask,
  deleteTask,
  setTaskCompletion,

  listenDay,
  todayKey,

  listenHabits,
  addHabit,
  deleteHabit,
  setHabitCompletion,

  savePrivateMood,
  listenMood,
  setSharedMoodStatus,

  listenSupportRequests,
  sendSupportRequest,
  respondToSupportRequest,

  listenNotes,
  addVoiceNote,
  deleteNote
} from "../services/data";

import "./Today.css";

/* =========================================================
   CONSTANTS
========================================================= */

const CATEGORIES = [
  "Work",
  "Learning",
  "Exercise",
  "Skincare",
  "Personal",
  "Gym",
  "Office",
  "Reminders"
];

const FEELINGS = [
  "Happy",
  "Sad",
  "Overwhelmed",
  "Angry",
  "Lonely",
  "Tired",
  "Anxious",
  "Need affection",
  "Need space",
  "Need someone to listen"
];

const NEEDS = [
  "Comfort me",
  "Talk to me",
  "Send me something sweet",
  "Distract me",
  "Give me some space",
  "Just stay with me"
];

const HABIT_ICONS = [
  "💧",
  "🧘",
  "📚",
  "💻",
  "🏃",
  "🏋️",
  "🧴",
  "🪥",
  "😴",
  "🥗",
  "☀️",
  "🌙",
  "❤️",
  "✨",
  "🙏",
  "🎯"
];

const MOODS = [
  { emoji: "😊", label: "Bright" },
  { emoji: "😌", label: "Calm" },
  { emoji: "😔", label: "Low" },
  { emoji: "😤", label: "Frustrated" },
  { emoji: "🥹", label: "Tender" },
  { emoji: "😴", label: "Tired" },
  { emoji: "🤔", label: "Thoughtful" },
  { emoji: "🥰", label: "Warm" }
];

const VOICE_PROMPTS = [
  {
    icon: "💭",
    label: "Something on my mind"
  },
  {
    icon: "🤍",
    label: "Just wanted to say hi"
  },
  {
    icon: "✨",
    label: "Something good happened"
  },
  {
    icon: "🫶",
    label: "I need some support"
  },
  {
    icon: "🌙",
    label: "A little goodnight"
  },
  {
    icon: "🎙",
    label: "Just talk"
  }
];

/* =========================================================
   HELPERS
========================================================= */

function formatDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric"
  }).format(date);
}

function getGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";

  return "Good evening";
}

function getInitials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

function calculateStreak(completions = {}) {
  let streak = 0;
  const current = new Date();

  for (let index = 0; index < 365; index += 1) {
    const date = new Date(current);

    date.setDate(
      current.getDate() - index
    );

    const key = todayKey(date);

    if (completions[key]) {
      streak += 1;
    } else {
      break;
    }
  }

  return streak;
}

function getLastSevenDays() {
  return Array.from(
    { length: 7 },
    (_, index) => {
      const date = new Date();

      date.setDate(
        date.getDate() - (6 - index)
      );

      return {
        date,
        key: todayKey(date),
        short: new Intl.DateTimeFormat(
          "en-US",
          {
            weekday: "narrow"
          }
        ).format(date)
      };
    }
  );
}

function formatVoiceDuration(seconds = 0) {
  const safeSeconds = Math.max(
    0,
    Math.floor(Number(seconds) || 0)
  );

  const minutes = Math.floor(
    safeSeconds / 60
  );

  const remainingSeconds =
    safeSeconds % 60;

  return `${minutes}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

function formatVoiceDate(createdAt) {
  if (!createdAt) {
    return "Just now";
  }

  try {
    const date =
      typeof createdAt.toDate === "function"
        ? createdAt.toDate()
        : createdAt instanceof Date
          ? createdAt
          : new Date(createdAt);

    if (Number.isNaN(date.getTime())) {
      return "Just now";
    }

    const today = new Date();

    const sameDay =
      today.getFullYear() ===
        date.getFullYear() &&
      today.getMonth() ===
        date.getMonth() &&
      today.getDate() ===
        date.getDate();

    if (sameDay) {
      return new Intl.DateTimeFormat(
        "en-US",
        {
          hour: "numeric",
          minute: "2-digit"
        }
      ).format(date);
    }

    return new Intl.DateTimeFormat(
      "en-US",
      {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }
    ).format(date);
  } catch {
    return "Just now";
  }
}

/* =========================================================
   TODAY
========================================================= */

export default function Today({ ctx }) {
  const {
    spaceId,
    user,
    profile,
    partner
  } = ctx;

  const dateStr = todayKey();

  const myName =
    profile?.displayName ||
    user.email?.split("@")[0] ||
    "You";

  const partnerName =
    partner?.displayName ||
    partner?.email?.split("@")[0] ||
    "Them";

  /* =======================================================
     GENERAL STATE
  ======================================================= */

  const [tasks, setTasks] = useState([]);
  const [day, setDay] = useState(null);
  const [habits, setHabits] = useState([]);
  const [newTask, setNewTask] = useState("");
  const [category, setCategory] =
    useState("Personal");
  const [myMood, setMyMood] = useState(null);

  const [supportRequests, setSupportRequests] =
    useState([]);

  const [imHereOpen, setImHereOpen] =
    useState(false);

  const [feeling, setFeeling] =
    useState("");

  const [need, setNeed] =
    useState("");

  const [editingTaskId, setEditingTaskId] =
    useState(null);

  const [editingTitle, setEditingTitle] =
    useState("");

  const [busyTaskId, setBusyTaskId] =
    useState(null);

  const [addingTask, setAddingTask] =
    useState(false);

  const [taskError, setTaskError] =
    useState("");

  const [supportBusy, setSupportBusy] =
    useState(false);

  /* =======================================================
     HABIT STATE
  ======================================================= */

  const [habitOpen, setHabitOpen] =
    useState(false);

  const [habitName, setHabitName] =
    useState("");

  const [habitIcon, setHabitIcon] =
    useState("💧");

  const [addingHabit, setAddingHabit] =
    useState(false);

  const [habitBusyId, setHabitBusyId] =
    useState(null);

  const [habitError, setHabitError] =
    useState("");

  const [taskFilter, setTaskFilter] =
    useState("All");

  /* =======================================================
     VOICE STATE
  ======================================================= */

  const [notes, setNotes] = useState([]);

  const [
    selectedVoicePrompt,
    setSelectedVoicePrompt
  ] = useState(null);

  const [isRecording, setIsRecording] =
    useState(false);

  const [recordingSeconds, setRecordingSeconds] =
    useState(0);

  const [recordedBlob, setRecordedBlob] =
    useState(null);

  const [previewUrl, setPreviewUrl] =
    useState("");

  const [voiceError, setVoiceError] =
    useState("");

  const [voiceUploading, setVoiceUploading] =
    useState(false);

  const [playingNoteId, setPlayingNoteId] =
    useState(null);

  const [voiceProgress, setVoiceProgress] =
    useState({});

  const [voiceDurations, setVoiceDurations] =
    useState({});

  const mediaRecorderRef =
    useRef(null);

  const mediaStreamRef =
    useRef(null);

  const recordingChunksRef =
    useRef([]);

  const recordingStartedAtRef =
    useRef(null);

  const recordingTimerRef =
    useRef(null);

  const previewAudioRef =
    useRef(null);

  const audioRefs =
    useRef({});

  /* =======================================================
     FIREBASE LISTENERS
  ======================================================= */

  useEffect(() => {
    if (
      !spaceId ||
      !user?.uid
    ) {
      return undefined;
    }

    const unsubs = [
      listenTasks(
        spaceId,
        setTasks
      ),

      listenDay(
        spaceId,
        dateStr,
        setDay
      ),

      listenHabits(
        spaceId,
        setHabits
      ),

      listenMood(
        user.uid,
        dateStr,
        (m) => {
          setMyMood(
            m?.mood || null
          );
        }
      ),

      listenSupportRequests(
        spaceId,
        setSupportRequests
      ),

      listenNotes(
        spaceId,
        setNotes
      )
    ];

    return () => {
      unsubs.forEach(
        (unsubscribe) =>
          unsubscribe?.()
      );
    };
  }, [
    spaceId,
    user?.uid,
    dateStr
  ]);

  /* =======================================================
     VOICE CLEANUP
  ======================================================= */

  useEffect(() => {
    return () => {
      clearInterval(
        recordingTimerRef.current
      );

      mediaStreamRef.current
        ?.getTracks()
        .forEach((track) =>
          track.stop()
        );

      if (previewUrl) {
        URL.revokeObjectURL(
          previewUrl
        );
      }
    };
  }, [previewUrl]);

  /* =======================================================
     VOICE RECORDING TIMER
  ======================================================= */

  useEffect(() => {
    if (!isRecording) {
      clearInterval(
        recordingTimerRef.current
      );

      return undefined;
    }

    recordingTimerRef.current =
      window.setInterval(() => {
        if (
          recordingStartedAtRef.current
        ) {
          const elapsed = Math.floor(
            (Date.now() -
              recordingStartedAtRef.current) /
              1000
          );

          setRecordingSeconds(
            elapsed
          );
        }
      }, 250);

    return () => {
      clearInterval(
        recordingTimerRef.current
      );
    };
  }, [isRecording]);

  /* =======================================================
     DERIVED DATA
  ======================================================= */

  const myTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.ownerUid ===
          user.uid
      ),
    [tasks, user.uid]
  );

  const myHabits = useMemo(
    () =>
      habits.filter(
        (habit) =>
          habit.ownerUid ===
          user.uid
      ),
    [habits, user.uid]
  );

  const voiceNotes = useMemo(
    () =>
      notes.filter(
        (note) =>
          note.type === "voice" &&
          note.audioUrl
      ),
    [notes]
  );

  const myCompletions =
    day?.users?.[user.uid]
      ?.taskCompletions || {};

  const completedTasks =
    myTasks.filter(
      (task) =>
        !!myCompletions[task.id]
    ).length;

  const taskPercent =
    myTasks.length
      ? Math.round(
          (completedTasks /
            myTasks.length) *
            100
        )
      : 0;

  const completedHabits =
    myHabits.filter(
      (habit) =>
        !!habit.completions?.[
          dateStr
        ]
    ).length;

  const habitPercent =
    myHabits.length
      ? Math.round(
          (completedHabits /
            myHabits.length) *
            100
        )
      : 0;

  const totalItems =
    myTasks.length +
    myHabits.length;

  const completedItems =
    completedTasks +
    completedHabits;

  const overallPercent =
    totalItems
      ? Math.round(
          (completedItems /
            totalItems) *
            100
        )
      : 0;

  const remainingItems =
    Math.max(
      totalItems -
        completedItems,
      0
    );

  const filteredTasks =
    useMemo(() => {
      if (
        taskFilter === "All"
      ) {
        return myTasks;
      }

      return myTasks.filter(
        (task) =>
          task.category ===
          taskFilter
      );
    }, [
      myTasks,
      taskFilter
    ]);

  const nextTask =
    myTasks.find(
      (task) =>
        !myCompletions[
          task.id
        ]
    );

  const nextHabit =
    myHabits.find(
      (habit) =>
        !habit.completions?.[
          dateStr
        ]
    );

  const nextMove =
    nextTask
      ? {
          type: "task",
          title: nextTask.title,
          meta: nextTask.category
        }
      : nextHabit
        ? {
            type: "habit",
            title: nextHabit.name,
            meta: "Habit"
          }
        : null;

  const openRequestsForMe =
    supportRequests.filter(
      (request) =>
        request.uid !==
          user.uid &&
        request.status ===
          "open"
    );

  const allCaughtUp =
    totalItems > 0 &&
    completedItems ===
      totalItems;

  const weekDays = useMemo(
    () => getLastSevenDays(),
    []
  );

  /* =======================================================
     SCROLL
  ======================================================= */

  function scrollToSection(id) {
    document
      .getElementById(id)
      ?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
  }

  /* =======================================================
     TASK HANDLERS
  ======================================================= */

  async function handleAddTask(
    event
  ) {
    event?.preventDefault();

    const title =
      newTask.trim();

    if (
      !title ||
      addingTask
    ) {
      return;
    }

    setAddingTask(true);
    setTaskError("");

    try {
      await addTask(
        spaceId,
        user.uid,
        {
          title,
          category,
          visibility:
            "shared"
        }
      );

      setNewTask("");
    } catch (error) {
      console.error(error);

      setTaskError(
        error?.message ||
          "Could not add this task."
      );
    } finally {
      setAddingTask(false);
    }
  }

  function startEditingTask(
    task
  ) {
    setEditingTaskId(
      task.id
    );

    setEditingTitle(
      task.title
    );

    setTaskError("");
  }

  function cancelEditingTask() {
    setEditingTaskId(null);
    setEditingTitle("");
  }

  async function handleRenameTask(
    taskId
  ) {
    const title =
      editingTitle.trim();

    if (!title) return;

    setBusyTaskId(taskId);
    setTaskError("");

    try {
      await renameTask(
        spaceId,
        taskId,
        title
      );

      cancelEditingTask();
    } catch (error) {
      console.error(error);

      setTaskError(
        error?.message ||
          "Could not rename this task."
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDeleteTask(
    task
  ) {
    const shouldDelete =
      window.confirm(
        `Delete "${task.title}"?`
      );

    if (!shouldDelete) {
      return;
    }

    setBusyTaskId(task.id);
    setTaskError("");

    try {
      await deleteTask(
        spaceId,
        task.id
      );

      if (
        editingTaskId ===
        task.id
      ) {
        cancelEditingTask();
      }
    } catch (error) {
      console.error(error);

      setTaskError(
        error?.message ||
          "Could not delete this task."
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleToggleTask(
    taskId,
    done
  ) {
    setBusyTaskId(taskId);
    setTaskError("");

    try {
      await setTaskCompletion(
        spaceId,
        dateStr,
        user.uid,
        taskId,
        !done
      );
    } catch (error) {
      console.error(error);

      setTaskError(
        error?.message ||
          "Could not update this task."
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  /* =======================================================
     HABIT HANDLERS
  ======================================================= */

  async function handleAddHabit(
    event
  ) {
    event?.preventDefault();

    const name =
      habitName.trim();

    if (
      !name ||
      addingHabit
    ) {
      return;
    }

    setAddingHabit(true);
    setHabitError("");

    try {
      await addHabit(
        spaceId,
        user.uid,
        {
          name,
          icon:
            habitIcon.trim() ||
            "💧"
        }
      );

      setHabitName("");
      setHabitIcon("💧");
      setHabitOpen(false);
    } catch (error) {
      console.error(error);

      setHabitError(
        error?.message ||
          "Could not add this habit."
      );
    } finally {
      setAddingHabit(false);
    }
  }

  async function handleDeleteHabit(
    habit
  ) {
    const shouldDelete =
      window.confirm(
        `Delete "${habit.name}"?`
      );

    if (!shouldDelete) {
      return;
    }

    setHabitBusyId(
      habit.id
    );

    setHabitError("");

    try {
      await deleteHabit(
        spaceId,
        habit.id
      );
    } catch (error) {
      console.error(error);

      setHabitError(
        error?.message ||
          "Could not delete this habit."
      );
    } finally {
      setHabitBusyId(null);
    }
  }

  async function handleToggleHabit(
    habit
  ) {
    const nextDone =
      !habit.completions?.[
        dateStr
      ];

    setHabitBusyId(
      habit.id
    );

    setHabitError("");

    try {
      const nextCompletions = {
        ...(habit.completions ||
          {}),
        [dateStr]:
          nextDone
      };

      if (!nextDone) {
        delete nextCompletions[
          dateStr
        ];
      }

      const bestStreak =
        Math.max(
          habit.bestStreak ||
            0,
          calculateStreak(
            nextCompletions
          )
        );

      await setHabitCompletion(
        spaceId,
        habit.id,
        dateStr,
        nextDone,
        bestStreak
      );
    } catch (error) {
      console.error(error);

      setHabitError(
        error?.message ||
          "Could not update this habit."
      );
    } finally {
      setHabitBusyId(null);
    }
  }

  /* =======================================================
     MOOD
  ======================================================= */

  async function handleMoodChange(
    mood
  ) {
    try {
      await Promise.all([
        savePrivateMood(
          user.uid,
          dateStr,
          {
            mood
          }
        ),

        setSharedMoodStatus(
          spaceId,
          dateStr,
          user.uid,
          myName,
          {
            mood
          }
        )
      ]);

      setMyMood(mood);
    } catch (error) {
      console.error(error);
    }
  }

  /* =======================================================
     SUPPORT
  ======================================================= */

  async function handleSendSupport(
    event
  ) {
    event?.preventDefault();

    if (
      !feeling ||
      !need ||
      supportBusy
    ) {
      return;
    }

    setSupportBusy(true);

    try {
      await sendSupportRequest(
        spaceId,
        user.uid,
        myName,
        {
          feeling,
          need
        }
      );

      setFeeling("");
      setNeed("");
      setImHereOpen(false);
    } catch (error) {
      console.error(error);
    } finally {
      setSupportBusy(false);
    }
  }

  /* =======================================================
     VOICE — MIME TYPE
  ======================================================= */

  function getSupportedAudioMimeType() {
    if (
      typeof MediaRecorder ===
      "undefined"
    ) {
      return "";
    }

    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus"
    ];

    return (
      candidates.find((type) =>
        MediaRecorder.isTypeSupported(
          type
        )
      ) || ""
    );
  }

  /* =======================================================
     VOICE — START RECORDING
  ======================================================= */

  async function startVoiceRecording() {
    if (
      isRecording ||
      voiceUploading
    ) {
      return;
    }

    setVoiceError("");

    if (
      !navigator.mediaDevices?.getUserMedia
    ) {
      setVoiceError(
        "Your browser does not support microphone recording."
      );

      return;
    }

    if (
      typeof MediaRecorder ===
      "undefined"
    ) {
      setVoiceError(
        "Voice recording is not supported in this browser."
      );

      return;
    }

    try {
      const stream =
        await navigator.mediaDevices.getUserMedia(
          {
            audio: true
          }
        );

      const mimeType =
        getSupportedAudioMimeType();

      const recorder =
        mimeType
          ? new MediaRecorder(
              stream,
              {
                mimeType
              }
            )
          : new MediaRecorder(
              stream
            );

      recordingChunksRef.current =
        [];

      mediaStreamRef.current =
        stream;

      mediaRecorderRef.current =
        recorder;

      recordingStartedAtRef.current =
        Date.now();

      setRecordingSeconds(0);

      if (previewUrl) {
        URL.revokeObjectURL(
          previewUrl
        );
      }

      setPreviewUrl("");
      setRecordedBlob(null);

      recorder.ondataavailable = (
        event
      ) => {
        if (
          event.data &&
          event.data.size > 0
        ) {
          recordingChunksRef.current.push(
            event.data
          );
        }
      };

      recorder.onerror = () => {
        setVoiceError(
          "Something went wrong while recording."
        );

        stopVoiceTracks();
        setIsRecording(false);
      };

      recorder.onstop = () => {
        const finalMimeType =
          recorder.mimeType ||
          mimeType ||
          "audio/webm";

        const blob =
          new Blob(
            recordingChunksRef.current,
            {
              type: finalMimeType
            }
          );

        if (!blob.size) {
          setVoiceError(
            "No audio was recorded. Please try again."
          );

          stopVoiceTracks();

          return;
        }

        const url =
          URL.createObjectURL(
            blob
          );

        setRecordedBlob(blob);
        setPreviewUrl(url);

        stopVoiceTracks();
      };

      recorder.start();

      setIsRecording(true);
    } catch (error) {
      console.error(error);

      if (
        error?.name ===
        "NotAllowedError"
      ) {
        setVoiceError(
          "Microphone permission was denied. Please allow microphone access and try again."
        );
      } else if (
        error?.name ===
        "NotFoundError"
      ) {
        setVoiceError(
          "No microphone was found on this device."
        );
      } else {
        setVoiceError(
          error?.message ||
            "Could not start recording."
        );
      }

      stopVoiceTracks();
    }
  }

  /* =======================================================
     VOICE — STOP RECORDING
  ======================================================= */

  function stopVoiceRecording() {
    const recorder =
      mediaRecorderRef.current;

    if (
      !recorder ||
      recorder.state ===
        "inactive"
    ) {
      setIsRecording(false);
      return;
    }

    try {
      recorder.stop();
    } catch (error) {
      console.error(error);

      setIsRecording(false);
      stopVoiceTracks();
    }

    setIsRecording(false);

    clearInterval(
      recordingTimerRef.current
    );
  }

  /* =======================================================
     VOICE — STOP TRACKS
  ======================================================= */

  function stopVoiceTracks() {
    mediaStreamRef.current
      ?.getTracks()
      .forEach((track) =>
        track.stop()
      );

    mediaStreamRef.current =
      null;
  }

  /* =======================================================
     VOICE — CANCEL PREVIEW
  ======================================================= */

  function discardVoiceRecording() {
    if (previewUrl) {
      URL.revokeObjectURL(
        previewUrl
      );
    }

    setPreviewUrl("");
    setRecordedBlob(null);
    setRecordingSeconds(0);
    setSelectedVoicePrompt(
      null
    );
    setVoiceError("");

    if (
      previewAudioRef.current
    ) {
      previewAudioRef.current.pause();
      previewAudioRef.current =
        null;
    }
  }

  /* =======================================================
     VOICE — SEND
  ======================================================= */

  async function sendRecordedVoice() {
    if (
      !recordedBlob ||
      voiceUploading
    ) {
      return;
    }

    setVoiceUploading(true);
    setVoiceError("");

    try {
      const extension =
        recordedBlob.type.includes(
          "mp4"
        )
          ? "m4a"
          : "webm";

      const file =
        new File(
          [recordedBlob],
          `voice-note-${Date.now()}.${extension}`,
          {
            type:
              recordedBlob.type ||
              "audio/webm"
          }
        );

      await addVoiceNote(
        spaceId,
        user.uid,
        myName,
        {
          file,
          duration:
            recordingSeconds
        }
      );

      discardVoiceRecording();
    } catch (error) {
      console.error(error);

      setVoiceError(
        error?.message ||
          "Could not send your voice note. Please try again."
      );
    } finally {
      setVoiceUploading(false);
    }
  }

  /* =======================================================
     VOICE — PLAY / PAUSE
  ======================================================= */

  function toggleVoicePlayback(
    note
  ) {
    const audio =
      audioRefs.current[
        note.id
      ];

    if (!audio) {
      return;
    }

    if (
      playingNoteId === note.id
    ) {
      audio.pause();
      setPlayingNoteId(null);
      return;
    }

    Object.entries(
      audioRefs.current
    ).forEach(
      ([id, element]) => {
        if (
          id !== note.id &&
          element
        ) {
          element.pause();
          element.currentTime = 0;
        }
      }
    );

    audio
      .play()
      .then(() => {
        setPlayingNoteId(
          note.id
        );
      })
      .catch((error) => {
        console.error(error);
        setVoiceError(
          "Could not play this voice note."
        );
      });
  }

  function handleVoiceTimeUpdate(
    noteId,
    event
  ) {
    const audio =
      event.currentTarget;

    const duration =
      Number.isFinite(
        audio.duration
      )
        ? audio.duration
        : 0;

    setVoiceProgress(
      (current) => ({
        ...current,
        [noteId]:
          duration > 0
            ? (audio.currentTime /
                duration) *
              100
            : 0
      })
    );

    if (
      duration > 0
    ) {
      setVoiceDurations(
        (current) => ({
          ...current,
          [noteId]:
            duration
        })
      );
    }
  }

  function handleVoiceEnded(
    noteId
  ) {
    setPlayingNoteId(
      null
    );

    setVoiceProgress(
      (current) => ({
        ...current,
        [noteId]: 0
      })
    );

    const audio =
      audioRefs.current[
        noteId
      ];

    if (audio) {
      audio.currentTime = 0;
    }
  }

  /* =======================================================
     VOICE — DELETE
  ======================================================= */

  async function handleDeleteVoiceNote(
    note
  ) {
    if (
      note.authorUid !==
      user.uid
    ) {
      return;
    }

    const shouldDelete =
      window.confirm(
        "Delete this voice note?"
      );

    if (!shouldDelete) {
      return;
    }

    try {
      const audio =
        audioRefs.current[
          note.id
        ];

      if (audio) {
        audio.pause();
      }

      await deleteNote(
        spaceId,
        note.id
      );

      if (
        playingNoteId ===
        note.id
      ) {
        setPlayingNoteId(
          null
        );
      }
    } catch (error) {
      console.error(error);

      setVoiceError(
        error?.message ||
          "Could not delete this voice note."
      );
    }
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <main className="today-page">
      <div className="today-background">
        <span className="today-orb today-orb-one" />
        <span className="today-orb today-orb-two" />
        <span className="today-grid" />
      </div>

      <div className="today-shell">
        {/* =================================================
            HERO / COMMAND CENTER
        ================================================= */}

        <section className="today-hero">
          <div className="today-hero-copy">
            <div className="today-eyebrow">
              <span className="today-eyebrow-dot" />
              Your space · Today
            </div>

            <p className="today-greeting">
              {getGreeting()}, {myName}.
            </p>

            <h1>
              Make today feel a little more{" "}
              <em>intentional.</em>
            </h1>

            <p className="today-hero-description">
              A quiet place to keep track of what
              matters, look after yourself, and stay
              connected.
            </p>

            <div className="today-date-line">
              <span>
                {formatDate()}
              </span>

              <span className="today-date-separator">
                •
              </span>

              <span>
                {remainingItems ===
                  0 &&
                totalItems > 0
                  ? "Everything is done"
                  : `${remainingItems} thing${
                      remainingItems ===
                      1
                        ? ""
                        : "s"
                    } left`}
              </span>
            </div>

            <div className="today-hero-actions">
              <button
                type="button"
                className="today-primary-button"
                onClick={() =>
                  scrollToSection(
                    "today-tasks-section"
                  )
                }
              >
                <span>
                  Open today
                </span>

                <span>
                  ↗
                </span>
              </button>

              <button
                type="button"
                className="today-ghost-button"
                onClick={() =>
                  scrollToSection(
                    "today-habits-section"
                  )
                }
              >
                Habits
              </button>
            </div>
          </div>

          <div className="today-progress-panel">
            <div className="today-progress-ring">
              <svg viewBox="0 0 120 120">
                <circle
                  className="today-progress-track"
                  cx="60"
                  cy="60"
                  r="52"
                />

                <circle
                  className="today-progress-value"
                  cx="60"
                  cy="60"
                  r="52"
                  style={{
                    strokeDasharray:
                      2 *
                      Math.PI *
                      52,

                    strokeDashoffset:
                      2 *
                      Math.PI *
                      52 *
                      (1 -
                        overallPercent /
                          100)
                  }}
                />
              </svg>

              <div className="today-progress-center">
                <strong>
                  {overallPercent}%
                </strong>

                <span>
                  complete
                </span>
              </div>
            </div>

            <div className="today-progress-meta">
              <span>
                Daily progress
              </span>

              <strong>
                {completedItems} /{" "}
                {totalItems || 0}
              </strong>
            </div>
          </div>
        </section>

        {/* =================================================
            SNAPSHOT
        ================================================= */}

        <section className="today-snapshot">
          <div className="today-stat-card">
            <span className="today-stat-number">
              {completedTasks}
            </span>

            <span className="today-stat-label">
              Tasks done
            </span>

            <div className="today-stat-line">
              <span
                style={{
                  width: `${taskPercent}%`
                }}
              />
            </div>
          </div>

          <div className="today-stat-card">
            <span className="today-stat-number">
              {completedHabits}
            </span>

            <span className="today-stat-label">
              Habits done
            </span>

            <div className="today-stat-line">
              <span
                style={{
                  width: `${habitPercent}%`
                }}
              />
            </div>
          </div>

          <div className="today-stat-card">
            <span className="today-stat-number">
              {openRequestsForMe.length}
            </span>

            <span className="today-stat-label">
              Need your attention
            </span>

            <div className="today-stat-dot">
              {openRequestsForMe.length >
              0
                ? "Open"
                : "Clear"}
            </div>
          </div>

          <div className="today-stat-card today-stat-card-accent">
            <span className="today-stat-number">
              {myHabits.reduce(
                (
                  max,
                  habit
                ) =>
                  Math.max(
                    max,
                    habit.bestStreak ||
                      0,
                    calculateStreak(
                      habit.completions ||
                        {}
                    )
                  ),
                0
              )}
            </span>

            <span className="today-stat-label">
              Best streak
            </span>

            <div className="today-stat-dot">
              days
            </div>
          </div>
        </section>

        {/* =================================================
            NEXT MOVE
        ================================================= */}

        {nextMove && (
          <motion.section
            className="today-next-move"
            initial={{
              opacity: 0,
              y: 10
            }}
            animate={{
              opacity: 1,
              y: 0
            }}
          >
            <div className="today-next-icon">
              {nextMove.type ===
              "task"
                ? "→"
                : "✦"}
            </div>

            <div className="today-next-copy">
              <span>
                Your next move
              </span>

              <strong>
                {nextMove.title}
              </strong>
            </div>

            <span className="today-next-category">
              {nextMove.meta}
            </span>
          </motion.section>
        )}

        {allCaughtUp && (
          <motion.section
            className="today-all-done"
            initial={{
              opacity: 0,
              scale: 0.98
            }}
            animate={{
              opacity: 1,
              scale: 1
            }}
          >
            <span className="today-all-done-mark">
              ✓
            </span>

            <div>
              <strong>
                You’re all caught up.
              </strong>

              <span>
                Everything you planned for
                today is done.
              </span>
            </div>
          </motion.section>
        )}

        {/* =================================================
            SUPPORT ALERT
        ================================================= */}

        <AnimatePresence>
          {openRequestsForMe.length >
            0 && (
            <motion.section
              className="today-support-alert"
              initial={{
                opacity: 0,
                y: -8
              }}
              animate={{
                opacity: 1,
                y: 0
              }}
              exit={{
                opacity: 0,
                y: -8
              }}
            >
              <div className="today-support-alert-icon">
                ♥
              </div>

              <div className="today-support-alert-copy">
                <span>
                  Someone needs a little care
                </span>

                <strong>
                  {openRequestsForMe[0]
                    .name ||
                    partnerName}{" "}
                  sent you a support request.
                </strong>
              </div>

              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById(
                      "today-support-responder"
                    )
                    ?.scrollIntoView({
                      behavior:
                        "smooth"
                    })
                }
              >
                Check in
              </button>
            </motion.section>
          )}
        </AnimatePresence>

        {/* =================================================
            MOOD + CONNECTION
        ================================================= */}

        <section className="today-top-grid">
          <GlassCard
            accent="samiha"
            className="today-section-card today-mood-card"
          >
            <div className="today-section-heading">
              <div>
                <span className="today-section-kicker">
                  Mood check
                </span>

                <h2>
                  How are you feeling?
                </h2>
              </div>

              {myMood && (
                <span className="today-current-mood">
                  {myMood}
                </span>
              )}
            </div>

            <div className="today-mood-grid">
              {MOODS.map(
                (mood) => (
                  <button
                    type="button"
                    key={
                      mood.emoji
                    }
                    className={`today-mood-button ${
                      myMood ===
                      mood.emoji
                        ? "is-selected"
                        : ""
                    }`}
                    aria-pressed={
                      myMood ===
                      mood.emoji
                    }
                    onClick={() =>
                      handleMoodChange(
                        mood.emoji
                      )
                    }
                  >
                    <span>
                      {mood.emoji}
                    </span>

                    <small>
                      {mood.label}
                    </small>
                  </button>
                )
              )}
            </div>
          </GlassCard>

          <GlassCard
            accent="him"
            className="today-section-card today-imhere-card"
          >
            <div className="today-section-heading">
              <div>
                <span className="today-section-kicker">
                  Connection
                </span>

                <h2>
                  Need something?
                </h2>
              </div>

              <span className="today-mini-symbol">
                +
              </span>
            </div>

            <p>
              Tell your person what you need
              today. No guessing required.
            </p>

            <button
              type="button"
              className="today-care-button"
              onClick={() =>
                setImHereOpen(true)
              }
            >
              <span>
                I’m here
              </span>

              <span>
                →
              </span>
            </button>
          </GlassCard>
        </section>

        {/* =================================================
            LITTLE VOICE CORNER
        ================================================= */}

        <VoiceCorner
          voiceNotes={voiceNotes}
          myName={myName}
          partnerName={partnerName}
          user={user}
          selectedVoicePrompt={
            selectedVoicePrompt
          }
          setSelectedVoicePrompt={
            setSelectedVoicePrompt
          }
          isRecording={isRecording}
          recordingSeconds={
            recordingSeconds
          }
          startVoiceRecording={
            startVoiceRecording
          }
          stopVoiceRecording={
            stopVoiceRecording
          }
          recordedBlob={
            recordedBlob
          }
          previewUrl={
            previewUrl
          }
          discardVoiceRecording={
            discardVoiceRecording
          }
          sendRecordedVoice={
            sendRecordedVoice
          }
          voiceUploading={
            voiceUploading
          }
          voiceError={
            voiceError
          }
          setVoiceError={
            setVoiceError
          }
          previewAudioRef={
            previewAudioRef
          }
          audioRefs={
            audioRefs
          }
          playingNoteId={
            playingNoteId
          }
          toggleVoicePlayback={
            toggleVoicePlayback
          }
          handleVoiceTimeUpdate={
            handleVoiceTimeUpdate
          }
          handleVoiceEnded={
            handleVoiceEnded
          }
          voiceProgress={
            voiceProgress
          }
          voiceDurations={
            voiceDurations
          }
          handleDeleteVoiceNote={
            handleDeleteVoiceNote
          }
        />

        {/* =================================================
            HABITS
        ================================================= */}

        <section
          id="today-habits-section"
          className="today-main-section"
        >
          <GlassCard
            accent="gold"
            className="today-section-card today-habits-card"
          >
            <div className="today-main-heading">
              <div>
                <span className="today-section-kicker">
                  Your rhythm
                </span>

                <h2>
                  Daily habits
                </h2>

                <p>
                  Small things that make the
                  day feel better.
                </p>
              </div>

              <div className="today-heading-actions">
                <div className="today-heading-progress">
                  <strong>
                    {habitPercent}%
                  </strong>

                  <span>
                    today
                  </span>
                </div>

                <button
                  type="button"
                  className="today-outline-button"
                  onClick={() => {
                    setHabitError(
                      ""
                    );

                    setHabitOpen(
                      true
                    );
                  }}
                >
                  + Add habit
                </button>
              </div>
            </div>

            {habitError && (
              <div className="today-error">
                {habitError}
              </div>
            )}

            {myHabits.length ===
            0 ? (
              <div className="today-empty-state">
                <div className="today-empty-icon">
                  ✦
                </div>

                <div>
                  <strong>
                    Build your first
                    little routine.
                  </strong>

                  <p>
                    Add something simple
                    you want to keep
                    showing up for.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setHabitOpen(
                      true
                    )
                  }
                >
                  Create habit
                </button>
              </div>
            ) : (
              <div className="today-habits-list">
                {myHabits.map(
                  (habit) => {
                    const completed =
                      !!habit
                        .completions?.[
                        dateStr
                      ];

                    const streak =
                      calculateStreak(
                        habit.completions ||
                          {}
                      );

                    return (
                      <motion.div
                        key={
                          habit.id
                        }
                        className={`today-habit-row ${
                          completed
                            ? "is-complete"
                            : ""
                        }`}
                        layout
                      >
                        <button
                          type="button"
                          className="today-habit-check"
                          onClick={() =>
                            handleToggleHabit(
                              habit
                            )
                          }
                          disabled={
                            habitBusyId ===
                            habit.id
                          }
                          aria-label={`Mark ${
                            habit.name
                          } ${
                            completed
                              ? "incomplete"
                              : "complete"
                          }`}
                        >
                          <span>
                            {completed
                              ? "✓"
                              : ""}
                          </span>
                        </button>

                        <div className="today-habit-icon">
                          {habit.icon ||
                            "✦"}
                        </div>

                        <div className="today-habit-copy">
                          <strong>
                            {
                              habit.name
                            }
                          </strong>

                          <div className="today-week-dots">
                            {weekDays.map(
                              (
                                dayItem
                              ) => (
                                <span
                                  key={
                                    dayItem.key
                                  }
                                  className={`today-week-dot ${
                                    habit
                                      .completions?.[
                                      dayItem
                                        .key
                                    ]
                                      ? "is-done"
                                      : ""
                                  } ${
                                    dayItem.key ===
                                    dateStr
                                      ? "is-today"
                                      : ""
                                  }`}
                                  title={
                                    dayItem.key
                                  }
                                >
                                  {
                                    dayItem.short
                                  }
                                </span>
                              )
                            )}
                          </div>
                        </div>

                        <div className="today-habit-streak">
                          <strong>
                            {streak}
                          </strong>

                          <span>
                            day streak
                          </span>
                        </div>

                        <button
                          type="button"
                          className="today-delete-icon"
                          onClick={() =>
                            handleDeleteHabit(
                              habit
                            )
                          }
                          disabled={
                            habitBusyId ===
                            habit.id
                          }
                          aria-label={`Delete ${
                            habit.name
                          }`}
                        >
                          ×
                        </button>
                      </motion.div>
                    );
                  }
                )}
              </div>
            )}
          </GlassCard>
        </section>

        {/* =================================================
            TASKS
        ================================================= */}

        <section
          id="today-tasks-section"
          className="today-main-section"
        >
          <GlassCard
            accent="samiha"
            className="today-section-card today-tasks-card"
          >
            <div className="today-main-heading">
              <div>
                <span className="today-section-kicker">
                  The day ahead
                </span>

                <h2>
                  Today’s tasks
                </h2>

                <p>
                  Keep the important things
                  visible.
                </p>
              </div>

              <div className="today-heading-progress">
                <strong>
                  {taskPercent}%
                </strong>

                <span>
                  {completedTasks}/
                  {myTasks.length ||
                    0}
                </span>
              </div>
            </div>

            <form
              className="today-add-task"
              onSubmit={
                handleAddTask
              }
            >
              <input
                value={newTask}
                onChange={(
                  event
                ) =>
                  setNewTask(
                    event.target
                      .value
                  )
                }
                placeholder="What needs your attention today?"
                maxLength={180}
              />

              <select
                value={category}
                onChange={(
                  event
                ) =>
                  setCategory(
                    event.target
                      .value
                  )
                }
              >
                {CATEGORIES.map(
                  (item) => (
                    <option
                      key={item}
                      value={
                        item
                      }
                    >
                      {item}
                    </option>
                  )
                )}
              </select>

              <button
                type="submit"
                disabled={
                  addingTask ||
                  !newTask.trim()
                }
              >
                {addingTask
                  ? "Adding..."
                  : "Add task"}
              </button>
            </form>

            {taskError && (
              <div className="today-error">
                {taskError}
              </div>
            )}

            <div className="today-task-toolbar">
              <div className="today-filter-scroll">
                {[
                  "All",
                  ...CATEGORIES
                ].map(
                  (filter) => (
                    <button
                      type="button"
                      key={
                        filter
                      }
                      className={
                        taskFilter ===
                        filter
                          ? "is-active"
                          : ""
                      }
                      onClick={() =>
                        setTaskFilter(
                          filter
                        )
                      }
                    >
                      {filter}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredTasks.length ===
            0 ? (
              <div className="today-empty-state today-empty-task">
                <div className="today-empty-icon">
                  +
                </div>

                <div>
                  <strong>
                    {taskFilter ===
                    "All"
                      ? "Nothing on the list yet."
                      : `No ${taskFilter.toLowerCase()} tasks.`}
                  </strong>

                  <p>
                    Add something small
                    and make it
                    concrete.
                  </p>
                </div>
              </div>
            ) : (
              <div className="today-task-list">
                <AnimatePresence
                  initial={false}
                >
                  {filteredTasks.map(
                    (task) => {
                      const done =
                        !!myCompletions[
                          task.id
                        ];

                      const busy =
                        busyTaskId ===
                        task.id;

                      const editing =
                        editingTaskId ===
                        task.id;

                      return (
                        <motion.div
                          key={
                            task.id
                          }
                          className={`today-task-row ${
                            done
                              ? "is-complete"
                              : ""
                          } ${
                            editing
                              ? "is-editing"
                              : ""
                          }`}
                          layout
                          initial={{
                            opacity: 0,
                            y: 8
                          }}
                          animate={{
                            opacity: 1,
                            y: 0
                          }}
                          exit={{
                            opacity: 0,
                            height: 0
                          }}
                        >
                          <button
                            type="button"
                            className="today-task-check"
                            onClick={() =>
                              handleToggleTask(
                                task.id,
                                done
                              )
                            }
                            disabled={
                              busy ||
                              (!!editingTaskId &&
                                !editing)
                            }
                            aria-label={`Mark ${
                              task.title
                            } ${
                              done
                                ? "incomplete"
                                : "complete"
                            }`}
                          >
                            <span>
                              {done
                                ? "✓"
                                : ""}
                            </span>
                          </button>

                          {editing ? (
                            <div className="today-task-edit">
                              <input
                                value={
                                  editingTitle
                                }
                                onChange={(
                                  event
                                ) =>
                                  setEditingTitle(
                                    event
                                      .target
                                      .value
                                  )
                                }
                                autoFocus
                                maxLength={
                                  180
                                }
                                onKeyDown={(
                                  event
                                ) => {
                                  if (
                                    event.key ===
                                    "Enter"
                                  ) {
                                    handleRenameTask(
                                      task.id
                                    );
                                  }

                                  if (
                                    event.key ===
                                    "Escape"
                                  ) {
                                    cancelEditingTask();
                                  }
                                }}
                              />

                              <div className="today-edit-actions">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRenameTask(
                                      task.id
                                    )
                                  }
                                  disabled={
                                    busy ||
                                    !editingTitle.trim()
                                  }
                                >
                                  Save
                                </button>

                                <button
                                  type="button"
                                  onClick={
                                    cancelEditingTask
                                  }
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="today-task-copy">
                                <strong>
                                  {
                                    task.title
                                  }
                                </strong>

                                <span>
                                  {task.category ||
                                    "Personal"}
                                </span>
                              </div>

                              <div className="today-task-actions">
                                <button
                                  type="button"
                                  onClick={() =>
                                    startEditingTask(
                                      task
                                    )
                                  }
                                  disabled={
                                    busy ||
                                    !!editingTaskId
                                  }
                                  aria-label={`Edit ${
                                    task.title
                                  }`}
                                >
                                  Edit
                                </button>

                                <button
                                  type="button"
                                  className="is-danger"
                                  onClick={() =>
                                    handleDeleteTask(
                                      task
                                    )
                                  }
                                  disabled={
                                    busy ||
                                    !!editingTaskId
                                  }
                                  aria-label={`Delete ${
                                    task.title
                                  }`}
                                >
                                  Delete
                                </button>
                              </div>
                            </>
                          )}
                        </motion.div>
                      );
                    }
                  )}
                </AnimatePresence>
              </div>
            )}
          </GlassCard>
        </section>

        {/* =================================================
            SUPPORT RESPONDER
        ================================================= */}

        <SupportResponder
          requests={
            openRequestsForMe
          }
          spaceId={spaceId}
        />

        {/* =================================================
            HABIT MODAL
        ================================================= */}

        <AnimatePresence>
          {habitOpen && (
            <motion.div
              className="today-modal-backdrop"
              initial={{
                opacity: 0
              }}
              animate={{
                opacity: 1
              }}
              exit={{
                opacity: 0
              }}
              onMouseDown={() =>
                setHabitOpen(
                  false
                )
              }
            >
              <motion.div
                className="today-modal"
                initial={{
                  opacity: 0,
                  y: 20,
                  scale: 0.98
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1
                }}
                exit={{
                  opacity: 0,
                  y: 20,
                  scale: 0.98
                }}
                onMouseDown={(
                  event
                ) =>
                  event.stopPropagation()
                }
              >
                <div className="today-modal-top">
                  <div>
                    <span className="today-section-kicker">
                      New rhythm
                    </span>

                    <h3>
                      Add a daily habit
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setHabitOpen(
                        false
                      )
                    }
                    className="today-modal-close"
                  >
                    ×
                  </button>
                </div>

                <form
                  onSubmit={
                    handleAddHabit
                  }
                >
                  <label>
                    Habit name

                    <input
                      value={
                        habitName
                      }
                      onChange={(
                        event
                      ) =>
                        setHabitName(
                          event.target
                            .value
                        )
                      }
                      placeholder="e.g. Drink enough water"
                      autoFocus
                      maxLength={100}
                    />
                  </label>

                  <label>
                    Choose an icon

                    <div className="today-icon-picker">
                      {HABIT_ICONS.map(
                        (
                          icon
                        ) => (
                          <button
                            type="button"
                            key={
                              icon
                            }
                            className={
                              habitIcon ===
                              icon
                                ? "is-selected"
                                : ""
                            }
                            onClick={() =>
                              setHabitIcon(
                                icon
                              )
                            }
                          >
                            {
                              icon
                            }
                          </button>
                        )
                      )}
                    </div>
                  </label>

                  {habitError && (
                    <div className="today-error">
                      {
                        habitError
                      }
                    </div>
                  )}

                  <button
                    type="submit"
                    className="today-modal-submit"
                    disabled={
                      addingHabit ||
                      !habitName.trim()
                    }
                  >
                    {addingHabit
                      ? "Creating..."
                      : "Create habit"}
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* =================================================
            I'M HERE MODAL
        ================================================= */}

        <AnimatePresence>
          {imHereOpen && (
            <motion.div
              className="today-modal-backdrop"
              initial={{
                opacity: 0
              }}
              animate={{
                opacity: 1
              }}
              exit={{
                opacity: 0
              }}
              onMouseDown={() =>
                setImHereOpen(
                  false
                )
              }
            >
              <motion.div
                className="today-modal today-support-modal"
                initial={{
                  opacity: 0,
                  y: 20,
                  scale: 0.98
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1
                }}
                exit={{
                  opacity: 0,
                  y: 20,
                  scale: 0.98
                }}
                onMouseDown={(
                  event
                ) =>
                  event.stopPropagation()
                }
              >
                <div className="today-modal-top">
                  <div>
                    <span className="today-section-kicker">
                      Connection
                    </span>

                    <h3>
                      Tell them what you need.
                    </h3>

                    <p>
                      It is okay to ask
                      for support clearly.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setImHereOpen(
                        false
                      )
                    }
                    className="today-modal-close"
                  >
                    ×
                  </button>
                </div>

                <form
                  onSubmit={
                    handleSendSupport
                  }
                >
                  <label>
                    How are you feeling?

                    <select
                      value={
                        feeling
                      }
                      onChange={(
                        event
                      ) =>
                        setFeeling(
                          event.target
                            .value
                        )
                      }
                    >
                      <option value="">
                        Select a feeling
                      </option>

                      {FEELINGS.map(
                        (
                          item
                        ) => (
                          <option
                            key={
                              item
                            }
                            value={
                              item
                            }
                          >
                            {
                              item
                            }
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <label>
                    What would help?

                    <select
                      value={
                        need
                      }
                      onChange={(
                        event
                      ) =>
                        setNeed(
                          event.target
                            .value
                        )
                      }
                    >
                      <option value="">
                        Select what you need
                      </option>

                      {NEEDS.map(
                        (
                          item
                        ) => (
                          <option
                            key={
                              item
                            }
                            value={
                              item
                            }
                          >
                            {
                              item
                            }
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <button
                    type="submit"
                    className="today-modal-submit"
                    disabled={
                      supportBusy ||
                      !feeling ||
                      !need
                    }
                  >
                    {supportBusy
                      ? "Sending..."
                      : "Let them know"}
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}

/* ============================================================
   VOICE CORNER
============================================================ */

function VoiceCorner({
  voiceNotes,
  myName,
  partnerName,
  user,

  selectedVoicePrompt,
  setSelectedVoicePrompt,

  isRecording,
  recordingSeconds,

  startVoiceRecording,
  stopVoiceRecording,

  recordedBlob,
  previewUrl,

  discardVoiceRecording,
  sendRecordedVoice,

  voiceUploading,
  voiceError,
  setVoiceError,

  previewAudioRef,

  audioRefs,
  playingNoteId,

  toggleVoicePlayback,
  handleVoiceTimeUpdate,
  handleVoiceEnded,

  voiceProgress,
  voiceDurations,

  handleDeleteVoiceNote
}) {
  return (
    <section
      id="today-voice-corner"
      className="today-main-section today-voice-section"
    >
      <GlassCard
        accent="samiha"
        className="today-section-card today-voice-card"
      >
        <div className="today-voice-header">
          <div>
            <span className="today-section-kicker">
              Little Voice Corner
            </span>

            <h2>
              Say it instead of typing it.
            </h2>

            <p>
              Sometimes a voice says what a
              message can't.
            </p>
          </div>

          <div className="today-voice-header-mark">
            <span>◉</span>
            <small>
              {voiceNotes.length}
            </small>
          </div>
        </div>

        {/* ===============================================
            QUICK PROMPTS
        =============================================== */}

        <div className="today-voice-prompts">
          {VOICE_PROMPTS.map(
            (prompt) => {
              const selected =
                selectedVoicePrompt ===
                prompt.label;

              return (
                <button
                  type="button"
                  key={
                    prompt.label
                  }
                  className={`today-voice-prompt ${
                    selected
                      ? "is-selected"
                      : ""
                  }`}
                  onClick={() => {
                    setSelectedVoicePrompt(
                      selected
                        ? null
                        : prompt.label
                    );

                    setVoiceError(
                      ""
                    );
                  }}
                  disabled={
                    isRecording ||
                    voiceUploading
                  }
                >
                  <span>
                    {prompt.icon}
                  </span>

                  <small>
                    {
                      prompt.label
                    }
                  </small>
                </button>
              );
            }
          )}
        </div>

        {/* ===============================================
            RECORDING / PREVIEW AREA
        =============================================== */}

        {!recordedBlob &&
          !isRecording && (
            <div className="today-voice-recorder">
              <button
                type="button"
                className="today-voice-record-button"
                onClick={
                  startVoiceRecording
                }
                aria-label="Start recording a voice note"
              >
                <span className="today-voice-record-ring">
                  <span className="today-voice-mic">
                    🎙
                  </span>
                </span>
              </button>

              <strong>
                Tap to record
              </strong>

              <span>
                {selectedVoicePrompt
                  ? selectedVoicePrompt
                  : "A thought, a hello, or just your voice."}
              </span>
            </div>
          )}

        {isRecording && (
          <div className="today-voice-recording-panel">
            <div className="today-voice-recording-top">
              <div className="today-voice-live">
                <span className="today-voice-live-dot" />
                Recording
              </div>

              <strong>
                {formatVoiceDuration(
                  recordingSeconds
                )}
              </strong>
            </div>

            <div className="today-voice-wave">
              {Array.from(
                { length: 32 },
                (_, index) => (
                  <span
                    key={index}
                    style={{
                      animationDelay: `${
                        index * 0.035
                      }s`
                    }}
                  />
                )
              )}
            </div>

            <div className="today-voice-recording-caption">
              <span>
                {selectedVoicePrompt ||
                  "Just talk..."}
              </span>

              <small>
                You can stop whenever
                you're ready.
              </small>
            </div>

            <button
              type="button"
              className="today-voice-stop-button"
              onClick={
                stopVoiceRecording
              }
            >
              <span />
              Stop recording
            </button>
          </div>
        )}

        {recordedBlob &&
          previewUrl &&
          !isRecording && (
            <div className="today-voice-preview">
              <div className="today-voice-preview-top">
                <div>
                  <span className="today-section-kicker">
                    Ready to send
                  </span>

                  <strong>
                    Your voice note
                  </strong>
                </div>

                <span className="today-voice-preview-duration">
                  {formatVoiceDuration(
                    recordingSeconds
                  )}
                </span>
              </div>

              <div className="today-voice-preview-player">
                <button
                  type="button"
                  className="today-preview-play-icon"
                  onClick={() => {
                    const audio =
                      previewAudioRef.current;

                    if (!audio) {
                      return;
                    }

                    if (
                      audio.paused
                    ) {
                      audio.play().catch(
                        console.error
                      );
                    } else {
                      audio.pause();
                    }
                  }}
                >
                  ▶
                </button>

                <audio
                  ref={
                    previewAudioRef
                  }
                  src={
                    previewUrl
                  }
                  controls
                  preload="metadata"
                  onError={() =>
                    setVoiceError(
                      "The recording preview could not be loaded."
                    )
                  }
                />
              </div>

              <div className="today-voice-preview-actions">
                <button
                  type="button"
                  className="today-voice-discard"
                  onClick={
                    discardVoiceRecording
                  }
                  disabled={
                    voiceUploading
                  }
                >
                  Redo
                </button>

                <button
                  type="button"
                  className="today-voice-send"
                  onClick={
                    sendRecordedVoice
                  }
                  disabled={
                    voiceUploading
                  }
                >
                  {voiceUploading
                    ? "Sending..."
                    : "Send voice note ↗"}
                </button>
              </div>
            </div>
          )}

        {voiceError && (
          <div className="today-voice-error">
            <span>!</span>

            <p>
              {voiceError}
            </p>

            <button
              type="button"
              onClick={() =>
                setVoiceError("")
              }
              aria-label="Dismiss voice error"
            >
              ×
            </button>
          </div>
        )}

        {/* ===============================================
            RECENT VOICES
        =============================================== */}

        <div className="today-voice-history">
          <div className="today-voice-history-heading">
            <div>
              <span className="today-section-kicker">
                Shared quietly
              </span>

              <h3>
                Recent voices
              </h3>
            </div>

            {voiceNotes.length >
              0 && (
              <span>
                {voiceNotes.length}{" "}
                note
                {voiceNotes.length ===
                1
                  ? ""
                  : "s"}
              </span>
            )}
          </div>

          {voiceNotes.length ===
          0 ? (
            <div className="today-voice-empty">
              <div className="today-voice-empty-symbol">
                ♫
              </div>

              <div>
                <strong>
                  No voice notes yet.
                </strong>

                <p>
                  Leave the first little
                  piece of your day here.
                </p>
              </div>
            </div>
          ) : (
            <div className="today-voice-list">
              {voiceNotes.map(
                (note) => {
                  const mine =
                    note.authorUid ===
                    user.uid;

                  const progress =
                    voiceProgress[
                      note.id
                    ] || 0;

                  const loadedDuration =
                    voiceDurations[
                      note.id
                    ];

                  const displayDuration =
                    loadedDuration ||
                    note.duration ||
                    0;

                  return (
                    <motion.div
                      layout
                      key={
                        note.id
                      }
                      className={`today-voice-item ${
                        mine
                          ? "is-mine"
                          : "is-partner"
                      }`}
                    >
                      <div className="today-voice-avatar">
                        {mine
                          ? getInitials(
                              myName
                            )
                          : getInitials(
                              partnerName
                            )}
                      </div>

                      <div className="today-voice-item-main">
                        <div className="today-voice-item-top">
                          <div>
                            <strong>
                              {mine
                                ? "You"
                                : note.authorName ||
                                  partnerName}
                            </strong>

                            <span>
                              {
                                formatVoiceDate(
                                  note.createdAt
                                )
                              }
                            </span>
                          </div>

                          {mine && (
                            <button
                              type="button"
                              className="today-voice-delete"
                              onClick={() =>
                                handleDeleteVoiceNote(
                                  note
                                )
                              }
                              aria-label="Delete voice note"
                            >
                              ×
                            </button>
                          )}
                        </div>

                        <div className="today-voice-player">
                          <button
                            type="button"
                            className="today-voice-play-button"
                            onClick={() =>
                              toggleVoicePlayback(
                                note
                              )
                            }
                            aria-label={
                              playingNoteId ===
                              note.id
                                ? "Pause voice note"
                                : "Play voice note"
                            }
                          >
                            {playingNoteId ===
                            note.id
                              ? "Ⅱ"
                              : "▶"}
                          </button>

                          <div className="today-voice-track-wrap">
                            <div className="today-voice-track">
                              <span
                                style={{
                                  width: `${progress}%`
                                }}
                              />
                            </div>

                            <div className="today-voice-meta">
                              <span>
                                {formatVoiceDuration(
                                  displayDuration
                                )}
                              </span>

                              <span>
                                {mine
                                  ? "sent by you"
                                  : "from them"}
                              </span>
                            </div>
                          </div>

                          <audio
                            ref={(
                              element
                            ) => {
                              if (
                                element
                              ) {
                                audioRefs.current[
                                  note.id
                                ] =
                                  element;
                              } else {
                                delete audioRefs
                                  .current[
                                  note.id
                                ];
                              }
                            }}
                            src={
                              note.audioUrl
                            }
                            preload="metadata"
                            onLoadedMetadata={(
                              event
                            ) => {
                              const duration =
                                event
                                  .currentTarget
                                  .duration;

                              if (
                                Number.isFinite(
                                  duration
                                )
                              ) {
                                setVoiceDurations(
                                  (
                                    current
                                  ) => ({
                                    ...current,
                                    [note.id]:
                                      duration
                                  })
                                );
                              }
                            }}
                            onTimeUpdate={(
                              event
                            ) =>
                              handleVoiceTimeUpdate(
                                note.id,
                                event
                              )
                            }
                            onPlay={() =>
                              setPlayingNoteId(
                                note.id
                              )
                            }
                            onPause={() => {
                              if (
                                playingNoteId ===
                                note.id
                              ) {
                                setPlayingNoteId(
                                  null
                                );
                              }
                            }}
                            onEnded={() =>
                              handleVoiceEnded(
                                note.id
                              )
                            }
                            onError={() =>
                              setVoiceError(
                                "This voice note could not be played."
                              )
                            }
                          />
                        </div>
                      </div>
                    </motion.div>
                  );
                }
              )}
            </div>
          )}
        </div>
      </GlassCard>
    </section>
  );
}

/* ============================================================
   SUPPORT RESPONDER
============================================================ */

function SupportResponder({
  requests,
  spaceId
}) {
  if (!requests?.length) {
    return null;
  }

  return (
    <section
      id="today-support-responder"
      className="today-main-section"
    >
      <GlassCard
        accent="him"
        className="today-section-card today-responder-card"
      >
        <div className="today-main-heading">
          <div>
            <span className="today-section-kicker">
              Be there
            </span>

            <h2>
              Support requests
            </h2>

            <p>
              Someone trusted you enough
              to tell you what they need.
            </p>
          </div>
        </div>

        <div className="today-support-list">
          {requests.map(
            (request) => (
              <SupportRequestItem
                key={
                  request.id
                }
                request={
                  request
                }
                spaceId={
                  spaceId
                }
              />
            )
          )}
        </div>
      </GlassCard>
    </section>
  );
}

function SupportRequestItem({
  request,
  spaceId
}) {
  const [value, setValue] =
    useState("");

  const [busy, setBusy] =
    useState(false);

  async function handleReply(
    event
  ) {
    event.preventDefault();

    const response =
      value.trim();

    if (
      !response ||
      busy
    ) {
      return;
    }

    setBusy(true);

    try {
      await respondToSupportRequest(
        spaceId,
        request.id,
        response
      );

      setValue("");
    } catch (error) {
      console.error(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="today-support-request">
      <div className="today-support-request-top">
        <div className="today-support-avatar">
          {getInitials(
            request.name ||
              "T"
          )}
        </div>

        <div>
          <strong>
            {request.name ||
              "Your person"}
          </strong>

          <span>
            {request.feeling ||
              "Needs support"}
          </span>
        </div>
      </div>

      <div className="today-support-need">
        <span>
          What would help
        </span>

        <strong>
          {request.need ||
            "A little presence"}
        </strong>
      </div>

      {request.response ? (
        <div className="today-support-response">
          <span>
            You replied
          </span>

          <p>
            “{request.response}”
          </p>
        </div>
      ) : (
        <form
          className="today-support-reply"
          onSubmit={
            handleReply
          }
        >
          <input
            value={value}
            onChange={(
              event
            ) =>
              setValue(
                event.target
                  .value
              )
            }
            placeholder="Write something kind..."
            maxLength={300}
          />

          <button
            type="submit"
            disabled={
              busy ||
              !value.trim()
            }
          >
            {busy
              ? "..."
              : "Reply"}
          </button>
        </form>
      )}
    </div>
  );
}