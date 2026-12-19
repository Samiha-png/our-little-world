import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import GlassCard from "../components/GlassCard";
import {
  listenNotes,
  addVoiceNote,
  deleteNote,
  renameVoiceNote,
} from "../services/data";
import "./Voices.css";

/* ------------------------------------------------------------------ */
/*  Prompts shown above the recorder                                   */
/* ------------------------------------------------------------------ */
const VOICE_PROMPTS = [
  { icon: "💭", label: "Something on my mind" },
  { icon: "🤍", label: "Just wanted to say hi" },
  { icon: "✨", label: "Something good happened" },
  { icon: "🫶", label: "I need some support" },
  { icon: "🌙", label: "Goodnight message" },
  { icon: "🎙️", label: "Just talk" },
];

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
const shuffleArray = (items) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export default function Voices({ ctx }) {
  const { user, space, profile } = ctx;
  const activeSpaceId = space?.id || null;

  /* ----------------------------- state ---------------------------- */
  const [notes, setNotes] = useState([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [savingVoice, setSavingVoice] = useState(false);
  const [selectedPrompt, setSelectedPrompt] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [renamingNoteId, setRenamingNoteId] = useState(null);
  const [playingNoteId, setPlayingNoteId] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [repeatMode, setRepeatMode] = useState("off"); // off | one | all
  const [shuffle, setShuffle] = useState(false);
  const [queueIds, setQueueIds] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);

  /* ----------------------------- refs ----------------------------- */
  const recorderRef = useRef(null);
  const audioFileInputRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingStartedAtRef = useRef(0);
  const audioRefs = useRef({});
  const queueRef = useRef([]);
  const repeatRef = useRef("off");
  const shuffleRef = useRef(false);
  const playingIdRef = useRef(null);

  const myName =
    profile?.displayName || user?.email?.split("@")[0] || "You";

  /* --------------------------- data sync -------------------------- */
  useEffect(() => {
    if (!activeSpaceId) {
      setNotes([]);
      return undefined;
    }

    return listenNotes(activeSpaceId, setNotes, (error) => {
      setVoiceError(
        error?.code === "permission-denied"
          ? "Could not load voice notes due to Firestore permissions. Check your Space membership."
          : error?.message || "Could not load voice notes right now."
      );
    });
  }, [activeSpaceId]);

  const voiceNotes = useMemo(
    () => notes.filter((note) => note.type === "voice" && note.audioUrl),
    [notes]
  );

  useEffect(() => {
    queueRef.current = queueIds;
  }, [queueIds]);
  useEffect(() => {
    repeatRef.current = repeatMode;
  }, [repeatMode]);
  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);
  useEffect(() => {
    playingIdRef.current = playingNoteId;
  }, [playingNoteId]);

  /* --------------------------- cleanup ---------------------------- */
  useEffect(
    () => () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      streamRef.current?.getTracks?.().forEach((track) => track.stop());
      Object.values(audioRefs.current).forEach((audio) => {
        if (audio) audio.pause();
      });
    },
    []
  );

  /* -------------------------- formatters -------------------------- */
  const formatDuration = (seconds) => {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(
      safe % 60
    ).padStart(2, "0")}`;
  };

  const formatDate = (value) => {
    if (!value) return "Recently saved";
    try {
      const date =
        typeof value?.toDate === "function"
          ? value.toDate()
          : new Date(value);
      if (Number.isNaN(date.getTime())) return "Recently saved";
      return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "Recently saved";
    }
  };

  /* --------------------------- playback --------------------------- */
  const stopAllAudio = useCallback((exceptId = null) => {
    Object.entries(audioRefs.current).forEach(([id, audio]) => {
      if (audio && id !== exceptId) audio.pause();
    });
  }, []);

  const playNote = useCallback(
    async (noteId, nextQueue) => {
      const audio = audioRefs.current[noteId];
      if (!audio) return;

      stopAllAudio(noteId);

      if (Array.isArray(nextQueue)) {
        queueRef.current = nextQueue;
        setQueueIds(nextQueue);
      }

      playingIdRef.current = noteId;
      setPlayingNoteId(noteId);

      try {
        await audio.play();
        setIsPlaying(true);
      } catch (error) {
        console.error("[Voices] playback failed", error);
        setIsPlaying(false);
        setVoiceError(
          "This recording could not be played. Please check your connection and try again."
        );
      }
    },
    [stopAllAudio]
  );

  const playAll = useCallback(() => {
    if (!voiceNotes.length) return;
    const ids = voiceNotes.map((note) => note.id);
    const queue = shuffleRef.current ? shuffleArray(ids) : ids;
    playNote(queue[0], queue);
  }, [voiceNotes, playNote]);

  const handleEnded = useCallback(
    (noteId) => {
      const queue = queueRef.current;
      const currentRepeat = repeatRef.current;
      const audio = audioRefs.current[noteId];

      if (currentRepeat === "one" && audio) {
        audio.currentTime = 0;
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
        return;
      }

      const currentIndex = queue.indexOf(noteId);
      const nextId = currentIndex >= 0 ? queue[currentIndex + 1] : null;

      if (nextId) {
        playNote(nextId);
        return;
      }

      if (currentRepeat === "all" && queue.length) {
        const nextQueue = shuffleRef.current
          ? shuffleArray(queue)
          : queue;
        playNote(nextQueue[0], nextQueue);
        return;
      }

      setIsPlaying(false);
      setPlayingNoteId(null);
      setCurrentTime(0);
    },
    [playNote]
  );

  /* -------------------------- recording --------------------------- */
  async function startVoiceRecording() {
    if (isRecording || savingVoice) return;
    setVoiceError("");

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError(
        "Voice recording is not supported in this browser. Try the latest Chrome or Edge."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ];
      const mimeType = candidates.find((type) =>
        MediaRecorder.isTypeSupported?.(type)
      );
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        setVoiceError(
          "Something went wrong while recording. Please try again."
        );
        setIsRecording(false);
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
        }
        recordingTimerRef.current = null;

        streamRef.current?.getTracks?.().forEach((track) => track.stop());
        streamRef.current = null;

        const duration = Math.max(
          1,
          Math.round(
            (Date.now() - recordingStartedAtRef.current) / 1000
          )
        );
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (!blob.size) {
          setVoiceError(
            "No audio was captured. Please check your microphone and try again."
          );
          setIsRecording(false);
          return;
        }

        const extension = blob.type.includes("mp4") ? "m4a" : "webm";
        const file = new File(
          [blob],
          `voice-note-${Date.now()}.${extension}`,
          { type: blob.type }
        );

        setIsRecording(false);
        setSavingVoice(true);

        try {
          await addVoiceNote(activeSpaceId, user.uid, myName, {
            file,
            duration,
          });
          setSelectedPrompt("");
        } catch (error) {
          console.error("[Voices] save failed", error);
          setVoiceError(
            error?.message ||
              "Couldn't save your voice note. Please try again."
          );
        } finally {
          setSavingVoice(false);
          setRecordingSeconds(0);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(
          Math.floor((Date.now() - recordingStartedAtRef.current) / 1000)
        );
      }, 1000);
    } catch (error) {
      console.error("[Voices] microphone error", error);
      setVoiceError(
        error?.name === "NotAllowedError"
          ? "Please allow microphone access in your browser settings."
          : "Couldn't access the microphone. Please check your device."
      );
    }
  }

  async function handleAudioFileUpload(event) {
    const file = event.target.files?.[0];
    // Allow selecting the same file again after an upload attempt.
    event.target.value = "";
    if (!file) return;

    const allowedExtensions = /\.(mp3|m4a|aac|wav|ogg|oga|opus|webm|mp4|3gp|amr)$/i;
    const isAudio = file.type?.startsWith("audio/") || allowedExtensions.test(file.name);

    if (!isAudio) {
      setVoiceError("Please choose an audio file such as MP3, M4A, WAV, OGG or WEBM.");
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setVoiceError("Audio file is too large. Please choose a file under 25 MB.");
      return;
    }

    if (!activeSpaceId || !user?.uid) {
      setVoiceError("Your shared space is not ready. Please refresh and try again.");
      return;
    }

    const title = file.name.replace(/\.[^/.]+$/, "").trim().slice(0, 80) || "Voice note";
    setVoiceError("");
    setSavingVoice(true);

    try {
      await addVoiceNote(activeSpaceId, user.uid, myName, {
        file,
        duration: 0,
        title,
      });
    } catch (error) {
      console.error("[Voices] audio file upload failed", error);
      setVoiceError(error?.message || "Couldn't upload this audio file. Please try again.");
    } finally {
      setSavingVoice(false);
    }
  }

  function stopVoiceRecording() {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
    }
    recordingTimerRef.current = null;
    if (
      recorderRef.current &&
      recorderRef.current.state !== "inactive"
    ) {
      recorderRef.current.stop();
    }
  }

  /* ----------------------- delete / rename ------------------------ */
  async function handleDelete(note) {
    if (deletingNoteId || note.authorUid !== user?.uid) return;
    if (
      !window.confirm(
        "Delete this voice note? This removes it from the shared library."
      )
    ) {
      return;
    }

    setVoiceError("");
    setDeletingNoteId(note.id);

    if (playingNoteId === note.id) {
      audioRefs.current[note.id]?.pause();
      setPlayingNoteId(null);
      setIsPlaying(false);
    }

    try {
      await deleteNote(activeSpaceId, note.id);
      setQueueIds((current) => current.filter((id) => id !== note.id));
    } catch (error) {
      console.error("[Voices] delete failed", error);
      setVoiceError(error?.message || "Couldn't delete this voice note.");
    } finally {
      setDeletingNoteId(null);
    }
  }

  async function handleRename(note) {
    if (note.authorUid !== user?.uid || renamingNoteId) return;

    const existing = note.title || "Voice note";
    const nextTitle = window.prompt(
      "Rename this voice note:",
      existing
    );
    if (nextTitle === null) return;

    const title = nextTitle.trim().slice(0, 80);
    if (!title) {
      setVoiceError("A voice note title cannot be empty.");
      return;
    }

    setVoiceError("");
    setRenamingNoteId(note.id);

    try {
      await renameVoiceNote(activeSpaceId, note.id, user.uid, title);
    } catch (error) {
      console.error("[Voices] rename failed", error);
      setVoiceError(
        error?.message || "Couldn't rename this voice note."
      );
    } finally {
      setRenamingNoteId(null);
    }
  }

  /* --------------------------- controls --------------------------- */
  function togglePlay(note) {
    const audio = audioRefs.current[note.id];
    if (!audio) return;

    if (playingNoteId === note.id && !audio.paused) {
      audio.pause();
      setIsPlaying(false);
    } else {
      const existingQueue = queueRef.current;
      const queue = existingQueue.includes(note.id)
        ? existingQueue
        : [note.id];
      playNote(note.id, queue);
    }
  }

  function toggleMasterPlayback() {
    if (isPlaying && playingNoteId) {
      audioRefs.current[playingNoteId]?.pause();
      setIsPlaying(false);
      return;
    }
    if (playingNoteId && audioRefs.current[playingNoteId]) {
      playNote(playingNoteId);
      return;
    }
    playAll();
  }

  function toggleShuffle() {
    setShuffle((current) => {
      const next = !current;
      if (next && queueRef.current.length > 1) {
        const currentId = playingIdRef.current;
        const rest = shuffleArray(
          queueRef.current.filter((id) => id !== currentId)
        );
        const newQueue = currentId ? [currentId, ...rest] : rest;
        queueRef.current = newQueue;
        setQueueIds(newQueue);
      }
      return next;
    });
  }

  function cycleRepeat() {
    setRepeatMode((current) =>
      current === "off" ? "all" : current === "all" ? "one" : "off"
    );
  }

  const activeNote = voiceNotes.find(
    (note) => note.id === playingNoteId
  );

  /* ----------------------------- view ----------------------------- */
  return (
    <div className="page-container voices-page">
      <div className="voices-orb voices-orb-one" aria-hidden="true" />
      <div className="voices-orb voices-orb-two" aria-hidden="true" />

      {/* Hero */}
      <motion.header
        className="voices-hero"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
      >
        <div className="voices-hero-copy">
          <p className="eyebrow">little moments, saved forever</p>
          <h1>
            Voice <em>Notes</em>
          </h1>
          <p>
            Save a voice, a feeling, or a tiny moment. Your recordings
            stay in your shared space so you can listen again anytime.
          </p>
          <div className="voices-hero-stats">
            <span>
              🎙️ {voiceNotes.length} saved{" "}
              {voiceNotes.length === 1 ? "recording" : "recordings"}
            </span>
            <span>☁️ Synced to your space</span>
          </div>
        </div>
        <div className="voices-hero-art" aria-hidden="true">
          <span className="voices-art-ring ring-one" />
          <span className="voices-art-ring ring-two" />
          <span className="voices-art-mic">♫</span>
          <span className="voices-art-spark spark-one">✦</span>
          <span className="voices-art-spark spark-two">♡</span>
        </div>
      </motion.header>

      {/* Recorder */}
      <motion.section
        className="voices-recorder-section"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, duration: 0.45 }}
      >
        <GlassCard accent="samiha" className="voices-recorder-card">
          <div className="voices-section-heading">
            <div>
              <p className="eyebrow">make a little memory</p>
              <h2>
                Record a <em>voice</em>
              </h2>
            </div>
            <span className="voices-live-pill">
              <i /> PRIVATE TO YOUR SPACE
            </span>
          </div>

          <p className="voices-intro">
            Choose a little prompt if you want, then press record when
            you're ready.
          </p>

          <div className="voices-prompts">
            {VOICE_PROMPTS.map((prompt) => (
              <button
                key={prompt.label}
                type="button"
                className={`voices-prompt ${
                  selectedPrompt === prompt.label ? "active" : ""
                }`}
                onClick={() =>
                  setSelectedPrompt((current) =>
                    current === prompt.label ? "" : prompt.label
                  )
                }
                disabled={isRecording || savingVoice}
                aria-pressed={selectedPrompt === prompt.label}
              >
                <span>{prompt.icon}</span>
                <strong>{prompt.label}</strong>
              </button>
            ))}
          </div>

          <AnimatePresence>
            {selectedPrompt && (
              <motion.div
                className="voices-selected-prompt"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
              >
                <span>✦</span> Recording prompt:{" "}
                <strong>{selectedPrompt}</strong>
              </motion.div>
            )}
          </AnimatePresence>

          <div
            className={`voices-record-area ${
              isRecording ? "is-recording" : ""
            }`}
          >
            <div className="voices-wave" aria-hidden="true">
              {Array.from({ length: 25 }, (_, index) => (
                <i
                  key={index}
                  style={{ "--bar-index": index }}
                />
              ))}
            </div>

            <div className="voices-record-status">
              {isRecording ? (
                <>
                  <span className="voices-recording-dot" /> Recording in
                  progress
                </>
              ) : savingVoice ? (
                "Uploading securely…"
              ) : (
                "Ready whenever you are"
              )}
            </div>

            <div className="voices-record-actions">
              <button
                type="button"
                className={`voices-record-button ${
                  isRecording ? "is-recording" : ""
                }`}
                onClick={
                  isRecording ? stopVoiceRecording : startVoiceRecording
                }
                disabled={savingVoice}
                aria-label={
                  isRecording ? "Stop recording" : "Start recording"
                }
              >
                <span>
                  {savingVoice ? "…" : isRecording ? "■" : "●"}
                </span>
                {savingVoice
                  ? "Saving voice…"
                  : isRecording
                  ? "Stop recording"
                  : "Start recording"}
              </button>
              {isRecording && (
                <span className="voices-record-timer">
                  {formatDuration(recordingSeconds)}
                </span>
              )}
            </div>

            <p className="voices-record-hint">
              {isRecording
                ? "Tap stop when you're done."
                : "Your recording will appear below after it uploads."}
            </p>

            <div className="voices-upload-area">
              <input
                ref={audioFileInputRef}
                className="voices-file-input"
                type="file"
                accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.webm,.mp4,.3gp,.amr"
                onChange={handleAudioFileUpload}
                disabled={savingVoice || isRecording}
              />
              <button
                type="button"
                className="voices-upload-button"
                onClick={() => audioFileInputRef.current?.click()}
                disabled={savingVoice || isRecording}
              >
                <span aria-hidden="true">↑</span>
                {savingVoice ? "Uploading…" : "Upload an audio file"}
              </button>
              <span className="voices-upload-hint">
                Add a downloaded voice note · up to 25 MB
              </span>
            </div>
          </div>

          {voiceError && (
            <motion.div
              className="voices-error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <span>!</span>
              <p>{voiceError}</p>
              <button
                type="button"
                onClick={() => setVoiceError("")}
                aria-label="Dismiss error"
              >
                ×
              </button>
            </motion.div>
          )}
        </GlassCard>
      </motion.section>

      {/* Library */}
      <motion.section
        className="voices-library"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.14, duration: 0.45 }}
      >
        <div className="voices-library-heading">
          <div>
            <p className="eyebrow">saved in our space</p>
            <h2>
              Your voice <em>library</em>
            </h2>
            <p>Play one recording or let the whole playlist run.</p>
          </div>
          <div className="voices-library-count">
            <span>total</span>
            <strong>
              {String(voiceNotes.length).padStart(2, "0")}
            </strong>
          </div>
        </div>

        {voiceNotes.length > 0 && (
          <div className="voices-playlist-toolbar">
            <div className="voices-playlist-main">
              <button
                type="button"
                className="voices-play-all"
                onClick={toggleMasterPlayback}
              >
                {isPlaying ? "Ⅱ Pause" : "▶ Play all"}
              </button>
              <span>
                {voiceNotes.length}{" "}
                {voiceNotes.length === 1 ? "track" : "tracks"}
              </span>
            </div>
            <div className="voices-playlist-modes">
              <button
                type="button"
                className={shuffle ? "active" : ""}
                onClick={toggleShuffle}
                aria-pressed={shuffle}
                title="Shuffle playlist"
              >
                ⤨ <span>Shuffle</span>
              </button>
              <button
                type="button"
                className={repeatMode !== "off" ? "active" : ""}
                onClick={cycleRepeat}
                aria-pressed={repeatMode !== "off"}
                title={`Repeat: ${repeatMode}`}
              >
                ↻{" "}
                <span>
                  {repeatMode === "one"
                    ? "Repeat one"
                    : repeatMode === "all"
                    ? "Repeat all"
                    : "Repeat off"}
                </span>
              </button>
            </div>
          </div>
        )}

        {voiceNotes.length === 0 ? (
          <motion.div
            className="voices-empty"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <div className="voices-empty-icon">♫</div>
            <h3>Your library is waiting</h3>
            <p>
              Record a new voice or upload an audio file, and it will
              show up here.
            </p>
          </motion.div>
        ) : (
          <div className="voices-list">
            {voiceNotes.map((note, index) => {
              const mine = note.authorUid === user?.uid;
              const isActive = playingNoteId === note.id;
              const duration = isActive
                ? audioDuration || Number(note.duration) || 0
                : Number(note.duration) || 0;
              const progress =
                isActive && duration > 0
                  ? Math.min(100, (currentTime / duration) * 100)
                  : 0;

              return (
                <motion.article
                  key={note.id}
                  className={`voice-library-card ${
                    isActive ? "is-playing" : ""
                  }`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    delay: Math.min(index * 0.035, 0.25),
                  }}
                >
                  <div
                    className={`voice-track-avatar ${
                      mine ? "mine" : "partner"
                    }`}
                  >
                    {mine
                      ? "Y"
                      : (note.authorName || "S")
                          .charAt(0)
                          .toUpperCase()}
                  </div>

                  <div className="voice-track-main">
                    <div className="voice-track-title-row">
                      <div className="voice-track-title-wrap">
                        <h3>{note.title || "Voice note"}</h3>
                        <p>
                          {mine ? "You" : note.authorName || "Someone"}{" "}
                          <span>·</span> {formatDate(note.createdAt)}
                        </p>
                      </div>
                      <span className="voice-track-duration">
                        {formatDuration(duration)}
                      </span>
                    </div>

                    <div className="voice-track-controls">
                      <button
                        type="button"
                        className="voice-track-play"
                        onClick={() => togglePlay(note)}
                        aria-label={
                          isActive && isPlaying
                            ? "Pause voice note"
                            : "Play voice note"
                        }
                      >
                        {isActive && isPlaying ? "Ⅱ" : "▶"}
                      </button>

                      <div className="voice-track-timeline">
                        <input
                          aria-label={`Seek ${
                            note.title || "voice note"
                          }`}
                          type="range"
                          min="0"
                          max={duration || 1}
                          step="0.1"
                          value={
                            isActive
                              ? Math.min(currentTime, duration || 0)
                              : 0
                          }
                          style={{
                            "--voice-progress": `${progress}%`,
                          }}
                          onChange={(event) => {
                            const audio = audioRefs.current[note.id];
                            if (audio) {
                              audio.currentTime = Number(
                                event.target.value
                              );
                              setCurrentTime(audio.currentTime);
                            }
                          }}
                        />
                        <div className="voice-track-time">
                          <span>
                            {formatDuration(isActive ? currentTime : 0)}
                          </span>
                          <span>{formatDuration(duration)}</span>
                        </div>
                      </div>
                    </div>

                    <audio
                      ref={(element) => {
                        if (element) {
                          audioRefs.current[note.id] = element;
                        } else {
                          delete audioRefs.current[note.id];
                        }
                      }}
                      src={note.audioUrl}
                      preload="metadata"
                      onLoadedMetadata={(event) => {
                        if (playingNoteId === note.id) {
                          setAudioDuration(
                            event.currentTarget.duration ||
                              Number(note.duration) ||
                              0
                          );
                        }
                      }}
                      onDurationChange={(event) => {
                        if (playingNoteId === note.id) {
                          setAudioDuration(
                            event.currentTarget.duration ||
                              Number(note.duration) ||
                              0
                          );
                        }
                      }}
                      onTimeUpdate={(event) => {
                        if (playingIdRef.current === note.id) {
                          setCurrentTime(
                            event.currentTarget.currentTime || 0
                          );
                          setAudioDuration(
                            event.currentTarget.duration ||
                              Number(note.duration) ||
                              0
                          );
                        }
                      }}
                      onPlay={() => {
                        playingIdRef.current = note.id;
                        setPlayingNoteId(note.id);
                        setIsPlaying(true);
                        setVoiceError("");
                      }}
                      onPause={() => {
                        if (playingIdRef.current === note.id) {
                          setIsPlaying(false);
                        }
                      }}
                      onEnded={() => handleEnded(note.id)}
                    />

                    <div className="voice-track-footer">
                      <span className="voice-track-tag">
                        🎙️ Saved voice
                      </span>
                      {mine && (
                        <div className="voice-track-actions">
                          <button
                            type="button"
                            onClick={() => handleRename(note)}
                            disabled={renamingNoteId === note.id}
                          >
                            {renamingNoteId === note.id
                              ? "Saving…"
                              : "✎ Rename"}
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => handleDelete(note)}
                            disabled={deletingNoteId === note.id}
                          >
                            {deletingNoteId === note.id
                              ? "Deleting…"
                              : "⌫ Delete"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}

        {activeNote && (
          <div className="voices-now-playing">
            <span className="now-playing-bars">
              <i />
              <i />
              <i />
            </span>
            <div>
              <small>NOW PLAYING</small>
              <strong>{activeNote.title || "Voice note"}</strong>
            </div>
            <span>
              {formatDuration(currentTime)} /{" "}
              {formatDuration(
                audioDuration || activeNote.duration || 0
              )}
            </span>
          </div>
        )}
      </motion.section>
    </div>
  );
}