import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import GlassCard from "../components/GlassCard";

import {
  listenNotes,
  addVoiceNote,
  deleteNote,
} from "../services/data";

import "./Voices.css";

const VOICE_PROMPTS = [
  {
    icon: "💭",
    label: "Something on my mind",
  },
  {
    icon: "🤍",
    label: "Just wanted to say hi",
  },
  {
    icon: "✨",
    label: "Something good happened",
  },
  {
    icon: "🫶",
    label: "I need some support",
  },
  {
    icon: "🌙",
    label: "Goodnight message",
  },
  {
    icon: "🎙",
    label: "Just talk",
  },
];

export default function Voices({ ctx }) {
  const { user, spaceId, profile } = ctx;

  const [notes, setNotes] = useState([]);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [savingVoice, setSavingVoice] = useState(false);

  const [selectedPrompt, setSelectedPrompt] = useState("");
  const [voiceError, setVoiceError] = useState("");

  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [playingNoteId, setPlayingNoteId] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingStartedAtRef = useRef(0);

  const audioRefs = useRef({});

  const myName =
    profile?.displayName ||
    user?.email?.split("@")[0] ||
    "You";

  /* =========================================================
     NOTES LISTENER
  ========================================================= */

  useEffect(() => {
    if (!spaceId) return undefined;

    const unsubscribe = listenNotes(spaceId, setNotes);

    return () => {
      unsubscribe?.();
    };
  }, [spaceId]);

  /* =========================================================
     VOICE NOTES ONLY
  ========================================================= */

  const voiceNotes = useMemo(() => {
    return notes.filter(
      (note) =>
        note.type === "voice" &&
        note.audioUrl
    );
  }, [notes]);

  /* =========================================================
     CLEANUP
  ========================================================= */

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(
          recordingTimerRef.current
        );
      }

      streamRef.current
        ?.getTracks?.()
        .forEach((track) => {
          track.stop();
        });

      recorderRef.current = null;
      streamRef.current = null;
    };
  }, []);

  /* =========================================================
     RECORDING
  ========================================================= */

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
      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true,
        });

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ];

      const supportedMime =
        mimeCandidates.find((type) =>
          typeof MediaRecorder !== "undefined" &&
          MediaRecorder.isTypeSupported?.(type)
        );

      const recorder = supportedMime
        ? new MediaRecorder(stream, {
            mimeType: supportedMime,
          })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data?.size) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setVoiceError(
          "Something went wrong while recording."
        );

        setIsRecording(false);
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          window.clearInterval(
            recordingTimerRef.current
          );

          recordingTimerRef.current = null;
        }

        streamRef.current
          ?.getTracks?.()
          .forEach((track) => {
            track.stop();
          });

        const blob = new Blob(
          chunksRef.current,
          {
            type:
              recorder.mimeType ||
              "audio/webm",
          }
        );

        const elapsedSeconds = Math.max(
          1,
          Math.round(
            (Date.now() -
              recordingStartedAtRef.current) /
              1000
          )
        );

        chunksRef.current = [];
        recorderRef.current = null;
        streamRef.current = null;

        setIsRecording(false);
        setRecordingSeconds(elapsedSeconds);

        if (!blob.size) {
          setVoiceError(
            "No audio was captured. Please try again."
          );
          return;
        }

        await saveRecordedVoice(
          blob,
          elapsedSeconds
        );
      };

      recorder.start(250);

      recordingStartedAtRef.current =
        Date.now();

      setRecordingSeconds(0);
      setIsRecording(true);

      recordingTimerRef.current =
        window.setInterval(() => {
          setRecordingSeconds(
            (seconds) => seconds + 1
          );
        }, 1000);
    } catch (error) {
      console.error(
        "[Voices] microphone access failed",
        error
      );

      if (
        error?.name ===
        "NotAllowedError"
      ) {
        setVoiceError(
          "Microphone permission was blocked. Allow microphone access and try again."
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
            "Couldn't access your microphone."
        );
      }
    }
  }

  async function saveRecordedVoice(
    blob,
    duration
  ) {
    if (!spaceId || !user?.uid) {
      setVoiceError(
        "Your space is not ready yet."
      );
      return;
    }

    setSavingVoice(true);
    setVoiceError("");

    try {
      const isMp4 =
        blob.type.includes("mp4");

      const extension = isMp4
        ? "m4a"
        : "webm";

      const file = new File(
        [blob],
        `voice-note-${Date.now()}.${extension}`,
        {
          type:
            blob.type ||
            "audio/webm",
        }
      );

      await addVoiceNote(
        spaceId,
        user.uid,
        myName,
        {
          file,
          duration,
        }
      );

      setRecordingSeconds(0);
    } catch (error) {
      console.error(
        "[Voices] voice note save failed",
        error
      );

      setVoiceError(
        error?.message ||
          "Couldn't save this voice note."
      );
    } finally {
      setSavingVoice(false);
    }
  }

  function stopVoiceRecording() {
    if (!recorderRef.current) return;

    try {
      recorderRef.current.stop();
    } catch (error) {
      console.error(
        "[Voices] stop recording failed",
        error
      );

      setIsRecording(false);
      setVoiceError(
        "Couldn't stop the recording."
      );
    }
  }

  /* =========================================================
     DELETE
  ========================================================= */

  async function handleDelete(note) {
    if (
      deletingNoteId ||
      note.authorUid !== user?.uid
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Delete this voice note?"
    );

    if (!confirmed) return;

    setDeletingNoteId(note.id);

    try {
      await deleteNote(
        spaceId,
        note.id
      );
    } catch (error) {
      console.error(
        "[Voices] delete failed",
        error
      );

      setVoiceError(
        error?.message ||
          "Couldn't delete this voice note."
      );
    } finally {
      setDeletingNoteId(null);
    }
  }

  /* =========================================================
     AUDIO
  ========================================================= */

  function handlePlay(noteId) {
    setPlayingNoteId(noteId);
  }

  function handlePause(noteId) {
    if (playingNoteId === noteId) {
      setPlayingNoteId(null);
    }
  }

  function handleEnded(noteId) {
    if (playingNoteId === noteId) {
      setPlayingNoteId(null);
    }
  }

  /* =========================================================
     HELPERS
  ========================================================= */

  function formatDuration(seconds) {
    const safe = Math.max(
      0,
      Number(seconds) || 0
    );

    const minutes = Math.floor(
      safe / 60
    );

    const remaining = safe % 60;

    return `${String(minutes).padStart(
      2,
      "0"
    )}:${String(remaining).padStart(
      2,
      "0"
    )}`;
  }

  function formatNoteDate(value) {
    if (!value) return "Just now";

    try {
      const date =
        typeof value?.toDate ===
        "function"
          ? value.toDate()
          : new Date(value);

      if (
        Number.isNaN(
          date.getTime()
        )
      ) {
        return "Recently";
      }

      return date.toLocaleDateString(
        undefined,
        {
          day: "numeric",
          month: "short",
          year: "numeric",
        }
      );
    } catch {
      return "Recently";
    }
  }

  function formatNoteTime(value) {
    if (!value) return "";

    try {
      const date =
        typeof value?.toDate ===
        "function"
          ? value.toDate()
          : new Date(value);

      if (
        Number.isNaN(
          date.getTime()
        )
      ) {
        return "";
      }

      return date.toLocaleTimeString(
        undefined,
        {
          hour: "numeric",
          minute: "2-digit",
        }
      );
    } catch {
      return "";
    }
  }

  return (
    <div className="page-container voices-page">

      {/* =====================================================
          AMBIENT BACKGROUND
      ===================================================== */}

      <div className="voices-orb voices-orb-one" />
      <div className="voices-orb voices-orb-two" />
      <div className="voices-grid" />

      {/* =====================================================
          HEADER
      ===================================================== */}

      <motion.header
        className="voices-header"
        initial={{
          opacity: 0,
          y: 20,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          duration: 0.6,
        }}
      >
        <div className="voices-header-copy">
          <div className="voices-overline">
            <span className="voices-overline-line" />
            OUR LITTLE WORLD
          </div>

          <h1 className="voices-title">
            Little <em>Voices</em>
          </h1>

          <p className="voices-subtitle">
            The things that feel better
            when they&apos;re spoken instead
            of typed.
          </p>
        </div>

        <div className="voices-stat">
          <span>voice library</span>

          <strong>
            {voiceNotes.length}
          </strong>

          <small>
            {voiceNotes.length === 1
              ? "recording"
              : "recordings"}
          </small>
        </div>
      </motion.header>

      {/* =====================================================
          RECORDER
      ===================================================== */}

      <motion.section
        className="voices-recorder-section"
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
        <GlassCard
          accent="samiha"
          className={
            "voices-recorder-card" +
            (isRecording
              ? " is-recording"
              : "")
          }
        >
          <div className="voices-recorder-glow" />

          <div className="voices-recorder-top">

            <div className="voices-recorder-copy">
              <span className="voices-microphone">
                {isRecording
                  ? "◉"
                  : "🎙"}
              </span>

              <div>
                <p className="eyebrow">
                  {isRecording
                    ? "recording now"
                    : "leave a voice"}
                </p>

                <h2>
                  {isRecording
                    ? "I&apos;m listening..."
                    : "Say it out loud."}
                </h2>

                <p>
                  {isRecording
                    ? "Take your time. Your voice is being captured."
                    : "A small voice note can say what a text sometimes can&apos;t."}
                </p>
              </div>
            </div>

            <div className="voices-recorder-status">
              <span
                className={
                  "voices-timer" +
                  (isRecording
                    ? " is-active"
                    : "")
                }
              >
                {formatDuration(
                  recordingSeconds
                )}
              </span>

              <span className="voices-status-label">
                {savingVoice
                  ? "Saving..."
                  : isRecording
                  ? "Live"
                  : "Ready"}
              </span>
            </div>
          </div>

          {/* PROMPTS */}

          <div className="voices-prompts">
            <div className="voices-prompts-label">
              <span>Need a little starting point?</span>
              <span>optional</span>
            </div>

            <div className="voices-prompt-grid">
              {VOICE_PROMPTS.map(
                (prompt) => {
                  const active =
                    selectedPrompt ===
                    prompt.label;

                  return (
                    <button
                      key={prompt.label}
                      type="button"
                      className={
                        "voices-prompt" +
                        (active
                          ? " is-active"
                          : "")
                      }
                      onClick={() =>
                        setSelectedPrompt(
                          active
                            ? ""
                            : prompt.label
                        )
                      }
                      disabled={
                        isRecording ||
                        savingVoice
                      }
                      aria-pressed={
                        active
                      }
                    >
                      <span>
                        {prompt.icon}
                      </span>

                      <strong>
                        {prompt.label}
                      </strong>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* SELECTED PROMPT */}

          <AnimatePresence>
            {selectedPrompt && (
              <motion.div
                className="voices-selected-prompt"
                initial={{
                  opacity: 0,
                  y: -5,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                  y: -5,
                }}
              >
                <span>✦</span>

                <span>
                  {selectedPrompt}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* RECORDER ACTION */}

          <div className="voices-record-area">

            <div
              className={
                "voices-wave" +
                (isRecording
                  ? " is-active"
                  : "")
              }
              aria-hidden="true"
            >
              {Array.from({
                length: 23,
              }).map((_, index) => (
                <span
                  key={index}
                  style={{
                    "--bar-index":
                      index,
                  }}
                />
              ))}
            </div>

            <button
              type="button"
              className={
                "voices-record-button" +
                (isRecording
                  ? " is-recording"
                  : "")
              }
              onClick={
                isRecording
                  ? stopVoiceRecording
                  : startVoiceRecording
              }
              disabled={savingVoice}
              aria-label={
                isRecording
                  ? "Stop recording"
                  : "Start voice recording"
              }
            >
              <span className="voices-record-button-inner">
                <span className="voices-record-icon">
                  {savingVoice
                    ? "..."
                    : isRecording
                    ? "■"
                    : "●"}
                </span>

                <span>
                  {savingVoice
                    ? "Saving voice..."
                    : isRecording
                    ? "Stop recording"
                    : "Start recording"}
                </span>
              </span>
            </button>

            <p className="voices-record-hint">
              {isRecording
                ? "Tap stop when you&apos;re done."
                : "Your recording will appear below after saving."}
            </p>
          </div>

          {voiceError && (
            <motion.div
              className="voices-error"
              initial={{
                opacity: 0,
                y: -5,
              }}
              animate={{
                opacity: 1,
                y: 0,
              }}
            >
              <span>!</span>
              {voiceError}
            </motion.div>
          )}
        </GlassCard>
      </motion.section>

      {/* =====================================================
          LIBRARY HEADER
      ===================================================== */}

      <motion.section
        className="voices-library"
        initial={{
          opacity: 0,
          y: 24,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          delay: 0.15,
          duration: 0.6,
        }}
      >
        <div className="voices-library-heading">
          <div>
            <p className="eyebrow">
              saved in our space
            </p>

            <h2>
              Voice <em>Library</em>
            </h2>

            <p>
              Every recording stays here so
              you can come back and listen
              whenever you want.
            </p>
          </div>

          <div className="voices-library-count">
            <span>total</span>
            <strong>
              {String(
                voiceNotes.length
              ).padStart(2, "0")}
            </strong>
          </div>
        </div>

        {/* =================================================
            EMPTY
        ================================================= */}

        {voiceNotes.length === 0 && (
          <motion.div
            className="voices-empty"
            initial={{
              opacity: 0,
              scale: 0.98,
            }}
            animate={{
              opacity: 1,
              scale: 1,
            }}
          >
            <div className="voices-empty-icon">
              <span>◌</span>
            </div>

            <p className="eyebrow">
              nothing here yet
            </p>

            <h3>
              Your first little voice
              is waiting.
            </h3>

            <p>
              Record something above and
              it will become part of your
              shared voice library.
            </p>
          </motion.div>
        )}

        {/* =================================================
            VOICE GRID
        ================================================= */}

        {voiceNotes.length > 0 && (
          <div className="voices-list">
            {voiceNotes.map(
              (note, index) => {
                const mine =
                  note.authorUid ===
                  user?.uid;

                const isPlaying =
                  playingNoteId ===
                  note.id;

                return (
                  <motion.article
                    key={note.id}
                    className={
                      "voice-library-card" +
                      (isPlaying
                        ? " is-playing"
                        : "")
                    }
                    initial={{
                      opacity: 0,
                      y: 18,
                    }}
                    animate={{
                      opacity: 1,
                      y: 0,
                    }}
                    transition={{
                      delay:
                        index * 0.045,
                      duration: 0.4,
                    }}
                  >
                    <GlassCard
                      accent={
                        mine
                          ? "samiha"
                          : "him"
                      }
                      className="voice-card-inner"
                    >
                      <div className="voice-card-top">

                        <div className="voice-card-person">
                          <div
                            className={
                              "voice-avatar" +
                              (mine
                                ? " mine"
                                : "")
                            }
                          >
                            {mine
                              ? "Y"
                              : (
                                  note.authorName ||
                                  "S"
                                )
                                  .charAt(0)
                                  .toUpperCase()}
                          </div>

                          <div>
                            <strong>
                              {mine
                                ? "You"
                                : note.authorName ||
                                  "Someone"}
                            </strong>

                            <span>
                              {formatNoteDate(
                                note.createdAt
                              )}

                              {formatNoteTime(
                                note.createdAt
                              ) &&
                                ` · ${formatNoteTime(
                                  note.createdAt
                                )}`}
                            </span>
                          </div>
                        </div>

                        <div className="voice-card-duration">
                          {formatDuration(
                            note.duration
                          )}
                        </div>
                      </div>

                      <div className="voice-card-player">

                        <div
                          className={
                            "voice-playing-icon" +
                            (isPlaying
                              ? " is-playing"
                              : "")
                          }
                        >
                          {isPlaying
                            ? "Ⅱ"
                            : "▶"}
                        </div>

                        <div className="voice-player-copy">
                          <span>
                            {isPlaying
                              ? "Playing voice note"
                              : "Voice note"}
                          </span>

                          <div className="voice-mini-wave">
                            {Array.from({
                              length: 18,
                            }).map(
                              (_, bar) => (
                                <i
                                  key={bar}
                                  className={
                                    isPlaying
                                      ? "active"
                                      : ""
                                  }
                                  style={{
                                    "--bar":
                                      bar,
                                  }}
                                />
                              )
                            )}
                          </div>
                        </div>

                        <audio
                          ref={(element) => {
                            audioRefs.current[
                              note.id
                            ] = element;
                          }}
                          controls
                          preload="metadata"
                          src={
                            note.audioUrl
                          }
                          onPlay={() =>
                            handlePlay(
                              note.id
                            )
                          }
                          onPause={() =>
                            handlePause(
                              note.id
                            )
                          }
                          onEnded={() =>
                            handleEnded(
                              note.id
                            )
                          }
                        />
                      </div>

                      <div className="voice-card-bottom">

                        <span className="voice-card-type">
                          <span>🎙</span>
                          recorded voice
                        </span>

                        {mine && (
                          <button
                            type="button"
                            className="voice-delete-button"
                            onClick={() =>
                              handleDelete(
                                note
                              )
                            }
                            disabled={
                              deletingNoteId ===
                              note.id
                            }
                            aria-label="Delete voice note"
                          >
                            {deletingNoteId ===
                            note.id
                              ? "Deleting..."
                              : "Delete"}
                          </button>
                        )}
                      </div>
                    </GlassCard>
                  </motion.article>
                );
              }
            )}
          </div>
        )}
      </motion.section>
    </div>
  );
}