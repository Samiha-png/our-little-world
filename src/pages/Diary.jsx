import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import GlassCard from "../components/GlassCard";

import {
  listenDiaryEntries,
  saveDiaryEntry,
  savePrivateMood,
  setSharedMoodStatus,
  todayKey,
  listenNotes,
  addNote,
  addVoiceNote,
  deleteNote,
} from "../services/data";

import "./Diary.css";

const MOODS = ["😊", "😌", "😔", "😤", "🥹", "😴", "🤔", "🥰"];

export default function Diary({ ctx }) {
  const { user, spaceId, profile } = ctx;

  const [entries, setEntries] = useState([]);
  const [notes, setNotes] = useState([]);

  const [mood, setMood] = useState(null);
  const [whatHappened, setWhatHappened] = useState("");

  // Kept for compatibility with old diary entries.
  const [thinking, setThinking] = useState("");
  const [remember, setRemember] = useState("");

  const [noteText, setNoteText] = useState("");

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [savingVoice, setSavingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState("");

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingStartedAtRef = useRef(0);

  const dateStr = todayKey();

  const myName =
    profile?.displayName || user?.email?.split("@")[0] || "You";

  /* =========================
     CLEANUP
  ========================= */

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }

      streamRef.current?.getTracks?.().forEach((track) => {
        track.stop();
      });
    };
  }, []);

  /* =========================
     DIARY LISTENER
  ========================= */

  useEffect(() => {
    if (!user?.uid) return undefined;

    const unsub = listenDiaryEntries(user.uid, setEntries);

    return unsub;
  }, [user?.uid]);

  /* =========================
     NOTES LISTENER
  ========================= */

  useEffect(() => {
    if (!spaceId) return undefined;

    const unsub = listenNotes(spaceId, setNotes);

    return unsub;
  }, [spaceId]);

  /* =========================
     LOAD TODAY
  ========================= */

  useEffect(() => {
    const today = entries.find((entry) => entry.id === dateStr);

    if (!today) {
      setMood(null);
      setWhatHappened("");
      setThinking("");
      setRemember("");
      return;
    }

    setMood(today.mood || null);
    setWhatHappened(today.whatHappened || "");
    setThinking(today.thinking || "");
    setRemember(today.remember || "");
  }, [entries, dateStr]);

  /* =========================
     SAVE DIARY
  ========================= */

  async function handleSave(e) {
    e.preventDefault();

    if (saving) return;

    setSaving(true);

    try {
      if (mood) {
        await Promise.all([
          savePrivateMood(user.uid, dateStr, { mood }),

          setSharedMoodStatus(spaceId, dateStr, user.uid, myName, {
            mood,
          }),
        ]);
      }

      await saveDiaryEntry(user.uid, dateStr, {
        mood,
        whatHappened: whatHappened.trim(),

        // Keep these fields so the old Firestore structure
        // remains compatible.
        thinking: thinking.trim(),
        remember: remember.trim(),
      });

      setSaved(true);

      window.setTimeout(() => {
        setSaved(false);
      }, 2200);
    } catch (error) {
      console.error("[Diary] save failed", error);

      window.alert(
        error?.message || "Couldn't save your diary entry."
      );
    } finally {
      setSaving(false);
    }
  }

  /* =========================
     VOICE NOTES
  ========================= */

  async function startVoiceRecording() {
    if (isRecording || savingVoice) return;

    setVoiceError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        "Voice recording is not supported by this browser."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      const preferredMime =
        typeof MediaRecorder !== "undefined" &&
        MediaRecorder.isTypeSupported?.("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";

      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime } : undefined
      );

      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data?.size) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setVoiceError("Something went wrong while recording.");
        setIsRecording(false);
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }

        streamRef.current?.getTracks?.().forEach((track) =>
          track.stop()
        );

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        chunksRef.current = [];
        recorderRef.current = null;
        streamRef.current = null;
        setIsRecording(false);

        if (!blob.size) {
          setVoiceError(
            "No audio was captured. Please try again."
          );
          return;
        }

        setSavingVoice(true);

        try {
          const file = new File(
            [blob],
            `voice-note-${Date.now()}.webm`,
            { type: blob.type || "audio/webm" }
          );

          await addVoiceNote(spaceId, user.uid, myName, {
            file,
            duration: Math.max(
              1,
              Math.round(
                (Date.now() - recordingStartedAtRef.current) / 1000
              )
            ),
          });

          setRecordingSeconds(0);
        } catch (error) {
          console.error("[Diary] voice note failed", error);

          setVoiceError(
            error?.message || "Couldn't save this voice note."
          );
        } finally {
          setSavingVoice(false);
        }
      };

      recorder.start(250);

      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((seconds) => seconds + 1);
      }, 1000);
    } catch (error) {
      console.error("[Diary] microphone access failed", error);

      if (error?.name === "NotAllowedError") {
        setVoiceError(
          "Microphone permission was blocked. Allow microphone access and try again."
        );
      } else {
        setVoiceError(
          error?.message || "Couldn't access your microphone."
        );
      }
    }
  }

  function stopVoiceRecording() {
    if (!recorderRef.current) return;

    try {
      recorderRef.current.stop();
    } catch (error) {
      console.error("[Diary] stop recording failed", error);

      setIsRecording(false);
      setVoiceError("Couldn't stop the recording.");
    }
  }

  function formatDuration(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);

    const minutes = Math.floor(safe / 60);
    const remaining = safe % 60;

    return `${String(minutes).padStart(2, "0")}:${String(
      remaining
    ).padStart(2, "0")}`;
  }

  /* =========================
     NOTES
  ========================= */

  async function handleAddNote(e) {
    e.preventDefault();

    const text = noteText.trim();

    if (!text || addingNote || !spaceId) {
      return;
    }

    setAddingNote(true);

    try {
      await addNote(spaceId, user.uid, myName, text);

      setNoteText("");
    } catch (error) {
      console.error("[Diary] add note failed", error);

      window.alert(error?.message || "Couldn't save this note.");
    } finally {
      setAddingNote(false);
    }
  }

  async function handleDeleteNote(note) {
    if (deletingNoteId) return;

    const confirmed = window.confirm("Delete this note?");

    if (!confirmed) return;

    setDeletingNoteId(note.id);

    try {
      await deleteNote(spaceId, note.id);
    } catch (error) {
      console.error("[Diary] delete note failed", error);

      window.alert(error?.message || "Couldn't delete this note.");
    } finally {
      setDeletingNoteId(null);
    }
  }

  const pastEntries = entries.filter(
    (entry) => entry.id !== dateStr
  );

  /* =========================
     RENDER
  ========================= */

  return (
    <div className="page-container diary-page">
      {/* =========================
          HERO
      ========================= */}

      <motion.header
        className="diary-new-hero"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <div className="diary-hero-left">
          <div className="diary-kicker">
            <span />
            PRIVATE JOURNAL
          </div>

          <h1>
            A place for your
            <br />
            <em>thoughts.</em>
          </h1>

          <p>
            Slow down, write something, and keep today's little
            moments with you.
          </p>
        </div>

        <div className="diary-hero-date">
          <span>today</span>
          <strong>{formatPrettyDate(dateStr)}</strong>
          <small>{dateStr}</small>
        </div>
      </motion.header>

      {/* =========================
          MAIN JOURNAL AREA
      ========================= */}

      <motion.section
        className="diary-main-layout"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.6 }}
      >
        {/* JOURNAL */}
        <GlassCard accent="samiha" className="journal-editor-card">
          <div className="journal-card-top">
            <div>
              <span className="journal-label">
                TODAY'S JOURNAL
              </span>

              <h2>
                How was your
                <em> day?</em>
              </h2>
            </div>

            {saved && (
              <div className="journal-saved">
                <span>✓</span>
                Saved
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="journal-form">
            <div className="journal-mood-block">
              <span>YOUR MOOD</span>

              <div className="journal-moods">
                {MOODS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={
                      "journal-mood" +
                      (mood === item ? " active" : "")
                    }
                    onClick={() => setMood(item)}
                    aria-label={`Mood ${item}`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <label className="journal-writing-area">
              <span>WRITE FREELY</span>

              <textarea
                value={whatHappened}
                onChange={(e) =>
                  setWhatHappened(e.target.value)
                }
                placeholder="What happened today? What's on your mind? Write anything you want to remember..."
                disabled={saving}
              />

              <small>This entry is private to you.</small>
            </label>

            <div className="journal-actions">
              <span>
                {whatHappened.trim().length > 0
                  ? `${whatHappened.trim().length} characters`
                  : "Your space to write"}
              </span>

              <button
                type="submit"
                disabled={saving}
                className="journal-save-button"
              >
                {saving
                  ? "Saving..."
                  : saved
                  ? "Saved ✓"
                  : "Save entry"}
                <span>→</span>
              </button>
            </div>
          </form>
        </GlassCard>

        {/* MOOD / SIDE PANEL */}
        <aside className="diary-side-panel">
          <div className="diary-side-intro">
            <span className="side-number">01</span>

            <div>
              <span>TODAY</span>

              <h3>
                Check in
                <br />
                with yourself.
              </h3>
            </div>
          </div>

          <div className="diary-side-line" />

          <div className="diary-side-copy">
            <p>
              You don't need to write something perfect. Just
              leave a little piece of today here.
            </p>
          </div>

          <div className="diary-side-mood">
            <span>CURRENT MOOD</span>

            <div className="big-mood">{mood || "♡"}</div>

            <small>
              {mood
                ? "Mood saved for today"
                : "Choose how you're feeling"}
            </small>
          </div>
        </aside>
      </motion.section>

      {/* =========================
          OUR NOTES
      ========================= */}

      <motion.section
        className="new-notes-section"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18, duration: 0.6 }}
      >
        <div className="new-section-header">
          <div>
            <span className="section-number">02</span>

            <div>
              <p>SHARED SPACE</p>

              <h2>
                Our <em>Notes</em>
              </h2>
            </div>
          </div>

          <span className="new-notes-count">
            {notes.length}{" "}
            {notes.length === 1 ? "note" : "notes"}
          </span>
        </div>

        <div className="notes-new-grid">
          {/* TEXT NOTE */}
          <GlassCard
            accent="gold"
            className="new-note-composer"
          >
            <div className="new-note-icon">✦</div>

            <div className="new-note-copy">
              <span>LEAVE SOMETHING</span>

              <h3>A little note</h3>

              <p>
                Something small, sweet, useful or simply
                worth sharing.
              </p>
            </div>

            <form
              onSubmit={handleAddNote}
              className="new-note-form"
            >
              <input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Write a note..."
                maxLength={500}
                disabled={addingNote}
              />

              <button
                type="submit"
                disabled={addingNote || !noteText.trim()}
              >
                {addingNote ? "..." : "Send →"}
              </button>
            </form>
          </GlassCard>

          {/* VOICE NOTE */}
          <GlassCard
            accent="samiha"
            className={
              "new-voice-card" +
              (isRecording ? " recording" : "")
            }
          >
            <div className="voice-card-top">
              <div className="voice-card-icon">🎙</div>

              <span>VOICE NOTE</span>
            </div>

            <h3>Say it instead.</h3>

            <p>
              Record a short message and leave your voice
              here.
            </p>

            <div className="voice-card-controls">
              <div
                className={
                  "voice-time" +
                  (isRecording ? " live" : "")
                }
              >
                <i />
                {formatDuration(recordingSeconds)}
              </div>

              <button
                type="button"
                onClick={
                  isRecording
                    ? stopVoiceRecording
                    : startVoiceRecording
                }
                disabled={savingVoice}
                className={
                  "new-record-button" +
                  (isRecording ? " stop" : "")
                }
              >
                {savingVoice
                  ? "Saving..."
                  : isRecording
                  ? "Stop & save"
                  : "Record"}
              </button>
            </div>

            {voiceError && (
              <p className="new-voice-error">{voiceError}</p>
            )}
          </GlassCard>
        </div>

        {/* NOTES LIST */}
        <div className="new-notes-list">
          {notes.map((note, index) => {
            const mine = note.authorUid === user.uid;

            return (
              <motion.article
                key={note.id}
                className={
                  "new-note-item" +
                  (note.type === "voice" ? " voice-item" : "")
                }
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.035 }}
              >
                <div className="new-note-item-marker">
                  {note.type === "voice" ? "◉" : "✦"}
                </div>

                <div className="new-note-item-content">
                  <div className="new-note-meta">
                    <strong>
                      {note.authorName || "Someone"}
                    </strong>

                    <span>
                      {formatNoteDate(note.createdAt)}
                    </span>
                  </div>

                  {note.type === "voice" && note.audioUrl ? (
                    <div className="new-audio-player">
                      <div>
                        <span>🎙</span>
                        <strong>Voice note</strong>

                        {note.duration ? (
                          <small>
                            {formatDuration(note.duration)}
                          </small>
                        ) : null}
                      </div>

                      <audio
                        controls
                        preload="metadata"
                        src={note.audioUrl}
                      />
                    </div>
                  ) : (
                    <p>{note.text}</p>
                  )}
                </div>

                {mine && (
                  <button
                    type="button"
                    className="new-delete-note"
                    onClick={() => handleDeleteNote(note)}
                    disabled={deletingNoteId === note.id}
                    aria-label="Delete note"
                  >
                    ×
                  </button>
                )}
              </motion.article>
            );
          })}

          {notes.length === 0 && (
            <div className="new-notes-empty">
              <span>✦</span>
              <div>
                <strong>Nothing here yet.</strong>

                <p>
                  Leave the first little note for your
                  space.
                </p>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* =========================
          PREVIOUS ENTRIES
      ========================= */}

      {pastEntries.length > 0 && (
        <motion.section
          className="new-history-section"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.6 }}
        >
          <div className="new-section-header">
            <div>
              <span className="section-number">03</span>

              <div>
                <p>YOUR JOURNAL</p>

                <h2>
                  Previous <em>entries</em>
                </h2>
              </div>
            </div>

            <span className="new-notes-count">
              {pastEntries.length}
            </span>
          </div>

          <div className="new-history-list">
            {pastEntries.map((entry, index) => (
              <motion.article
                key={entry.id}
                className="new-history-item"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.04 }}
              >
                <div className="history-date">
                  <span>
                    {formatHistoryDate(entry.date || entry.id)}
                  </span>

                  <strong>{entry.mood || "♡"}</strong>
                </div>

                <div className="history-content">
                  {entry.whatHappened && (
                    <p>{entry.whatHappened}</p>
                  )}

                  {entry.thinking && (
                    <div className="old-entry-extra">
                      <span>thinking</span>
                      <p>{entry.thinking}</p>
                    </div>
                  )}

                  {entry.remember && (
                    <div className="old-entry-extra">
                      <span>remember</span>
                      <p>{entry.remember}</p>
                    </div>
                  )}

                  {!entry.whatHappened &&
                    !entry.thinking &&
                    !entry.remember && (
                      <p className="empty-history">
                        No written entry.
                      </p>
                    )}
                </div>
              </motion.article>
            ))}
          </div>
        </motion.section>
      )}
    </div>
  );
}

/* =========================
   DATE HELPERS
========================= */

function formatPrettyDate(value) {
  if (!value) return "";

  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function formatHistoryDate(value) {
  if (!value) return "";

  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatNoteDate(value) {
  if (!value) return "Just now";

  try {
    const date =
      typeof value?.toDate === "function"
        ? value.toDate()
        : new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Recently";
    }

    return date.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "Recently";
  }
}