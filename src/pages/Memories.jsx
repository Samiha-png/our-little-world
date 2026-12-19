import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  listenMemories,
  listenAlbums,
  listenNotes,
  addMemory,
  updateMemoryCaption,
  toggleMemoryFavorite,
  moveMemoryToAlbum,
  deleteMemory,
  setMemoryReaction,
  createAlbum,
  updateAlbum,
  deleteAlbum,
  todayKey,
} from "../services/data";
import {
  EXAMPLE_ALBUMS,
  inspectSelectedFiles,
  normalizeAlbumKey,
  titleFromFilename,
  inferPhotoDate,
  formatFileSize,
  getCloudinaryOptimizedUrl,
} from "../services/galleryUtils";
import "./Memories.css";

const REACTIONS = ["❤️", "🫂", "✨", "🥹", "😂"];
const PAGE_SIZE = 24;
const UPLOAD_CONCURRENCY = 3;

const EMPTY_FORM = () => ({
  title: "",
  date: todayKey(),
  text: "",
  caption: "",
  albumId: "",
  file: null,
});

const EMPTY_ALBUM_FORM = () => ({
  name: "",
  description: "",
});

function getTimestampMs(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (value?.seconds) return value.seconds * 1000;
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getMemorySortTime(memory) {
  if (memory?.date) {
    const parsed = Date.parse(`${memory.date}T00:00:00`);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return getTimestampMs(memory?.createdAt);
}

function formatDate(dateString) {
  if (!dateString) return "";
  const date = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatAudioDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function isVoiceMemory(note) {
  return note?.type === "voice" && Boolean(note?.audioUrl);
}

export default function Memories({ ctx }) {
  const { space, user, profile } = ctx;
  const activeSpaceId = space?.id || null;
  const navigate = useNavigate();

  /* Data state */
  const [memories, setMemories] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [notes, setNotes] = useState([]);
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [loadError, setLoadError] = useState("");

  /* Navigation & filtering */
  const [activeTab, setActiveTab] = useState("all"); // all | albums | favorites | voices
  const [photoLayout, setPhotoLayout] = useState("grid"); // grid | timeline
  const [selectedAlbumId, setSelectedAlbumId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [photoSort, setPhotoSort] = useState("newest"); // newest | oldest
  const [albumSort, setAlbumSort] = useState("newest"); // newest | oldest
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  /* Modals & active viewer */
  const [activeMemoryId, setActiveMemoryId] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null); // { type: 'photo'|'album', item }

  /* Forms & action states */
  const [form, setForm] = useState(EMPTY_FORM);
  const [albumForm, setAlbumForm] = useState(EMPTY_ALBUM_FORM);
  const [saving, setSaving] = useState(false);
  const [savingAlbum, setSavingAlbum] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reacting, setReacting] = useState(null);
  const [favBusyId, setFavBusyId] = useState(null);
  const [moveBusy, setMoveBusy] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [savingCaption, setSavingCaption] = useState(false);
  const [formError, setFormError] = useState("");
  const [albumFormError, setAlbumFormError] = useState("");
  const [viewerError, setViewerError] = useState("");
  const [toast, setToast] = useState(null); // { text, type: 'success'|'error'|'info' }

  /* Bulk upload queue state */
  const [uploadQueue, setUploadQueue] = useState([]);
  const [uploadWarnings, setUploadWarnings] = useState(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const cancelQueueRef = useRef(false);
  const targetAlbumForUploadRef = useRef(null);
  const albumCacheRef = useRef(new Map());
  const folderInputRef = useRef(null);
  const multiPhotoInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  const myName =
    profile?.displayName ||
    user?.displayName ||
    user?.email?.split("@")[0] ||
    "You";

  const showToast = useCallback((text, type = "success") => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ text, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  /* =========================================================
     REALTIME FIRESTORE LISTENERS
  ========================================================= */

  useEffect(() => {
    if (!activeSpaceId) {
      setMemories([]);
      setAlbums([]);
      setNotes([]);
      setLoadingMemories(false);
      return undefined;
    }

    setLoadingMemories(true);
    setLoadError("");

    const unsubMemories = listenMemories(
      activeSpaceId,
      (items) => {
        setMemories(items || []);
        setLoadingMemories(false);
      },
      (err) => {
        setLoadingMemories(false);
        setLoadError(
          err?.code === "permission-denied"
            ? "Could not load memories due to Firestore permissions. Verify your Space membership and published rules."
            : err?.message || "Could not load memories right now."
        );
      }
    );

    const unsubAlbums = listenAlbums(
      activeSpaceId,
      (items) => {
        setAlbums(items || []);
      },
      (err) => {
        console.error("[Albums listener]", err);
        if (err?.code === "permission-denied") {
          setLoadError(
            "Could not load Albums. Please publish the updated firestore.rules in Firebase Console."
          );
        }
      }
    );

    const unsubNotes = listenNotes(activeSpaceId, (items) => {
      setNotes(items || []);
    });

    return () => {
      if (typeof unsubMemories === "function") unsubMemories();
      if (typeof unsubAlbums === "function") unsubAlbums();
      if (typeof unsubNotes === "function") unsubNotes();
    };
  }, [activeSpaceId]);

  /* Keep folder -> album cache synced with live Firestore albums */
  useEffect(() => {
    const map = new Map();
    for (const album of albums) {
      if (album.folderKey) {
        map.set(album.folderKey, album);
      }
      if (album.folderPath) {
        map.set(normalizeAlbumKey(album.folderPath), album);
      }
      if (album.name) {
        const nameKey = normalizeAlbumKey(album.name);
        if (!map.has(nameKey)) map.set(nameKey, album);
      }
    }
    albumCacheRef.current = map;
  }, [albums]);

  /* Derived collections */
  const existingFingerprints = useMemo(() => {
    const set = new Set();
    for (const m of memories) {
      if (m.fileFingerprint) set.add(m.fileFingerprint);
    }
    return set;
  }, [memories]);

  const voiceNotes = useMemo(() => {
    return notes.filter(isVoiceMemory);
  }, [notes]);

  const albumPhotoStats = useMemo(() => {
    const stats = new Map();
    for (const m of memories) {
      if (!m.albumId) continue;
      const entry = stats.get(m.albumId) || { count: 0, firstImage: null };
      entry.count += 1;
      if (!entry.firstImage && m.imageUrl) {
        entry.firstImage = m.imageUrl;
      }
      stats.set(m.albumId, entry);
    }
    return stats;
  }, [memories]);

  const selectedAlbum = useMemo(() => {
    if (!selectedAlbumId) return null;
    return albums.find((a) => a.id === selectedAlbumId) || null;
  }, [albums, selectedAlbumId]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredPhotos = useMemo(() => {
    let base = memories;

    if (activeTab === "favorites") {
      base = base.filter((m) => Boolean(m.isFavorite));
    } else if (activeTab === "albums" && selectedAlbumId) {
      base = base.filter((m) => m.albumId === selectedAlbumId);
    }

    if (normalizedSearch) {
      base = base.filter((m) => {
        const haystack = [
          m.title,
          m.caption,
          m.text,
          m.albumName,
          m.albumPath,
          m.authorName,
          m.originalName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedSearch);
      });
    }

    return [...base].sort((a, b) => {
      const aTime = getMemorySortTime(a) || getTimestampMs(a.createdAt);
      const bTime = getMemorySortTime(b) || getTimestampMs(b.createdAt);
      return photoSort === "oldest" ? aTime - bTime : bTime - aTime;
    });
  }, [memories, activeTab, selectedAlbumId, normalizedSearch, photoSort]);

  const displayedPhotos = useMemo(
    () => filteredPhotos.slice(0, visibleCount),
    [filteredPhotos, visibleCount]
  );

  const filteredAlbums = useMemo(() => {
    let list = albums;
    if (normalizedSearch) {
      list = list.filter((album) => {
        const haystack = [album.name, album.description, album.folderPath]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedSearch);
      });
    }

    return [...list].sort((a, b) => {
      const aTime = getTimestampMs(a.createdAt);
      const bTime = getTimestampMs(b.createdAt);
      return albumSort === "oldest" ? aTime - bTime : bTime - aTime;
    });
  }, [albums, normalizedSearch, albumSort]);

  const filteredVoices = useMemo(() => {
    if (!normalizedSearch) return voiceNotes;
    return voiceNotes.filter((note) => {
      const haystack = [note.title, note.authorName, note.text]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [voiceNotes, normalizedSearch]);

  const favoriteCount = useMemo(
    () => memories.filter((m) => Boolean(m.isFavorite)).length,
    [memories]
  );

  /* Active viewer memory & prev/next navigation */
  const viewerList = useMemo(() => {
    if (activeTab === "all" || activeTab === "favorites") {
      return filteredPhotos;
    }
    if (activeTab === "albums" && selectedAlbumId) {
      return filteredPhotos;
    }
    return memories;
  }, [activeTab, selectedAlbumId, filteredPhotos, memories]);

  const activeIndex = useMemo(() => {
    if (!activeMemoryId) return -1;
    return viewerList.findIndex((m) => m.id === activeMemoryId);
  }, [viewerList, activeMemoryId]);

  const activeMemory = useMemo(() => {
    if (!activeMemoryId) return null;
    return memories.find((m) => m.id === activeMemoryId) || null;
  }, [memories, activeMemoryId]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeTab, selectedAlbumId, normalizedSearch, photoSort]);

  useEffect(() => {
    if (activeMemory) {
      setCaptionDraft(activeMemory.caption || "");
      setTitleDraft(activeMemory.title || "");
      setEditingCaption(false);
      setViewerError("");
    }
  }, [activeMemoryId]);

  /* Close viewer if memory disappeared */
  useEffect(() => {
    if (activeMemoryId && !activeMemory) {
      setActiveMemoryId(null);
    }
  }, [activeMemoryId, activeMemory]);

  /* Keyboard navigation for full-screen photo viewer */
  useEffect(() => {
    if (!activeMemory || deleteConfirmTarget) return undefined;

    function handleKeyDown(event) {
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") {
        if (event.key === "Escape") {
          setEditingCaption(false);
        }
        return;
      }

      if (event.key === "Escape") {
        setActiveMemoryId(null);
      } else if (event.key === "ArrowLeft" && activeIndex > 0) {
        setActiveMemoryId(viewerList[activeIndex - 1].id);
      } else if (
        event.key === "ArrowRight" &&
        activeIndex >= 0 &&
        activeIndex < viewerList.length - 1
      ) {
        setActiveMemoryId(viewerList[activeIndex + 1].id);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeMemory, activeIndex, viewerList, deleteConfirmTarget]);

  /* =========================================================
     ALBUM RESOLUTION & CREATION FOR FOLDER UPLOADS
  ========================================================= */

  const resolveAlbumForUpload = useCallback(
    async (item, fallbackAlbum = null) => {
      if (!activeSpaceId || !user?.uid) return null;

      // Single/multi photo upload into an explicitly selected album.
      if (!item.folderPath) {
        return fallbackAlbum || null;
      }

      // If uploading a folder directly inside an open album, preserve nested path under it.
      const combinedPath = fallbackAlbum
        ? `${fallbackAlbum.folderPath || fallbackAlbum.name} / ${item.folderPath}`
        : item.folderPath;
      const combinedKey = normalizeAlbumKey(combinedPath);
      const cached = albumCacheRef.current.get(combinedKey);
      if (cached) {
        return cached;
      }

      // Prevent duplicate album creation when concurrent workers inspect the same folder.
      const pendingKey = `__pending__${combinedKey}`;
      if (albumCacheRef.current.has(pendingKey)) {
        return albumCacheRef.current.get(pendingKey);
      }

      const promise = createAlbum(activeSpaceId, user.uid, myName, {
        name: item.albumName || combinedPath.split("/").pop()?.trim() || "Folder Album",
        description: "",
        folderPath: combinedPath,
        parentPath: fallbackAlbum
          ? item.parentPath
            ? `${fallbackAlbum.folderPath || fallbackAlbum.name} / ${item.parentPath}`
            : fallbackAlbum.folderPath || fallbackAlbum.name
          : item.parentPath || "",
      }).then((created) => {
        albumCacheRef.current.set(combinedKey, created);
        return created;
      });

      albumCacheRef.current.set(pendingKey, promise);
      try {
        return await promise;
      } catch (err) {
        albumCacheRef.current.delete(pendingKey);
        throw err;
      }
    },
    [activeSpaceId, user?.uid, myName]
  );

  /* =========================================================
     CONTROLLED-CONCURRENCY UPLOAD QUEUE
  ========================================================= */

  const processUploadItems = useCallback(
    async (itemsToUpload, { fallbackAlbum = null, isBatch = true } = {}) => {
      if (!activeSpaceId || !user?.uid || itemsToUpload.length === 0) return;

      cancelQueueRef.current = false;
      setUploadingBatch(true);
      setQueueOpen(true);

      let completedCount = 0;
      let failedCount = 0;
      let cursor = 0;

      const updateItem = (queueId, patch) => {
        setUploadQueue((prev) =>
          prev.map((entry) =>
            entry.queueId === queueId ? { ...entry, ...patch } : entry
          )
        );
      };

      const worker = async () => {
        while (cursor < itemsToUpload.length) {
          if (cancelQueueRef.current) break;

          const item = itemsToUpload[cursor];
          cursor += 1;

          updateItem(item.queueId, {
            status: "uploading",
            progress: 5,
            error: "",
          });

          try {
            const album = await resolveAlbumForUpload(item, fallbackAlbum);

            const result = await addMemory(activeSpaceId, user.uid, myName, {
              title: titleFromFilename(item.file.name),
              date: inferPhotoDate(item.file, todayKey()),
              caption: "",
              text: "",
              file: item.file,
              albumId: album?.id || null,
              albumName: album?.name || null,
              albumPath: album?.folderPath || album?.name || null,
              fileFingerprint: item.fingerprint,
              originalName: item.file.name,
              skipNotification: isBatch,
              onProgress: (percent) => {
                updateItem(item.queueId, { progress: percent });
              },
            });

            // Automatically set first uploaded photo as the album cover if none exists.
            if (album?.id && !album.coverUrl && result?.imageUrl) {
              album.coverUrl = result.imageUrl;
              album.coverMemoryId = result.id;
              updateAlbum(activeSpaceId, album.id, {
                coverUrl: result.imageUrl,
                coverMemoryId: result.id,
              }).catch(() => {});
            }

            completedCount += 1;
            updateItem(item.queueId, {
              status: "done",
              progress: 100,
              albumName: album?.name || item.albumName || "",
              error: "",
            });
          } catch (err) {
            failedCount += 1;
            console.error("[Upload queue] Failed:", item.file?.name, err);
            updateItem(item.queueId, {
              status: "failed",
              error: err?.message || "Upload failed.",
            });
          }
        }
      };

      const workerCount = Math.min(UPLOAD_CONCURRENCY, itemsToUpload.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      setUploadingBatch(false);

      if (cancelQueueRef.current) {
        showToast(
          `Upload stopped. ${completedCount} photo${completedCount === 1 ? "" : "s"} saved.`,
          "info"
        );
      } else if (failedCount > 0) {
        showToast(
          `Saved ${completedCount} photo${completedCount === 1 ? "" : "s"}, ${failedCount} failed. You can retry failed uploads.`,
          "error"
        );
      } else if (completedCount > 0) {
        showToast(
          completedCount === 1
            ? "Photo added to Our Memories ♥"
            : `${completedCount} photos added to Our Memories ♥`,
          "success"
        );
      }
    },
    [activeSpaceId, user?.uid, myName, resolveAlbumForUpload, showToast]
  );

  function triggerFolderUpload(album = null) {
    targetAlbumForUploadRef.current = album;
    if (folderInputRef.current) {
      folderInputRef.current.value = "";
      folderInputRef.current.click();
    }
  }

  function triggerMultiPhotoUpload(album = null) {
    targetAlbumForUploadRef.current = album;
    if (multiPhotoInputRef.current) {
      multiPhotoInputRef.current.value = "";
      multiPhotoInputRef.current.click();
    }
  }

  function handleBulkFilesSelected(event, source = "photos") {
    const files = event.target?.files;
    if (!files || files.length === 0) return;

    const fallbackAlbum = targetAlbumForUploadRef.current || null;
    targetAlbumForUploadRef.current = null;

    const inspection = inspectSelectedFiles(files, existingFingerprints);

    const hasWarnings =
      inspection.unsupported.length > 0 ||
      inspection.audioFiles.length > 0 ||
      inspection.duplicates.length > 0 ||
      inspection.oversized.length > 0;

    setUploadWarnings(hasWarnings ? inspection : null);

    if (inspection.accepted.length === 0) {
      setQueueOpen(true);
      showToast(
        inspection.duplicates.length > 0
          ? "Those photos appear to be uploaded already."
          : "No supported image files were found in your selection.",
        "info"
      );
      return;
    }

    const now = Date.now();
    const newEntries = inspection.accepted.map((item, idx) => ({
      queueId: `${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file: item.file,
      name: item.file.name,
      size: item.file.size,
      fingerprint: item.fingerprint,
      albumName: item.albumName || fallbackAlbum?.name || "",
      folderPath: item.folderPath || "",
      parentPath: item.parentPath || "",
      status: "pending",
      progress: 0,
      error: "",
      fallbackAlbum,
    }));

    setUploadQueue((prev) => [...newEntries, ...prev]);

    const isBatch = newEntries.length > 1 || source === "folder";
    processUploadItems(newEntries, { fallbackAlbum, isBatch });
  }

  function handleRetryFailed() {
    if (uploadingBatch) return;
    const failed = uploadQueue.filter((item) => item.status === "failed");
    if (failed.length === 0) return;
    processUploadItems(failed, {
      fallbackAlbum: failed[0].fallbackAlbum || null,
      isBatch: failed.length > 1,
    });
  }

  function handleRetrySingle(queueId) {
    if (uploadingBatch) return;
    const target = uploadQueue.find((item) => item.queueId === queueId);
    if (!target) return;
    processUploadItems([target], {
      fallbackAlbum: target.fallbackAlbum || null,
      isBatch: false,
    });
  }

  function handleCancelQueue() {
    cancelQueueRef.current = true;
    setUploadQueue((prev) =>
      prev.map((item) =>
        item.status === "pending"
          ? { ...item, status: "failed", error: "Cancelled before upload." }
          : item
      )
    );
  }

  function handleDismissQueue() {
    if (uploadingBatch) return;
    setUploadQueue([]);
    setUploadWarnings(null);
    setQueueOpen(false);
  }

  /* =========================================================
     MANUAL ADD MEMORY MODAL (PRESERVES ORIGINAL EXPERIENCE)
  ========================================================= */

  function openAddMemory(defaultAlbumId = "") {
    setFormError("");
    setForm({
      ...EMPTY_FORM(),
      albumId: defaultAlbumId || (activeTab === "albums" && selectedAlbumId ? selectedAlbumId : ""),
    });
    setAddModalOpen(true);
  }

  function closeAddMemory() {
    if (saving) return;
    setAddModalOpen(false);
    setFormError("");
    setForm(EMPTY_FORM());
  }

  async function handleAddMemorySubmit(e) {
    e.preventDefault();
    if (!activeSpaceId || !user?.uid) {
      setFormError("Your Space is not ready yet. Please refresh and try again.");
      return;
    }

    setSaving(true);
    setFormError("");

    try {
      const targetAlbum = form.albumId
        ? albums.find((a) => a.id === form.albumId) || null
        : null;

      const created = await addMemory(activeSpaceId, user.uid, myName, {
        title: form.title,
        date: form.date,
        text: form.text,
        caption: form.caption,
        file: form.file,
        albumId: targetAlbum?.id || null,
        albumName: targetAlbum?.name || null,
        albumPath: targetAlbum?.folderPath || targetAlbum?.name || null,
      });

      if (targetAlbum && !targetAlbum.coverUrl && created?.imageUrl) {
        updateAlbum(activeSpaceId, targetAlbum.id, {
          coverUrl: created.imageUrl,
          coverMemoryId: created.id,
        }).catch(() => {});
      }

      setForm(EMPTY_FORM());
      setAddModalOpen(false);
      showToast("Memory saved ♥", "success");
    } catch (err) {
      console.error("Memory upload failed:", err);
      setFormError(err?.message || "Could not save this memory. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  /* =========================================================
     ALBUM MODAL HANDLERS
  ========================================================= */

  function openCreateAlbumModal(preset = null) {
    setEditingAlbum(null);
    setAlbumFormError("");
    setAlbumForm({
      name: preset?.name || "",
      description: preset?.description || "",
    });
    setAlbumModalOpen(true);
  }

  function openEditAlbumModal(album) {
    setEditingAlbum(album);
    setAlbumFormError("");
    setAlbumForm({
      name: album?.name || "",
      description: album?.description || "",
    });
    setAlbumModalOpen(true);
  }

  function closeAlbumModal() {
    if (savingAlbum) return;
    setAlbumModalOpen(false);
    setEditingAlbum(null);
    setAlbumFormError("");
    setAlbumForm(EMPTY_ALBUM_FORM());
  }

  async function handleAlbumSubmit(e) {
    e.preventDefault();
    if (!activeSpaceId || !user?.uid) {
      setAlbumFormError("Your Space is not ready yet.");
      return;
    }

    const cleanName = albumForm.name.trim();
    if (!cleanName) {
      setAlbumFormError("Please enter an album name.");
      return;
    }

    setSavingAlbum(true);
    setAlbumFormError("");

    try {
      if (editingAlbum) {
        await updateAlbum(activeSpaceId, editingAlbum.id, {
          name: cleanName,
          description: albumForm.description.trim(),
        });
        showToast("Album updated ♥", "success");
      } else {
        const created = await createAlbum(activeSpaceId, user.uid, myName, {
          name: cleanName,
          description: albumForm.description.trim(),
          folderPath: cleanName,
        });
        setActiveTab("albums");
        setSelectedAlbumId(created.id);
        showToast(`Created album "${created.name}" ♥`, "success");
      }
      closeAlbumModal();
    } catch (err) {
      console.error("Album save failed:", err);
      setAlbumFormError(err?.message || "Could not save album.");
    } finally {
      setSavingAlbum(false);
    }
  }

  /* =========================================================
     VIEWER ACTIONS (FAVORITE, CAPTION, ALBUM, REACTION, DELETE)
  ========================================================= */

  async function handleToggleFavorite(memory, event) {
    if (event) event.stopPropagation();
    if (!activeSpaceId || !user?.uid || !memory?.id || favBusyId) return;

    setFavBusyId(memory.id);
    setViewerError("");

    try {
      await toggleMemoryFavorite(
        activeSpaceId,
        memory.id,
        user.uid,
        !memory.isFavorite
      );
    } catch (err) {
      console.error("Favorite toggle failed:", err);
      setViewerError(err?.message || "Could not update favourite.");
      showToast(err?.message || "Could not update favourite.", "error");
    } finally {
      setFavBusyId(null);
    }
  }

  async function handleSaveCaption(e) {
    e.preventDefault();
    if (!activeSpaceId || !activeMemory || savingCaption) return;

    setSavingCaption(true);
    setViewerError("");

    try {
      await updateMemoryCaption(activeSpaceId, activeMemory.id, {
        title: titleDraft,
        caption: captionDraft,
      });
      setEditingCaption(false);
      showToast("Caption saved ♥", "success");
    } catch (err) {
      console.error("Caption update failed:", err);
      setViewerError(err?.message || "Could not save caption.");
    } finally {
      setSavingCaption(false);
    }
  }

  async function handleMoveAlbum(newAlbumId) {
    if (!activeSpaceId || !activeMemory || moveBusy) return;

    setMoveBusy(true);
    setViewerError("");

    try {
      const target = newAlbumId
        ? albums.find((a) => a.id === newAlbumId) || null
        : null;
      await moveMemoryToAlbum(activeSpaceId, activeMemory.id, target);
      showToast(
        target ? `Moved to "${target.name}"` : "Removed from album",
        "success"
      );
    } catch (err) {
      console.error("Move album failed:", err);
      setViewerError(err?.message || "Could not move photo.");
    } finally {
      setMoveBusy(false);
    }
  }

  async function handleSetAlbumCover(albumId, memory) {
    if (!activeSpaceId || !albumId || !memory?.imageUrl) return;

    try {
      await updateAlbum(activeSpaceId, albumId, {
        coverUrl: memory.imageUrl,
        coverMemoryId: memory.id,
      });
      showToast("Album cover updated ♥", "success");
    } catch (err) {
      console.error("Set cover failed:", err);
      showToast(err?.message || "Could not update album cover.", "error");
    }
  }

  async function handleReaction(memoryId, reaction) {
    if (!activeSpaceId || !user?.uid || reacting) return;

    setReacting(reaction);
    setViewerError("");

    try {
      await setMemoryReaction(activeSpaceId, memoryId, user.uid, reaction);
    } catch (err) {
      console.error("Memory reaction failed:", err);
      setViewerError(err?.message || "Could not save reaction.");
    } finally {
      setReacting(null);
    }
  }

  async function executeConfirmedDelete() {
    if (!deleteConfirmTarget || !activeSpaceId || !user?.uid || deleting) return;

    setDeleting(true);
    setViewerError("");

    try {
      if (deleteConfirmTarget.type === "photo") {
        await deleteMemory(activeSpaceId, deleteConfirmTarget.item, user.uid);
        if (activeMemoryId === deleteConfirmTarget.item.id) {
          setActiveMemoryId(null);
        }
        showToast("Photo deleted.", "info");
      } else if (deleteConfirmTarget.type === "album") {
        await deleteAlbum(activeSpaceId, deleteConfirmTarget.item.id, user.uid);
        if (selectedAlbumId === deleteConfirmTarget.item.id) {
          setSelectedAlbumId(null);
        }
        showToast("Album removed. Photos were kept safely.", "info");
      }
      setDeleteConfirmTarget(null);
    } catch (err) {
      console.error("Delete failed:", err);
      const msg = err?.message || "Could not delete item.";
      setViewerError(msg);
      showToast(msg, "error");
    } finally {
      setDeleting(false);
    }
  }

  /* Queue summary counts */
  const queueStats = useMemo(() => {
    const total = uploadQueue.length;
    const done = uploadQueue.filter((i) => i.status === "done").length;
    const failed = uploadQueue.filter((i) => i.status === "failed").length;
    const progressSum = uploadQueue.reduce(
      (sum, item) => sum + (item.status === "done" ? 100 : item.progress || 0),
      0
    );
    const overallPercent = total > 0 ? Math.round(progressSum / total) : 0;
    return { total, done, failed, overallPercent };
  }, [uploadQueue]);

  /* =========================================================
     RENDER HELPERS
  ========================================================= */

  function renderPhotoCard(memory, index) {
    const thumbUrl = memory.imageUrl
      ? getCloudinaryOptimizedUrl(memory.imageUrl, { width: 640, crop: "limit" })
      : "";
    const isFav = Boolean(memory.isFavorite);
    const pickedReaction = memory.reactions?.[user?.uid];

    return (
      <motion.article
        key={memory.id}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min((index % PAGE_SIZE) * 0.03, 0.3) }}
        className="gallery-card"
        onClick={() => setActiveMemoryId(memory.id)}
      >
        <div className="gallery-card-media">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={memory.title || "Memory"}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="gallery-card-blank">
              <span>{memory.title?.charAt(0) || "♡"}</span>
            </div>
          )}

          <button
            type="button"
            className={`gallery-fav-btn ${isFav ? "is-fav" : ""}`}
            aria-label={isFav ? "Remove from favourites" : "Add to favourites"}
            onClick={(e) => handleToggleFavorite(memory, e)}
            disabled={favBusyId === memory.id}
          >
            {isFav ? "♥" : "♡"}
          </button>

          {memory.albumName && activeTab !== "albums" && (
            <span className="gallery-album-chip">{memory.albumName}</span>
          )}

          <div className="gallery-card-hover">
            <span>View photo</span>
            {pickedReaction && <em>{pickedReaction}</em>}
          </div>
        </div>

        <div className="gallery-card-body">
          <p className="gallery-card-title">{memory.title || "Sweet moment"}</p>
          {memory.caption && (
            <p className="gallery-card-caption">{memory.caption}</p>
          )}
          <div className="gallery-card-meta">
            <span>{formatDate(memory.date)}</span>
            {memory.authorName && (
              <>
                <span className="meta-dot">·</span>
                <span>{memory.authorName}</span>
              </>
            )}
          </div>
        </div>
      </motion.article>
    );
  }

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className="page-container memories-page">
      {/* Hidden file inputs for Folder and Multi-Photo uploads */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif"
        webkitdirectory=""
        directory=""
        className="memories-hidden-input"
        onChange={(e) => handleBulkFilesSelected(e, "folder")}
      />
      <input
        ref={multiPhotoInputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif"
        className="memories-hidden-input"
        onChange={(e) => handleBulkFilesSelected(e, "photos")}
      />

      {/* Ambient glow orbs */}
      <div className="memories-orb memories-orb-one" />
      <div className="memories-orb memories-orb-two" />

      {/* TOAST */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`gallery-toast is-${toast.type}`}
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            role={toast.type === "error" ? "alert" : "status"}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER */}
      <motion.header
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="memories-header"
      >
        <div className="memories-heading-wrap">
          <p className="eyebrow">our private gallery</p>
          <h1 className="editorial-heading">
            Our <em>Memories</em>
          </h1>
          <p className="memories-intro">
            Every little moment, kept forever.
          </p>
        </div>

        <div className="memories-header-actions">
          <button
            type="button"
            className="gallery-btn gallery-btn-secondary"
            onClick={() => triggerFolderUpload(selectedAlbum)}
            disabled={uploadingBatch || !activeSpaceId}
          >
            <span aria-hidden="true">🗂️</span>
            Upload Folder
          </button>

          <button
            type="button"
            className="gallery-btn gallery-btn-secondary"
            onClick={() => triggerMultiPhotoUpload(selectedAlbum)}
            disabled={uploadingBatch || !activeSpaceId}
          >
            <span aria-hidden="true">＋</span>
            Upload Photos
          </button>

          <button
            type="button"
            className="gallery-btn gallery-btn-primary"
            onClick={() => openAddMemory()}
            disabled={!activeSpaceId}
          >
            <span>♡</span>
            Add Memory
          </button>
        </div>
      </motion.header>

      {/* TABS + SEARCH + SORT */}
      <section className="gallery-toolbar">
        <div className="gallery-tabs" role="tablist" aria-label="Gallery views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            className={activeTab === "all" ? "is-active" : ""}
            onClick={() => {
              setActiveTab("all");
              setSelectedAlbumId(null);
            }}
          >
            All Photos
            <span className="tab-count">{memories.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "albums"}
            className={activeTab === "albums" ? "is-active" : ""}
            onClick={() => setActiveTab("albums")}
          >
            Albums
            <span className="tab-count">{albums.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "favorites"}
            className={activeTab === "favorites" ? "is-active" : ""}
            onClick={() => {
              setActiveTab("favorites");
              setSelectedAlbumId(null);
            }}
          >
            Favourites
            <span className="tab-count">{favoriteCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "voices"}
            className={activeTab === "voices" ? "is-active" : ""}
            onClick={() => {
              setActiveTab("voices");
              setSelectedAlbumId(null);
            }}
          >
            Voices
            <span className="tab-count">{voiceNotes.length}</span>
          </button>
        </div>

        <div className="gallery-controls">
          <input
            type="search"
            className="gallery-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === "albums" && !selectedAlbum
                ? "Search albums…"
                : activeTab === "voices"
                  ? "Search voice memories…"
                  : "Search photos, captions, albums…"
            }
            aria-label="Search memories"
          />

          {activeTab === "albums" && !selectedAlbum ? (
            <select
              className="gallery-sort"
              value={albumSort}
              onChange={(e) => setAlbumSort(e.target.value)}
              aria-label="Sort albums"
            >
              <option value="newest">Newest albums</option>
              <option value="oldest">Oldest albums</option>
            </select>
          ) : activeTab !== "voices" ? (
            <select
              className="gallery-sort"
              value={photoSort}
              onChange={(e) => setPhotoSort(e.target.value)}
              aria-label="Sort photos"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          ) : null}

          {activeTab === "all" && (
            <div className="gallery-layout-switch" role="group" aria-label="Layout">
              <button
                type="button"
                className={photoLayout === "grid" ? "is-active" : ""}
                onClick={() => setPhotoLayout("grid")}
                title="Grid view"
              >
                ▦
              </button>
              <button
                type="button"
                className={photoLayout === "timeline" ? "is-active" : ""}
                onClick={() => setPhotoLayout("timeline")}
                title="Our Story timeline"
              >
                ☷
              </button>
            </div>
          )}
        </div>
      </section>

      {/* LOAD ERROR */}
      {loadError && (
        <div className="gallery-banner is-error" role="alert">
          <strong>Notice:</strong> {loadError}
        </div>
      )}

      {/* UPLOAD QUEUE & PROGRESS PANEL */}
      <AnimatePresence>
        {queueOpen && (uploadQueue.length > 0 || uploadWarnings) && (
          <motion.section
            className="upload-queue-panel"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
          >
            <div className="upload-queue-head">
              <div>
                <strong>
                  {uploadingBatch
                    ? `Uploading photos… ${queueStats.done} / ${queueStats.total}`
                    : queueStats.total === 0
                      ? "Selection summary"
                      : `Upload complete · ${queueStats.done} / ${queueStats.total} saved`}
                </strong>
                {queueStats.failed > 0 && (
                  <span className="upload-fail-pill">
                    {queueStats.failed} failed
                  </span>
                )}
              </div>

              <div className="upload-queue-actions">
                {!uploadingBatch && queueStats.failed > 0 && (
                  <button
                    type="button"
                    className="queue-action-btn"
                    onClick={handleRetryFailed}
                  >
                    Retry failed
                  </button>
                )}
                {uploadingBatch ? (
                  <button
                    type="button"
                    className="queue-action-btn is-danger"
                    onClick={handleCancelQueue}
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    className="queue-action-btn"
                    onClick={handleDismissQueue}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>

            {queueStats.total > 0 && (
              <div className="upload-overall-bar">
                <div
                  className="upload-overall-fill"
                  style={{ width: `${queueStats.overallPercent}%` }}
                />
              </div>
            )}

            {uploadWarnings && (
              <div className="upload-warnings">
                {uploadWarnings.unsupported.length > 0 && (
                  <p>
                    ⚠ Skipped {uploadWarnings.unsupported.length} unsupported file
                    {uploadWarnings.unsupported.length === 1 ? "" : "s"} (supported:
                    JPG, JPEG, PNG, WEBP, HEIC).
                  </p>
                )}
                {uploadWarnings.audioFiles.length > 0 && (
                  <p>
                    ♫ Skipped {uploadWarnings.audioFiles.length} audio file
                    {uploadWarnings.audioFiles.length === 1 ? "" : "s"} — voice
                    notes belong in the Voices tab.
                  </p>
                )}
                {uploadWarnings.duplicates.length > 0 && (
                  <p>
                    ↺ Skipped {uploadWarnings.duplicates.length} duplicate photo
                    {uploadWarnings.duplicates.length === 1 ? "" : "s"}.
                  </p>
                )}
                {uploadWarnings.oversized.length > 0 && (
                  <p>
                    ! Skipped {uploadWarnings.oversized.length} photo
                    {uploadWarnings.oversized.length === 1 ? "" : "s"} larger than
                    20 MB.
                  </p>
                )}
              </div>
            )}

            {uploadQueue.length > 0 && (
              <div className="upload-file-list">
                {uploadQueue.slice(0, 60).map((item) => (
                  <div
                    className={`upload-file-row is-${item.status}`}
                    key={item.queueId}
                  >
                    <div className="upload-file-info">
                      <span className="upload-file-name">{item.name}</span>
                      <small>
                        {formatFileSize(item.size)}
                        {item.albumName ? ` · ${item.albumName}` : ""}
                        {item.error ? ` · ${item.error}` : ""}
                      </small>
                    </div>

                    <div className="upload-file-right">
                      {item.status === "failed" && !uploadingBatch ? (
                        <button
                          type="button"
                          className="queue-retry-mini"
                          onClick={() => handleRetrySingle(item.queueId)}
                        >
                          Retry
                        </button>
                      ) : (
                        <span className="upload-file-status">
                          {item.status === "done"
                            ? "Saved ✓"
                            : item.status === "uploading"
                              ? `${item.progress}%`
                              : item.status === "failed"
                                ? "Failed"
                                : "Queued"}
                        </span>
                      )}
                      <div className="upload-mini-bar">
                        <div
                          style={{
                            width: `${item.status === "done" ? 100 : item.progress}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
                {uploadQueue.length > 60 && (
                  <p className="upload-queue-more">
                    Showing first 60 of {uploadQueue.length} files in this queue.
                  </p>
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* LOADING STATE */}
      {loadingMemories ? (
        <div className="gallery-empty">
          <div className="memories-empty-icon">♡</div>
          <h3>Opening your gallery…</h3>
          <p>Gathering every saved moment.</p>
        </div>
      ) : activeTab === "albums" && !selectedAlbum ? (
        /* ========================= ALBUMS OVERVIEW ========================= */
        <section className="albums-section">
          <div className="albums-top-bar">
            <p className="albums-subtitle">
              {albums.length === 0
                ? "Create your first album or upload a whole folder to organize it automatically."
                : `${albums.length} shared album${albums.length === 1 ? "" : "s"}`}
            </p>
            <button
              type="button"
              className="gallery-btn gallery-btn-secondary"
              onClick={() => openCreateAlbumModal()}
            >
              + New Album
            </button>
          </div>

          {filteredAlbums.length > 0 ? (
            <div className="albums-grid">
              {filteredAlbums.map((album) => {
                const stats = albumPhotoStats.get(album.id) || {
                  count: 0,
                  firstImage: null,
                };
                const rawCover = album.coverUrl || stats.firstImage;
                const coverUrl = rawCover
                  ? getCloudinaryOptimizedUrl(rawCover, { width: 640, crop: "limit" })
                  : "";

                return (
                  <motion.article
                    key={album.id}
                    className="album-card"
                    whileHover={{ y: -4 }}
                    onClick={() => setSelectedAlbumId(album.id)}
                  >
                    <div className="album-cover">
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt={album.name}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="album-cover-placeholder">
                          <span>♡</span>
                        </div>
                      )}
                      <span className="album-count-pill">
                        {stats.count} {stats.count === 1 ? "photo" : "photos"}
                      </span>
                    </div>

                    <div className="album-card-body">
                      <h3>{album.name}</h3>
                      {album.folderPath && album.folderPath !== album.name && (
                        <p className="album-folder-path">{album.folderPath}</p>
                      )}
                      {album.description && (
                        <p className="album-desc">{album.description}</p>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          ) : (
            <div className="gallery-empty">
              <div className="memories-empty-icon">🗂️</div>
              <h3>
                {normalizedSearch ? "No matching albums" : "No albums yet"}
              </h3>
              <p>
                {normalizedSearch
                  ? "Try searching a different album name."
                  : "Upload a folder from your computer to create albums automatically, or start with a classic favorite below."}
              </p>

              {!normalizedSearch && (
                <>
                  <div className="album-suggestions">
                    {EXAMPLE_ALBUMS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        className="suggestion-chip"
                        onClick={() => openCreateAlbumModal(preset)}
                      >
                        + {preset.name}
                      </button>
                    ))}
                  </div>

                  <div className="empty-actions">
                    <button
                      type="button"
                      className="gallery-btn gallery-btn-primary"
                      onClick={() => triggerFolderUpload(null)}
                    >
                      Upload Folder
                    </button>
                    <button
                      type="button"
                      className="gallery-btn gallery-btn-secondary"
                      onClick={() => openCreateAlbumModal()}
                    >
                      Create Album
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      ) : activeTab === "albums" && selectedAlbum ? (
        /* ========================= ALBUM DETAIL VIEW ========================= */
        <section className="album-detail-section">
          <div className="album-detail-header">
            <div>
              <button
                type="button"
                className="album-back-btn"
                onClick={() => setSelectedAlbumId(null)}
              >
                ← Back to Albums
              </button>
              <h2>{selectedAlbum.name}</h2>
              {selectedAlbum.folderPath &&
                selectedAlbum.folderPath !== selectedAlbum.name && (
                  <p className="album-folder-path">{selectedAlbum.folderPath}</p>
                )}
              {selectedAlbum.description && (
                <p className="album-detail-desc">{selectedAlbum.description}</p>
              )}
              <span className="album-detail-count">
                {filteredPhotos.length}{" "}
                {filteredPhotos.length === 1 ? "photo" : "photos"}
              </span>
            </div>

            <div className="album-detail-actions">
              <button
                type="button"
                className="gallery-btn gallery-btn-secondary"
                onClick={() => triggerMultiPhotoUpload(selectedAlbum)}
                disabled={uploadingBatch}
              >
                + Add Photos
              </button>
              <button
                type="button"
                className="gallery-btn gallery-btn-secondary"
                onClick={() => triggerFolderUpload(selectedAlbum)}
                disabled={uploadingBatch}
              >
                Upload Folder Here
              </button>
              <button
                type="button"
                className="gallery-btn gallery-btn-ghost"
                onClick={() => openEditAlbumModal(selectedAlbum)}
              >
                Edit Album
              </button>
              {selectedAlbum.createdByUid === user?.uid && (
                <button
                  type="button"
                  className="gallery-btn gallery-btn-danger"
                  onClick={() =>
                    setDeleteConfirmTarget({ type: "album", item: selectedAlbum })
                  }
                >
                  Delete Album
                </button>
              )}
            </div>
          </div>

          {displayedPhotos.length > 0 ? (
            <>
              <div className="gallery-grid">
                {displayedPhotos.map((memory, idx) => renderPhotoCard(memory, idx))}
              </div>
              {visibleCount < filteredPhotos.length && (
                <div className="gallery-load-more">
                  <button
                    type="button"
                    className="gallery-btn gallery-btn-secondary"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    Load more ({filteredPhotos.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="gallery-empty">
              <div className="memories-empty-icon">♡</div>
              <h3>This album is empty</h3>
              <p>Add photos or upload a folder directly into "{selectedAlbum.name}".</p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="gallery-btn gallery-btn-primary"
                  onClick={() => triggerMultiPhotoUpload(selectedAlbum)}
                >
                  Add Photos
                </button>
                <button
                  type="button"
                  className="gallery-btn gallery-btn-secondary"
                  onClick={() => triggerFolderUpload(selectedAlbum)}
                >
                  Upload Folder Here
                </button>
              </div>
            </div>
          )}
        </section>
      ) : activeTab === "voices" ? (
        /* ========================= VOICE MEMORIES TAB ========================= */
        <section className="voice-memories-section">
          <div className="voices-banner">
            <div>
              <h3>Voice Memories</h3>
              <p>
                Your saved voice notes live safely separate from photos and keep
                playing just like before.
              </p>
            </div>
            <button
              type="button"
              className="gallery-btn gallery-btn-primary"
              onClick={() => navigate("/voices")}
            >
              Open Voices Studio →
            </button>
          </div>

          {filteredVoices.length > 0 ? (
            <div className="voice-memories-list">
              {filteredVoices.map((note) => (
                <article className="voice-memory-card" key={note.id}>
                  <div className="voice-memory-head">
                    <span className="voice-memory-icon" aria-hidden="true">
                      ♫
                    </span>
                    <div>
                      <strong>{note.title || "Voice note"}</strong>
                      <small>
                        {note.authorName || "Someone"}
                        {note.duration
                          ? ` · ${formatAudioDuration(note.duration)}`
                          : ""}
                      </small>
                    </div>
                  </div>
                  <audio
                    controls
                    preload="none"
                    src={note.audioUrl}
                    className="voice-memory-audio"
                  />
                </article>
              ))}
            </div>
          ) : (
            <div className="gallery-empty">
              <div className="memories-empty-icon">♫</div>
              <h3>No voice memories yet</h3>
              <p>Record or upload a voice note in the Voices studio.</p>
              <button
                type="button"
                className="gallery-btn gallery-btn-primary"
                onClick={() => navigate("/voices")}
              >
                Go to Voices
              </button>
            </div>
          )}
        </section>
      ) : photoLayout === "timeline" && activeTab === "all" ? (
        /* ========================= TIMELINE VIEW ========================= */
        <div className="memories-timeline">
          {displayedPhotos.map((memory, index) => (
            <motion.article
              key={memory.id}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(index * 0.03, 0.3) }}
              className="timeline-item"
            >
              <div className="timeline-marker">
                <div className="timeline-dot" />
              </div>

              <div
                className="timeline-content"
                onClick={() => setActiveMemoryId(memory.id)}
              >
                <div className="timeline-content-top">
                  <p className="timeline-date">{formatDate(memory.date)}</p>
                  <span className="timeline-open">View →</span>
                </div>
                <p className="timeline-title">{memory.title}</p>
                {memory.caption && (
                  <p className="timeline-caption">{memory.caption}</p>
                )}
                <div className="timeline-author">
                  <span className="timeline-author-dot" />
                  {memory.authorName || "You"}
                  {memory.albumName ? ` · ${memory.albumName}` : ""}
                </div>
              </div>
            </motion.article>
          ))}

          {filteredPhotos.length === 0 && (
            <div className="gallery-empty">
              <div className="memories-empty-icon">♡</div>
              <h3>The story starts here</h3>
              <p>Upload photos or a folder to watch your timeline grow.</p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="gallery-btn gallery-btn-primary"
                  onClick={() => triggerFolderUpload(null)}
                >
                  Upload Folder
                </button>
                <button
                  type="button"
                  className="gallery-btn gallery-btn-secondary"
                  onClick={() => triggerMultiPhotoUpload(null)}
                >
                  Upload Photos
                </button>
              </div>
            </div>
          )}

          {visibleCount < filteredPhotos.length && (
            <div className="gallery-load-more">
              <button
                type="button"
                className="gallery-btn gallery-btn-secondary"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                Load more ({filteredPhotos.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ========================= ALL PHOTOS / FAVOURITES GRID ========================= */
        <>
          {displayedPhotos.length > 0 ? (
            <>
              <div className="gallery-grid">
                {displayedPhotos.map((memory, index) =>
                  renderPhotoCard(memory, index)
                )}
              </div>

              {visibleCount < filteredPhotos.length && (
                <div className="gallery-load-more">
                  <button
                    type="button"
                    className="gallery-btn gallery-btn-secondary"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    Load more photos ({filteredPhotos.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="gallery-empty">
              <div className="memories-empty-icon">
                {activeTab === "favorites" ? "♥" : "♡"}
              </div>
              <h3>
                {normalizedSearch
                  ? "No matching memories"
                  : activeTab === "favorites"
                    ? "No favourites yet"
                    : "Your gallery is waiting"}
              </h3>
              <p>
                {normalizedSearch
                  ? "Try a different search term or clear your filter."
                  : activeTab === "favorites"
                    ? "Tap the heart on any photo to keep it in your Favourites."
                    : "Upload a whole folder from your computer or add individual photos to start your shared collection."}
              </p>
              {!normalizedSearch && activeTab === "all" && (
                <div className="empty-actions">
                  <button
                    type="button"
                    className="gallery-btn gallery-btn-primary"
                    onClick={() => triggerFolderUpload(null)}
                  >
                    Upload Folder
                  </button>
                  <button
                    type="button"
                    className="gallery-btn gallery-btn-secondary"
                    onClick={() => triggerMultiPhotoUpload(null)}
                  >
                    Upload Photos
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* =========================================================
          FULL-SCREEN PHOTO VIEWER (LIGHTBOX)
      ========================================================= */}
      <AnimatePresence>
        {activeMemory && (
          <motion.div
            className="lightbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActiveMemoryId(null)}
          >
            <motion.div
              className="lightbox-shell"
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="lightbox-stage">
                <button
                  type="button"
                  className="lightbox-close"
                  onClick={() => setActiveMemoryId(null)}
                  aria-label="Close viewer"
                >
                  ×
                </button>

                {activeIndex > 0 && (
                  <button
                    type="button"
                    className="lightbox-nav lightbox-prev"
                    onClick={() =>
                      setActiveMemoryId(viewerList[activeIndex - 1].id)
                    }
                    aria-label="Previous photo"
                  >
                    ‹
                  </button>
                )}

                {activeMemory.imageUrl ? (
                  <img
                    src={getCloudinaryOptimizedUrl(activeMemory.imageUrl, {
                      width: 1600,
                      crop: "limit",
                    })}
                    alt={activeMemory.title || "Memory"}
                  />
                ) : (
                  <div className="lightbox-placeholder">
                    <span>{activeMemory.title?.charAt(0) || "♡"}</span>
                  </div>
                )}

                {activeIndex >= 0 && activeIndex < viewerList.length - 1 && (
                  <button
                    type="button"
                    className="lightbox-nav lightbox-next"
                    onClick={() =>
                      setActiveMemoryId(viewerList[activeIndex + 1].id)
                    }
                    aria-label="Next photo"
                  >
                    ›
                  </button>
                )}

                {viewerList.length > 1 && activeIndex >= 0 && (
                  <span className="lightbox-counter">
                    {activeIndex + 1} / {viewerList.length}
                  </span>
                )}
              </div>

              <aside className="lightbox-sidebar">
                <div className="lightbox-top-actions">
                  <button
                    type="button"
                    className={`lightbox-fav-btn ${activeMemory.isFavorite ? "is-fav" : ""}`}
                    onClick={(e) => handleToggleFavorite(activeMemory, e)}
                    disabled={favBusyId === activeMemory.id}
                  >
                    {activeMemory.isFavorite ? "♥ Favourited" : "♡ Favourite"}
                  </button>

                  {activeMemory.albumId && (
                    <button
                      type="button"
                      className="lightbox-album-link"
                      onClick={() => {
                        setActiveTab("albums");
                        setSelectedAlbumId(activeMemory.albumId);
                        setActiveMemoryId(null);
                      }}
                    >
                      {activeMemory.albumName || "Open album"}
                    </button>
                  )}
                </div>

                {editingCaption ? (
                  <form className="lightbox-edit-form" onSubmit={handleSaveCaption}>
                    <label>
                      Title
                      <input
                        type="text"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        maxLength={120}
                        required
                      />
                    </label>
                    <label>
                      Caption
                      <textarea
                        rows={3}
                        value={captionDraft}
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        maxLength={500}
                        placeholder="Write a sweet caption…"
                      />
                    </label>
                    <div className="lightbox-edit-actions">
                      <button
                        type="button"
                        className="gallery-btn gallery-btn-ghost"
                        onClick={() => setEditingCaption(false)}
                        disabled={savingCaption}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="gallery-btn gallery-btn-primary"
                        disabled={savingCaption}
                      >
                        {savingCaption ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h2>{activeMemory.title || "Sweet moment"}</h2>
                    <p className="lightbox-meta">
                      {formatDate(activeMemory.date)} ·{" "}
                      {activeMemory.authorName || "You"}
                    </p>

                    <p className="lightbox-caption">
                      {activeMemory.caption || "No caption yet."}
                    </p>

                    <button
                      type="button"
                      className="lightbox-edit-trigger"
                      onClick={() => setEditingCaption(true)}
                    >
                      Edit title / caption
                    </button>
                  </>
                )}

                {activeMemory.text && (
                  <div className="memory-modal-story">
                    <span className="memory-story-mark">“</span>
                    <p>{activeMemory.text}</p>
                  </div>
                )}

                <div className="lightbox-album-control">
                  <label htmlFor="lightbox-album-select">Album</label>
                  <select
                    id="lightbox-album-select"
                    value={activeMemory.albumId || ""}
                    onChange={(e) => handleMoveAlbum(e.target.value)}
                    disabled={moveBusy}
                  >
                    <option value="">No album</option>
                    {albums.map((album) => (
                      <option key={album.id} value={album.id}>
                        {album.name}
                      </option>
                    ))}
                  </select>

                  {activeMemory.albumId && activeMemory.imageUrl && (
                    <button
                      type="button"
                      className="lightbox-cover-btn"
                      onClick={() =>
                        handleSetAlbumCover(activeMemory.albumId, activeMemory)
                      }
                    >
                      Use as album cover
                    </button>
                  )}
                </div>

                <div className="memory-reaction-section">
                  <span className="memory-reaction-label">
                    leave a little feeling
                  </span>
                  <div className="memory-modal-reactions">
                    {REACTIONS.map((reaction) => {
                      const picked =
                        activeMemory.reactions?.[user?.uid] === reaction;
                      return (
                        <button
                          key={reaction}
                          type="button"
                          className={picked ? "is-picked" : ""}
                          disabled={Boolean(reacting)}
                          onClick={() => handleReaction(activeMemory.id, reaction)}
                        >
                          <span>{reaction}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {viewerError && (
                  <p className="memory-delete-error" role="alert">
                    {viewerError}
                  </p>
                )}

                <div className="lightbox-footer">
                  <span className="lightbox-hint">
                    Use ← → keys · Esc to close
                  </span>
                  {activeMemory.authorUid === user?.uid && (
                    <button
                      type="button"
                      className="memory-delete-btn"
                      onClick={() =>
                        setDeleteConfirmTarget({
                          type: "photo",
                          item: activeMemory,
                        })
                      }
                    >
                      Delete photo
                    </button>
                  )}
                </div>
              </aside>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =========================================================
          CREATE / EDIT ALBUM MODAL
      ========================================================= */}
      <AnimatePresence>
        {albumModalOpen && (
          <motion.div
            className="memory-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAlbumModal}
          >
            <motion.div
              className="memory-modal memory-add-modal"
              initial={{ scale: 0.95, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 16, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="memory-form-header">
                <div>
                  <p className="memory-form-eyebrow">shared albums</p>
                  <h2>{editingAlbum ? "Edit album" : "Create an album"}</h2>
                  <p>
                    {editingAlbum
                      ? "Rename or update the description for this album."
                      : "Keep special trips, birthdays, and moments together."}
                  </p>
                </div>
                <button
                  type="button"
                  className="memory-modal-close"
                  onClick={closeAlbumModal}
                  disabled={savingAlbum}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleAlbumSubmit} className="memory-form">
                <div className="memory-form-grid">
                  <label className="memory-field memory-field-full">
                    <span>Album name</span>
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Trips, Birthdays, Our Pictures"
                      value={albumForm.name}
                      onChange={(e) =>
                        setAlbumForm((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                      required
                    />
                  </label>

                  <label className="memory-field memory-field-full">
                    <span>Description (optional)</span>
                    <textarea
                      rows={3}
                      maxLength={300}
                      placeholder="A short note about these memories…"
                      value={albumForm.description}
                      onChange={(e) =>
                        setAlbumForm((prev) => ({
                          ...prev,
                          description: e.target.value,
                        }))
                      }
                    />
                  </label>
                </div>

                {albumFormError && (
                  <div className="memory-form-error" role="alert">
                    <span>!</span>
                    {albumFormError}
                  </div>
                )}

                <div className="memory-form-footer">
                  <button
                    type="button"
                    className="memory-cancel-btn"
                    onClick={closeAlbumModal}
                    disabled={savingAlbum}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="memory-submit-btn"
                    disabled={savingAlbum}
                  >
                    {savingAlbum
                      ? "Saving…"
                      : editingAlbum
                        ? "Save changes"
                        : "Create album"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =========================================================
          ADD RICH MEMORY MODAL (ORIGINAL FEATURE PRESERVED)
      ========================================================= */}
      <AnimatePresence>
        {addModalOpen && (
          <motion.div
            className="memory-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAddMemory}
          >
            <motion.div
              className="memory-modal memory-add-modal"
              initial={{ scale: 0.94, y: 18, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 18, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="memory-form-header">
                <div>
                  <p className="memory-form-eyebrow">save a moment</p>
                  <h2>Add to our story</h2>
                  <p>Give this little moment a place to stay.</p>
                </div>

                <button
                  type="button"
                  className="memory-modal-close"
                  onClick={closeAddMemory}
                  disabled={saving}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleAddMemorySubmit} className="memory-form">
                <div className="memory-form-grid">
                  <label className="memory-field memory-field-full">
                    <span>Title</span>
                    <input
                      type="text"
                      placeholder="The day we..."
                      value={form.title}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      required
                    />
                  </label>

                  <label className="memory-field">
                    <span>Date</span>
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          date: e.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="memory-field">
                    <span>Album (optional)</span>
                    <select
                      value={form.albumId}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          albumId: e.target.value,
                        }))
                      }
                    >
                      <option value="">No album</option>
                      {albums.map((album) => (
                        <option key={album.id} value={album.id}>
                          {album.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="memory-field memory-field-full">
                    <span>Caption</span>
                    <input
                      type="text"
                      placeholder="A tiny reminder..."
                      value={form.caption}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          caption: e.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="memory-field memory-field-full">
                    <span>The story</span>
                    <textarea
                      placeholder="Tell us what made this moment special..."
                      rows={4}
                      value={form.text}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          text: e.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="memory-upload-field memory-field-full">
                    <span className="memory-upload-label">Photo</span>
                    <div className="memory-upload-box">
                      <input
                        type="file"
                        accept="image/*,.heic,.heif"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          setFormError("");
                          setForm((prev) => ({ ...prev, file }));
                        }}
                        disabled={saving}
                      />
                      <div className="memory-upload-icon">↑</div>
                      <strong>
                        {form.file ? "Photo selected" : "Choose a photo"}
                      </strong>
                      <small>
                        {form.file
                          ? `${form.file.name} (${formatFileSize(form.file.size)})`
                          : "JPG, JPEG, PNG, WEBP, HEIC · optimized automatically"}
                      </small>
                    </div>
                  </label>
                </div>

                {formError && (
                  <div className="memory-form-error" role="alert">
                    <span>!</span>
                    {formError}
                  </div>
                )}

                <div className="memory-form-footer">
                  <button
                    type="button"
                    className="memory-cancel-btn"
                    onClick={closeAddMemory}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="memory-submit-btn"
                    disabled={saving}
                  >
                    {saving ? "Saving…" : "Save memory →"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =========================================================
          DELETE CONFIRMATION MODAL
      ========================================================= */}
      <AnimatePresence>
        {deleteConfirmTarget && (
          <motion.div
            className="memory-modal-backdrop memory-confirm-layer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deleting && setDeleteConfirmTarget(null)}
          >
            <motion.div
              className="memory-confirm-dialog"
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="confirm-icon">♡</span>
              <h3>
                {deleteConfirmTarget.type === "album"
                  ? "Remove this album?"
                  : "Delete this photo?"}
              </h3>
              <p>
                {deleteConfirmTarget.type === "album"
                  ? `"${deleteConfirmTarget.item.name}" will be removed. All photos inside will stay safe in All Photos.`
                  : "This will permanently remove this memory from your shared gallery."}
              </p>
              <div className="confirm-dialog-actions">
                <button
                  type="button"
                  className="gallery-btn gallery-btn-ghost"
                  onClick={() => setDeleteConfirmTarget(null)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="gallery-btn gallery-btn-danger"
                  onClick={executeConfirmedDelete}
                  disabled={deleting}
                >
                  {deleting ? "Deleting…" : "Yes, delete"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
