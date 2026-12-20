/* =========================================================================
   DATA LAYER — Firebase is the source of truth.

   Architecture:
   User action -> Firestore write -> onSnapshot -> UI update.

   Cloudinary:
   - Memory images:  image/upload
   - Memory videos:  video/upload
   - Voice notes:    video/upload

   No localStorage. No React hooks in this file.
   ========================================================================= */

import { db } from "./firebase";
import {
  MAX_UPLOAD_IMAGE_BYTES,
  MAX_RAW_IMAGE_BYTES,
  MAX_RAW_VIDEO_BYTES,
  MAX_UPLOAD_VIDEO_BYTES,
  isSupportedImageFile,
  isSupportedVideoFile,
  compressImageIfNeeded,
  normalizeAlbumKey,
} from "./galleryUtils";

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  deleteField,
  increment,
  runTransaction,
} from "firebase/firestore";

/* =========================================================================
   DATE HELPERS
   ========================================================================= */

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* =========================================================================
   FIRESTORE HELPERS
   ========================================================================= */

const sp = (spaceId, ...path) =>
  collection(db, "spaces", spaceId, ...path);

const spDoc = (spaceId, colName, id) =>
  doc(db, "spaces", spaceId, colName, id);

function listenSafely(target, cb, label = "unknown", onError = null) {
  return onSnapshot(
    target,
    (snap) => cb(snap),
    (error) => {
      console.error(`[Firebase listener] ${label}`, error);

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("firebase-listener-error", {
            detail: { label, error },
          })
        );
      }

      if (typeof onError === "function") {
        onError(error);
      }
    }
  );
}

/* =========================================================================
   TASKS
   ========================================================================= */

export function listenTasks(spaceId, cb) {
  return listenSafely(
    sp(spaceId, "tasks"),
    (snap) => {
      const tasks = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));

      tasks.sort((a, b) => {
        const aTime =
          a.createdAt?.toMillis?.() ??
          (a.createdAt?.seconds || 0) * 1000;

        const bTime =
          b.createdAt?.toMillis?.() ??
          (b.createdAt?.seconds || 0) * 1000;

        return aTime - bTime;
      });

      cb(tasks);
    },
    "tasks"
  );
}

export async function addTask(
  spaceId,
  uid,
  { title, category, visibility = "private" }
) {
  return addDoc(sp(spaceId, "tasks"), {
    title,
    category,
    visibility,
    ownerUid: uid,
    repeat: true,
    active: true,
    createdAt: serverTimestamp(),
  });
}

export async function renameTask(spaceId, taskId, title) {
  const cleanTitle = (title || "").trim();

  if (!cleanTitle) {
    throw new Error("Task title cannot be empty.");
  }

  return updateDoc(spDoc(spaceId, "tasks", taskId), {
    title: cleanTitle,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTask(spaceId, taskId) {
  return deleteDoc(spDoc(spaceId, "tasks", taskId));
}

/* =========================================================================
   ROUTINES
   ========================================================================= */

export function listenRoutines(spaceId, cb) {
  return listenSafely(
    query(sp(spaceId, "routines"), orderBy("createdAt", "asc")),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "routines"
  );
}

export async function addRoutine(spaceId, uid, { name, icon, items }) {
  return addDoc(sp(spaceId, "routines"), {
    name,
    icon,
    items,
    ownerUid: uid,
    createdAt: serverTimestamp(),
  });
}

export async function updateRoutine(spaceId, routineId, patch) {
  return updateDoc(spDoc(spaceId, "routines", routineId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRoutine(spaceId, routineId) {
  return deleteDoc(spDoc(spaceId, "routines", routineId));
}

/* =========================================================================
   HABITS
   ========================================================================= */

export function listenHabits(spaceId, cb) {
  return listenSafely(
    query(sp(spaceId, "habits"), orderBy("createdAt", "asc")),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "habits"
  );
}

export async function addHabit(spaceId, uid, { name, icon }) {
  return addDoc(sp(spaceId, "habits"), {
    name,
    icon,
    ownerUid: uid,
    completions: {},
    bestStreak: 0,
    createdAt: serverTimestamp(),
  });
}

export async function deleteHabit(spaceId, habitId) {
  return deleteDoc(spDoc(spaceId, "habits", habitId));
}

export async function setHabitCompletion(
  spaceId,
  habitId,
  dateStr,
  done,
  bestStreak
) {
  const patch = {
    [`completions.${dateStr}`]: done ? true : deleteField(),
  };

  if (typeof bestStreak === "number") {
    patch.bestStreak = bestStreak;
  }

  return updateDoc(spDoc(spaceId, "habits", habitId), patch);
}

/* =========================================================================
   GOALS
   ========================================================================= */

export function listenGoals(spaceId, cb) {
  return listenSafely(
    query(sp(spaceId, "goals"), orderBy("createdAt", "desc")),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "goals"
  );
}

export async function addGoal(
  spaceId,
  uid,
  displayName,
  { title, description, targetDate, isWeeklyChecklist }
) {
  return addDoc(sp(spaceId, "goals"), {
    title,
    description: description || "",
    progress: 0,
    targetDate: targetDate || null,
    isWeeklyChecklist: !!isWeeklyChecklist,
    createdByUid: uid,
    createdByName: displayName,
    createdAt: serverTimestamp(),
  });
}

export async function updateGoalProgress(spaceId, goalId, progress) {
  return updateDoc(spDoc(spaceId, "goals", goalId), {
    progress,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteGoal(spaceId, goalId) {
  return deleteDoc(spDoc(spaceId, "goals", goalId));
}

/* =========================================================================
   CLOUDINARY CONFIGURATION
   ========================================================================= */

const CLOUDINARY_CLOUD_NAME = "wibfjrdf";
const CLOUDINARY_UPLOAD_PRESET = "zzde2soi";

const MAX_MEMORY_IMAGE_SIZE = MAX_UPLOAD_IMAGE_BYTES; // 10 MB after compression
const MAX_MEMORY_VIDEO_SIZE = MAX_UPLOAD_VIDEO_BYTES; // 100 MB
const MAX_VOICE_SIZE = 25 * 1024 * 1024; // 25 MB

/* =========================================================================
   CLOUDINARY UPLOAD (IMAGE OR VIDEO)
   - Images:  /image/upload (with optional client-side compression)
   - Videos:  /video/upload (no compression)
   - Real XHR upload progress when available
   ========================================================================= */

async function uploadToCloudinary(file, options = {}) {
  const { onProgress = null, skipCompression = false } = options || {};

  if (!file) {
    return {
      url: null,
      publicId: null,
      mediaType: null,
      width: null,
      height: null,
      duration: null,
      bytes: 0,
    };
  }

  const isVideo = isSupportedVideoFile(file);
  const isImage = isSupportedImageFile(file);

  if (!isVideo && !isImage) {
    throw new Error(
      "Please select a supported image (JPG, PNG, WEBP, HEIC) or video (MP4, WEBM, MOV)."
    );
  }

  if (isVideo && file.size > MAX_RAW_VIDEO_BYTES) {
    throw new Error("Video must be smaller than 100 MB.");
  }

  if (isImage && file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error("Image must be smaller than 20 MB before compression.");
  }

  let fileToUpload = file;
  let width = null;
  let height = null;

  // Only compress images — never videos.
  if (isImage && !skipCompression) {
    const processed = await compressImageIfNeeded(file);
    fileToUpload = processed.file;
    width = processed.width;
    height = processed.height;
  }

  if (isImage && fileToUpload.size > MAX_MEMORY_IMAGE_SIZE) {
    throw new Error(
      "Image is still larger than 10 MB after optimization. Please choose a smaller image."
    );
  }

  if (isVideo && fileToUpload.size > MAX_MEMORY_VIDEO_SIZE) {
    throw new Error("Video is too large. Please choose a video under 100 MB.");
  }

  const formData = new FormData();
  formData.append("file", fileToUpload);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

  const resourceType = isVideo ? "video" : "image";
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`;

  let data = {};

  if (typeof XMLHttpRequest !== "undefined" && typeof onProgress === "function") {
    data = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(
            99,
            Math.round((event.loaded / event.total) * 100)
          );
          onProgress(percent);
        }
      };

      xhr.onload = () => {
        let parsed = {};
        try {
          parsed = JSON.parse(xhr.responseText || "{}");
        } catch {
          reject(new Error("Invalid upload response."));
          return;
        }

        if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
          onProgress(100);
          resolve(parsed);
          return;
        }

        console.error("[Cloudinary] Upload failed:", parsed);
        reject(new Error(parsed?.error?.message || "Upload failed."));
      };

      xhr.onerror = () => {
        reject(new Error("Could not connect to the upload service."));
      };

      xhr.send(formData);
    });
  } else {
    let response;

    try {
      response = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });
    } catch (error) {
      console.error("[Cloudinary] Network error:", error);
      throw new Error("Could not connect to the upload service.");
    }

    try {
      data = await response.json();
    } catch {
      throw new Error("Invalid upload response.");
    }

    if (!response.ok || !data.secure_url) {
      console.error("[Cloudinary] Upload failed:", data);
      throw new Error(data?.error?.message || "Upload failed.");
    }
  }

  return {
    url: data.secure_url,
    publicId: data.public_id || null,
    mediaType: isVideo ? "video" : "image",
    width: Number(data.width) || width || null,
    height: Number(data.height) || height || null,
    duration: data.duration ? Number(data.duration) : null,
    bytes: Number(data.bytes) || fileToUpload.size || 0,
  };
}

/* =========================================================================
   SHARED SPACE MEMBER HELPERS
   ========================================================================= */

async function getOtherSpaceMemberUid(spaceId, uid) {
  if (!spaceId || !uid) {
    throw new Error("Missing space or user information.");
  }

  const snap = await getDoc(doc(db, "spaces", spaceId));

  if (!snap.exists()) {
    throw new Error("Shared space does not exist.");
  }

  const memberUids = snap.data()?.memberUids;

  if (!Array.isArray(memberUids)) {
    throw new Error("Space member list is missing or invalid.");
  }

  if (!memberUids.includes(uid)) {
    throw new Error("Your account is not a member of this space.");
  }

  return memberUids.find((memberUid) => memberUid !== uid) || null;
}

/* =========================================================================
   NOTIFICATIONS
   ========================================================================= */

async function createNoteNotification(
  spaceId,
  fromUid,
  fromName,
  noteId,
  type
) {
  const targetUid = await getOtherSpaceMemberUid(spaceId, fromUid);

  if (!targetUid) return null;

  const titles = {
    voice_note: "New voice note",
    note: "New note",
    memory: "New memory",
  };

  const messages = {
    voice_note: `${fromName || "Your partner"} sent a voice note.`,
    note: `${fromName || "Your partner"} left you a new note.`,
    memory: `${fromName || "Your partner"} added a new memory.`,
  };

  return addDoc(sp(spaceId, "notifications"), {
    type,
    title: titles[type] || "New notification",
    message:
      messages[type] ||
      `${fromName || "Your partner"} added something new.`,
    fromUid,
    fromName: fromName || "Someone",
    targetUid,
    noteId,
    read: false,
    createdAt: serverTimestamp(),
  });
}

export function listenNotifications(spaceId, uid, cb, onError = null) {
  if (!spaceId || !uid) {
    cb([]);
    return () => {};
  }

  return listenSafely(
    query(sp(spaceId, "notifications"), where("targetUid", "==", uid)),
    (snap) => {
      const notifications = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const aTime =
            a.createdAt?.toMillis?.() ??
            (a.createdAt?.seconds || 0) * 1000;

          const bTime =
            b.createdAt?.toMillis?.() ??
            (b.createdAt?.seconds || 0) * 1000;

          return bTime - aTime;
        });

      cb(notifications);
    },
    "notifications",
    onError
  );
}

export async function markNotificationRead(spaceId, notificationId) {
  return updateDoc(spDoc(spaceId, "notifications", notificationId), {
    read: true,
    readAt: serverTimestamp(),
  });
}

/* =========================================================================
   CLOUDINARY VOICE UPLOAD
   ========================================================================= */

async function uploadAudioToCloudinary(file) {
  if (!file) {
    throw new Error("No voice recording was found.");
  }

  if (!file.size) {
    throw new Error("The selected audio file is empty.");
  }

  if (file.size > MAX_VOICE_SIZE) {
    throw new Error("Voice note must be smaller than 25 MB.");
  }

  const formData = new FormData();

  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

  let response;

  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/video/upload`,
      {
        method: "POST",
        body: formData,
      }
    );
  } catch (error) {
    console.error("[Cloudinary] Voice network error:", error);
    throw new Error(
      "Could not upload your voice note. Check your internet connection."
    );
  }

  let result = {};

  try {
    result = await response.json();
  } catch {
    throw new Error("Cloudinary returned an invalid audio response.");
  }

  if (!response.ok || !result.secure_url) {
    console.error("[Cloudinary] Voice upload failed:", result);
    throw new Error(
      result?.error?.message || "Voice note upload failed."
    );
  }

  return {
    url: result.secure_url,
    publicId: result.public_id || null,
    duration: Number(result.duration) || 0,
    format: result.format || file.type || "audio/webm",
  };
}

/* =========================================================================
   ADD VOICE NOTE
   - Validates membership before uploading
   - Uses addDoc (safer than setDoc + custom id with listeners)
   ========================================================================= */

export async function addVoiceNote(
  spaceId,
  uid,
  displayName,
  { file, duration = 0, title = "" } = {}
) {
  if (!spaceId || !uid) {
    throw new Error("Missing space or user information.");
  }

  if (!file) {
    throw new Error("Please select or record an audio file first.");
  }

  // Validate membership before hitting Cloudinary (saves bandwidth).
  await getOtherSpaceMemberUid(spaceId, uid).catch(async (error) => {
    const snap = await getDoc(doc(db, "spaces", spaceId));
    const members = snap.exists() ? snap.data()?.memberUids : [];
    if (!Array.isArray(members) || !members.includes(uid)) {
      throw error;
    }
  });

  const uploaded = await uploadAudioToCloudinary(file);

  const fileTitle = file.name
    ? file.name.replace(/\.[^/.]+$/, "")
    : "Voice note";

  const cleanTitle =
    String(title || fileTitle).trim().slice(0, 80) || "Voice note";

  let noteId;

  try {
    const noteRef = await addDoc(sp(spaceId, "notes"), {
      type: "voice",
      text: "",
      title: cleanTitle,
      authorUid: uid,
      authorName: displayName || "You",
      audioUrl: uploaded.url,
      audioPublicId: uploaded.publicId,
      duration: Number(duration) || uploaded.duration || 0,
      createdAt: serverTimestamp(),
    });

    noteId = noteRef.id;
  } catch (error) {
    console.error("[Voices] Firestore save failed:", error);
    throw new Error(
      "Audio uploaded, but Firebase could not save the voice note. Check your Firestore permissions and space membership."
    );
  }

  try {
    await createNoteNotification(spaceId, uid, displayName, noteId, "voice_note");
  } catch (error) {
    console.error("[Notifications] Voice notification failed:", error);
  }

  return noteId;
}

/* =========================================================================
   ALBUMS (SHARED PHOTO / VIDEO FOLDERS)
   ========================================================================= */

export function listenAlbums(spaceId, cb, onError = null) {
  if (!spaceId) {
    cb([]);
    return () => {};
  }

  return listenSafely(
    sp(spaceId, "albums"),
    (snap) => {
      const albums = snap.docs
        .map((d) => ({
          id: d.id,
          ...d.data(),
        }))
        .sort((a, b) => {
          const aTime =
            a.createdAt?.toMillis?.() ??
            (a.createdAt?.seconds || 0) * 1000;
          const bTime =
            b.createdAt?.toMillis?.() ??
            (b.createdAt?.seconds || 0) * 1000;
          return bTime - aTime;
        });

      cb(albums);
    },
    "albums",
    onError
  );
}

export async function createAlbum(
  spaceId,
  uid,
  displayName,
  {
    name,
    description = "",
    folderPath = "",
    parentPath = "",
    coverUrl = null,
    coverMemoryId = null,
  } = {}
) {
  const cleanName = String(name || "").trim().slice(0, 100);

  if (!spaceId || !uid) {
    throw new Error("Missing space or user information.");
  }

  if (!cleanName) {
    throw new Error("Please enter an album name.");
  }

  const cleanDescription = String(description || "").trim().slice(0, 300);
  const cleanFolderPath = String(folderPath || cleanName).trim().slice(0, 200);
  const cleanParentPath = String(parentPath || "").trim().slice(0, 200);

  const albumRef = doc(sp(spaceId, "albums"));
  await setDoc(albumRef, {
    name: cleanName,
    description: cleanDescription,
    folderPath: cleanFolderPath,
    folderKey: normalizeAlbumKey(cleanFolderPath),
    parentPath: cleanParentPath,
    coverUrl: coverUrl || null,
    coverMemoryId: coverMemoryId || null,
    createdByUid: uid,
    createdByName: displayName || "You",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: albumRef.id,
    name: cleanName,
    description: cleanDescription,
    folderPath: cleanFolderPath,
    folderKey: normalizeAlbumKey(cleanFolderPath),
    parentPath: cleanParentPath,
    coverUrl: coverUrl || null,
    coverMemoryId: coverMemoryId || null,
  };
}

export async function updateAlbum(spaceId, albumId, patch = {}) {
  if (!spaceId || !albumId) {
    throw new Error("Missing album information.");
  }

  const safePatch = { updatedAt: serverTimestamp() };

  if (patch.name !== undefined) {
    const cleanName = String(patch.name || "").trim().slice(0, 100);
    if (!cleanName) throw new Error("Album name cannot be empty.");
    safePatch.name = cleanName;
  }

  if (patch.description !== undefined) {
    safePatch.description = String(patch.description || "").trim().slice(0, 300);
  }

  if (patch.coverUrl !== undefined) {
    safePatch.coverUrl = patch.coverUrl || null;
  }

  if (patch.coverMemoryId !== undefined) {
    safePatch.coverMemoryId = patch.coverMemoryId || null;
  }

  if (patch.folderPath !== undefined) {
    const cleanPath = String(patch.folderPath || "").trim().slice(0, 200);
    safePatch.folderPath = cleanPath;
    safePatch.folderKey = normalizeAlbumKey(cleanPath);
  }

  return updateDoc(spDoc(spaceId, "albums", albumId), safePatch);
}

export async function deleteAlbum(spaceId, albumId, uid) {
  if (!spaceId || !albumId || !uid) {
    throw new Error("Missing album or user information.");
  }

  const albumRef = spDoc(spaceId, "albums", albumId);
  const snap = await getDoc(albumRef);

  if (!snap.exists()) {
    throw new Error("This album no longer exists.");
  }

  if (snap.data()?.createdByUid && snap.data().createdByUid !== uid) {
    throw new Error("Only the person who created this album can delete it.");
  }

  await deleteDoc(albumRef);
  return true;
}

/* =========================================================================
   LISTEN MEMORIES (photos + videos + notes)
   ========================================================================= */

export function listenMemories(spaceId, cb, onError = null) {
  if (!spaceId) {
    cb([]);
    return () => {};
  }

  return listenSafely(
    sp(spaceId, "memories"),
    (snap) => {
      const memories = snap.docs
        .map((d) => ({
          id: d.id,
          _pending: d.metadata?.hasPendingWrites === true,
          ...d.data(),
        }))
        .sort((a, b) => {
          const aTime =
            a.createdAt?.toMillis?.() ??
            (a.createdAt?.seconds || 0) * 1000 ??
            0;
          const bTime =
            b.createdAt?.toMillis?.() ??
            (b.createdAt?.seconds || 0) * 1000 ??
            0;
          const aScore =
            aTime ||
            (a._pending
              ? Number.MAX_SAFE_INTEGER
              : Date.parse(`${a.date || ""}T00:00:00`) || 0);
          const bScore =
            bTime ||
            (b._pending
              ? Number.MAX_SAFE_INTEGER
              : Date.parse(`${b.date || ""}T00:00:00`) || 0);
          return bScore - aScore;
        })
        .map(({ _pending, ...rest }) => rest);

      cb(memories);
    },
    "memories",
    onError
  );
}

/* =========================================================================
   ADD MEMORY (image OR video)
   ========================================================================= */

export async function addMemory(
  spaceId,
  uid,
  displayName,
  {
    title,
    date,
    text = "",
    caption = "",
    file = null,
    albumId = null,
    albumName = null,
    albumPath = null,
    fileFingerprint = null,
    originalName = null,
    isFavorite = false,
    onProgress = null,
    skipNotification = false,
    skipCompression = false,
  }
) {
  const cleanTitle = (title || "").trim().slice(0, 120);
  const cleanText = (text || "").trim();
  const cleanCaption = (caption || "").trim().slice(0, 500);

  if (!spaceId || !uid) {
    throw new Error("Missing space or user information.");
  }

  if (!cleanTitle) {
    throw new Error("Please enter a memory title.");
  }

  if (!date) {
    throw new Error("Please select a date.");
  }

  let imageUrl = null;
  let storagePath = null;
  let width = null;
  let height = null;
  let fileSize = 0;
  let mediaType = "note";
  let videoDuration = null;

  if (file) {
    const uploaded = await uploadToCloudinary(file, {
      onProgress,
      skipCompression,
    });

    imageUrl = uploaded.url;
    storagePath = uploaded.publicId;
    width = uploaded.width;
    height = uploaded.height;
    fileSize = uploaded.bytes;

    if (uploaded.mediaType === "video") {
      mediaType = "video";
      videoDuration = uploaded.duration;
    } else {
      mediaType = "photo";
    }
  }

  const memRef = doc(sp(spaceId, "memories"));

  const payload = {
    title: cleanTitle,
    date,
    text: cleanText,
    caption: cleanCaption,
    imageUrl,
    storagePath,
    mediaType,
    authorUid: uid,
    authorName: displayName || "You",
    reactions: {},
    isFavorite: Boolean(isFavorite),
    createdAt: serverTimestamp(),
  };

  if (albumId) payload.albumId = albumId;
  if (albumName) payload.albumName = albumName;
  if (albumPath) payload.albumPath = albumPath;
  if (fileFingerprint) payload.fileFingerprint = fileFingerprint;
  if (originalName) payload.originalName = originalName;
  if (width) payload.width = width;
  if (height) payload.height = height;
  if (fileSize) payload.fileSize = fileSize;
  if (videoDuration) payload.videoDuration = videoDuration;

  await setDoc(memRef, payload);

  if (!skipNotification) {
    try {
      await createNoteNotification(
        spaceId,
        uid,
        displayName,
        memRef.id,
        "memory"
      );
    } catch (error) {
      console.error("[Notifications] Memory notification failed:", error);
    }
  }

  return {
    id: memRef.id,
    imageUrl,
    storagePath,
    width,
    height,
    fileSize,
    mediaType,
    videoDuration,
  };
}

/* =========================================================================
   UPDATE MEMORY CAPTION / FAVORITE / ALBUM
   ========================================================================= */

export async function updateMemoryCaption(
  spaceId,
  memoryId,
  { caption, title } = {}
) {
  if (!spaceId || !memoryId) {
    throw new Error("Missing memory information.");
  }

  const patch = { updatedAt: serverTimestamp() };

  if (caption !== undefined) {
    patch.caption = String(caption || "").trim().slice(0, 500);
  }

  if (title !== undefined) {
    const cleanTitle = String(title || "").trim().slice(0, 120);
    if (!cleanTitle) throw new Error("Title cannot be empty.");
    patch.title = cleanTitle;
  }

  return updateDoc(spDoc(spaceId, "memories", memoryId), patch);
}

export async function toggleMemoryFavorite(
  spaceId,
  memoryId,
  uid,
  nextValue
) {
  if (!spaceId || !memoryId || !uid) {
    throw new Error("Missing memory or user information.");
  }

  return updateDoc(spDoc(spaceId, "memories", memoryId), {
    isFavorite: Boolean(nextValue),
    favoritedByUid: nextValue ? uid : null,
    updatedAt: serverTimestamp(),
  });
}

export async function moveMemoryToAlbum(spaceId, memoryId, album = null) {
  if (!spaceId || !memoryId) {
    throw new Error("Missing memory information.");
  }

  return updateDoc(spDoc(spaceId, "memories", memoryId), {
    albumId: album?.id || null,
    albumName: album?.name || null,
    albumPath: album?.folderPath || album?.name || null,
    updatedAt: serverTimestamp(),
  });
}

/* =========================================================================
   DELETE MEMORY
   ========================================================================= */

export async function deleteMemory(spaceId, memory, uid) {
  if (!memory?.id) {
    throw new Error("Memory could not be found.");
  }

  if (!uid) {
    throw new Error("User authentication is required.");
  }

  if (memory.authorUid !== uid) {
    throw new Error("You can only delete memories created by you.");
  }

  await deleteDoc(spDoc(spaceId, "memories", memory.id));
  return true;
}

/* =========================================================================
   MEMORY REACTIONS
   ========================================================================= */

export async function setMemoryReaction(spaceId, memoryId, uid, emoji) {
  if (!spaceId || !memoryId || !uid || !emoji) {
    throw new Error("Invalid memory reaction.");
  }

  const memoryRef = spDoc(spaceId, "memories", memoryId);

  return runTransaction(db, async (transaction) => {
    const memorySnap = await transaction.get(memoryRef);

    if (!memorySnap.exists()) {
      throw new Error("This memory no longer exists.");
    }

    const currentReactions = memorySnap.data()?.reactions || {};
    const reactions = { ...currentReactions };

    if (reactions[uid] === emoji) delete reactions[uid];
    else reactions[uid] = emoji;

    transaction.update(memoryRef, { reactions });
  });
}

/* =========================================================================
   DAILY CONNECTIONS
   ========================================================================= */

export function listenDailyConnection(spaceId, dateStr, cb) {
  return listenSafely(
    sp(spaceId, "dailyConnections", dateStr, "entries"),
    (snap) => {
      cb(
        snap.docs.map((d) => ({
          uid: d.id,
          ...d.data(),
        }))
      );
    },
    "dailyConnections"
  );
}

export async function setMyDailyConnection(
  spaceId,
  dateStr,
  uid,
  displayName,
  { type, text }
) {
  if (!spaceId || !dateStr || !uid) {
    throw new Error("Missing daily connection information.");
  }

  const entryRef = doc(
    db,
    "spaces",
    spaceId,
    "dailyConnections",
    dateStr,
    "entries",
    uid
  );

  return setDoc(
    entryRef,
    {
      type,
      text,
      uid,
      displayName: displayName || "You",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function listenRecentDailyConnections(spaceId, days, cb) {
  return listenDailyConnection(spaceId, todayKey(), cb);
}

export async function getDayConnectionEntries(spaceId, dateStr) {
  const snap = await getDocs(
    sp(spaceId, "dailyConnections", dateStr, "entries")
  );

  return snap.docs.map((d) => ({
    uid: d.id,
    ...d.data(),
  }));
}

export async function reactToDailyConnection(
  spaceId,
  dateStr,
  entryUid,
  reactorUid,
  emoji
) {
  const entryRef = doc(
    db,
    "spaces",
    spaceId,
    "dailyConnections",
    dateStr,
    "entries",
    entryUid
  );

  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(entryRef);

    if (!snap.exists()) {
      throw new Error("Daily connection no longer exists.");
    }

    const current = snap.data()?.reactions || {};

    if (current[reactorUid] === emoji) {
      transaction.update(entryRef, {
        [`reactions.${reactorUid}`]: deleteField(),
      });
    } else {
      transaction.update(entryRef, {
        [`reactions.${reactorUid}`]: emoji,
      });
    }
  });
}

/* =========================================================================
   TEXT NOTES
   ========================================================================= */

export function listenNotes(spaceId, cb, onError = null) {
  if (!spaceId) {
    cb([]);
    return () => {};
  }

  return listenSafely(
    sp(spaceId, "notes"),
    (snap) => {
      const notes = snap.docs
        .map((d) => ({
          id: d.id,
          _pending: d.metadata?.hasPendingWrites === true,
          ...d.data(),
        }))
        .sort((a, b) => {
          const aTime =
            a.createdAt?.toMillis?.() ??
            (a.createdAt?.seconds || 0) * 1000 ??
            0;
          const bTime =
            b.createdAt?.toMillis?.() ??
            (b.createdAt?.seconds || 0) * 1000 ??
            0;
          const aScore = aTime || (a._pending ? Number.MAX_SAFE_INTEGER : 0);
          const bScore = bTime || (b._pending ? Number.MAX_SAFE_INTEGER : 0);
          return bScore - aScore;
        })
        .map(({ _pending, ...rest }) => rest);

      cb(notes);
    },
    "notes",
    onError
  );
}

export async function addNote(spaceId, uid, displayName, text) {
  const cleanText = (text || "").trim();

  if (!spaceId || !uid) {
    throw new Error("Missing space or user information.");
  }

  if (!cleanText) {
    throw new Error("Note cannot be empty.");
  }

  const noteRef = doc(sp(spaceId, "notes"));

  await setDoc(noteRef, {
    type: "text",
    text: cleanText,
    authorUid: uid,
    authorName: displayName || "You",
    createdAt: serverTimestamp(),
  });

  try {
    await createNoteNotification(
      spaceId,
      uid,
      displayName,
      noteRef.id,
      "note"
    );
  } catch (error) {
    console.error("[Notifications] Note notification failed:", error);
  }

  return noteRef.id;
}

export async function deleteNote(spaceId, noteId) {
  return deleteDoc(spDoc(spaceId, "notes", noteId));
}

export async function renameVoiceNote(spaceId, noteId, uid, title) {
  if (!spaceId || !noteId || !uid) {
    throw new Error("Missing space, note, or user information.");
  }

  const cleanTitle = String(title || "").trim().slice(0, 80);

  if (!cleanTitle) {
    throw new Error("A voice note title cannot be empty.");
  }

  const noteRef = spDoc(spaceId, "notes", noteId);
  const snap = await getDoc(noteRef);

  if (!snap.exists()) {
    throw new Error("This voice note no longer exists.");
  }

  if (snap.data()?.authorUid !== uid) {
    throw new Error("You can only rename notes you created.");
  }

  await updateDoc(noteRef, {
    title: cleanTitle,
    updatedAt: serverTimestamp(),
  });

  return true;
}

/* =========================================================================
   DAY PROGRESS
   ========================================================================= */

function progressDocRef(spaceId, dateStr, uid) {
  return doc(db, "spaces", spaceId, "days", dateStr, "progress", uid);
}

export function listenDay(spaceId, dateStr, cb) {
  return listenSafely(
    collection(db, "spaces", spaceId, "days", dateStr, "progress"),
    (snap) => {
      const users = {};
      snap.docs.forEach((d) => {
        users[d.id] = d.data();
      });
      cb({ id: dateStr, users });
    },
    "dayProgress"
  );
}

export async function getDay(spaceId, dateStr) {
  const snap = await getDocs(
    collection(db, "spaces", spaceId, "days", dateStr, "progress")
  );
  const users = {};
  snap.docs.forEach((d) => {
    users[d.id] = d.data();
  });
  return { id: dateStr, users };
}

async function patchDayUser(spaceId, dateStr, uid, patch) {
  const ref = progressDocRef(spaceId, dateStr, uid);
  return setDoc(
    ref,
    {
      spaceId,
      date: dateStr,
      uid,
      ...patch,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function setTaskCompletion(
  spaceId,
  dateStr,
  uid,
  taskId,
  done
) {
  const ref = progressDocRef(spaceId, dateStr, uid);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? snap.data() : {};
    const completions = { ...(current.taskCompletions || {}) };

    if (done) completions[taskId] = true;
    else delete completions[taskId];

    tx.set(
      ref,
      {
        spaceId,
        date: dateStr,
        uid,
        taskCompletions: completions,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  });
}

export async function setRoutineItemCompletion(
  spaceId,
  dateStr,
  uid,
  routineId,
  itemIdx,
  done
) {
  const ref = progressDocRef(spaceId, dateStr, uid);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? snap.data() : {};
    const routineCompletions = JSON.parse(
      JSON.stringify(current.routineCompletions || {})
    );

    if (!routineCompletions[routineId]) {
      routineCompletions[routineId] = {};
    }

    if (done) {
      routineCompletions[routineId][itemIdx] = true;
    } else {
      delete routineCompletions[routineId][itemIdx];
      if (!Object.keys(routineCompletions[routineId]).length) {
        delete routineCompletions[routineId];
      }
    }

    tx.set(
      ref,
      {
        spaceId,
        date: dateStr,
        uid,
        routineCompletions,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  });
}

export async function saveTodayFocus(spaceId, dateStr, uid, text) {
  return patchDayUser(spaceId, dateStr, uid, { focus: text });
}

export async function saveMood(spaceId, dateStr, uid, emoji) {
  return Promise.resolve();
}

export async function saveNightCheckin(spaceId, dateStr, uid, data) {
  return patchDayUser(spaceId, dateStr, uid, { nightCheckin: data });
}

export async function finalizeDay(spaceId, dateStr, uid) {
  return patchDayUser(spaceId, dateStr, uid, {
    finalized: true,
    finalizedAt: Date.now(),
  });
}

export async function computeAndFinalizeDaySnapshot(
  spaceId,
  dateStr,
  uid,
  { tasks, routines, habits, goals, hadDailyConnection }
) {
  const ref = progressDocRef(spaceId, dateStr, uid);
  const existingSnap = await getDoc(ref);
  const existing = existingSnap.exists() ? existingSnap.data() : {};

  if (existing.isFinalized) {
    return { alreadyFinalized: true };
  }

  const pct = (completed, total) =>
    total > 0 ? Math.round((completed / total) * 100) : 0;

  const myTasks = tasks.filter((t) => t.ownerUid === uid);
  const tasksTotal = myTasks.length;
  const tasksCompleted = myTasks.filter(
    (t) => existing.taskCompletions?.[t.id]
  ).length;

  const myRoutines = routines.filter((r) => r.ownerUid === uid);
  let routinesTotal = 0;
  let routinesCompleted = 0;

  myRoutines.forEach((r) => {
    const items = r.items || [];
    routinesTotal += items.length;
    routinesCompleted += items.filter(
      (_, idx) => existing.routineCompletions?.[r.id]?.[idx]
    ).length;
  });

  const myHabits = habits.filter((h) => h.ownerUid === uid);
  const habitsTotal = myHabits.length;
  const habitsCompleted = myHabits.filter(
    (h) => h.completions?.[dateStr]
  ).length;

  const myGoals = goals.filter((g) => g.createdByUid === uid);
  const goalsTotal = myGoals.length;
  const goalsCompleted = myGoals.filter(
    (g) => g.progress >= 100
  ).length;

  const tasksPercentage = pct(tasksCompleted, tasksTotal);
  const routinesPercentage = pct(routinesCompleted, routinesTotal);
  const habitsPercentage = pct(habitsCompleted, habitsTotal);
  const goalsPercentage = pct(goalsCompleted, goalsTotal);

  const parts = [
    tasksTotal > 0 ? tasksPercentage : null,
    routinesTotal > 0 ? routinesPercentage : null,
    habitsTotal > 0 ? habitsPercentage : null,
    goalsTotal > 0 ? goalsPercentage : null,
  ].filter((v) => v !== null);

  const overallPercentage = parts.length
    ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length)
    : 0;

  const snapshot = {
    tasksTotal,
    tasksCompleted,
    tasksPercentage,
    routinesTotal,
    routinesCompleted,
    routinesPercentage,
    habitsTotal,
    habitsCompleted,
    habitsPercentage,
    goalsTotal,
    goalsCompleted,
    goalsPercentage,
    dailyConnection: !!hadDailyConnection,
    overallPercentage,
    isFinalized: true,
    finalizedAt: Date.now(),
  };

  await patchDayUser(spaceId, dateStr, uid, snapshot);
  return { alreadyFinalized: false, snapshot };
}

/* =========================================================================
   USER PROFILE / TINY WINS
   ========================================================================= */

export async function bumpTotalWins(uid, delta) {
  return setDoc(
    doc(db, "users", uid),
    {
      totalWins: increment(delta),
      uid,
    },
    { merge: true }
  );
}

/* =========================================================================
   DAY RANGE
   ========================================================================= */

export async function getDayRange(spaceId, startDateStr, endDateStr, uid) {
  const byDate = {};

  const startParts = startDateStr.split("-");
  const endParts = endDateStr.split("-");

  const start = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  const end = new Date(endParts[0], endParts[1] - 1, endParts[2]);

  const promises = [];

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = todayKey(d);
    const ref = progressDocRef(spaceId, dateStr, uid);

    promises.push(
      getDoc(ref).then((snap) => {
        if (snap.exists()) {
          byDate[dateStr] = {
            id: dateStr,
            users: { [uid]: snap.data() },
          };
        }
      })
    );
  }

  await Promise.all(promises);
  return byDate;
}

/* =========================================================================
   PRIVATE MOOD ZONE
   ========================================================================= */

export function listenMood(uid, dateStr, cb) {
  return listenSafely(
    doc(db, "users", uid, "moods", dateStr),
    (snap) => cb(snap.exists() ? snap.data() : null),
    "privateMood"
  );
}

export async function savePrivateMood(
  uid,
  dateStr,
  { mood, intensity, reason, note, visibility }
) {
  const ref = doc(db, "users", uid, "moods", dateStr);
  const existing = await getDoc(ref);

  const payload = {
    mood,
    intensity: intensity || null,
    reason: reason || null,
    note: note || "",
    visibility: visibility || "private",
    date: dateStr,
    updatedAt: serverTimestamp(),
  };

  if (!existing.exists()) payload.createdAt = serverTimestamp();

  await setDoc(ref, payload, { merge: true });
  return payload;
}

export async function getMoodRange(uid, startDateStr, endDateStr) {
  const q = query(
    collection(db, "users", uid, "moods"),
    where("date", ">=", startDateStr),
    where("date", "<=", endDateStr)
  );

  const snap = await getDocs(q);
  const out = {};

  snap.docs.forEach((d) => {
    out[d.id] = d.data();
  });

  return out;
}

/* =========================================================================
   SHARED MOODS
   ========================================================================= */

export async function setSharedMoodStatus(
  spaceId,
  dateStr,
  uid,
  displayName,
  { mood, intensity, reason }
) {
  const ref = doc(
    db,
    "spaces",
    spaceId,
    "sharedMoods",
    dateStr,
    "entries",
    uid
  );

  return setDoc(
    ref,
    {
      mood,
      intensity: intensity || null,
      reason: reason || null,
      uid,
      displayName,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function clearSharedMoodStatus(spaceId, dateStr, uid) {
  return deleteDoc(
    doc(db, "spaces", spaceId, "sharedMoods", dateStr, "entries", uid)
  );
}

export function listenSharedMoodsToday(spaceId, dateStr, cb) {
  return listenSafely(
    collection(db, "spaces", spaceId, "sharedMoods", dateStr, "entries"),
    (snap) => {
      cb(snap.docs.map((d) => ({ uid: d.id, ...d.data() })));
    },
    "sharedMoods"
  );
}

/* =========================================================================
   PRIVATE PERIOD TRACKER
   ========================================================================= */

export function listenPeriodCycles(uid, cb) {
  return listenSafely(
    query(
      collection(db, "users", uid, "periodCycles"),
      orderBy("startDate", "desc")
    ),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "periodCycles"
  );
}

export async function addPeriodCycle(
  uid,
  { startDate, duration, notes, symptoms, flow }
) {
  return addDoc(collection(db, "users", uid, "periodCycles"), {
    startDate,
    duration: duration || 5,
    notes: notes || "",
    symptoms: symptoms || [],
    flow: flow || "medium",
    createdAt: serverTimestamp(),
  });
}

export async function updatePeriodCycle(uid, cycleId, patch) {
  return updateDoc(
    doc(db, "users", uid, "periodCycles", cycleId),
    patch
  );
}

export async function deletePeriodCycle(uid, cycleId) {
  return deleteDoc(doc(db, "users", uid, "periodCycles", cycleId));
}

/* =========================================================================
   PRIVATE DIARY
   ========================================================================= */

export function listenDiaryEntries(uid, cb) {
  return listenSafely(
    query(
      collection(db, "users", uid, "diaryEntries"),
      orderBy("date", "desc")
    ),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "diaryEntries"
  );
}

export async function saveDiaryEntry(
  uid,
  dateStr,
  { mood, whatHappened, thinking, remember }
) {
  const ref = doc(db, "users", uid, "diaryEntries", dateStr);
  const existing = await getDoc(ref);

  const payload = {
    date: dateStr,
    mood: mood || null,
    whatHappened: whatHappened || "",
    thinking: thinking || "",
    remember: remember || "",
    updatedAt: serverTimestamp(),
  };

  if (!existing.exists()) payload.createdAt = serverTimestamp();

  await setDoc(ref, payload, { merge: true });
  return payload;
}

export async function deleteDiaryEntry(uid, dateStr) {
  return deleteDoc(doc(db, "users", uid, "diaryEntries", dateStr));
}

/* =========================================================================
   PRIVATE FITNESS TRACKER
   ========================================================================= */

export function listenWorkouts(uid, cb) {
  return listenSafely(
    query(
      collection(db, "users", uid, "workouts"),
      orderBy("date", "desc")
    ),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "workouts"
  );
}

export async function addWorkout(
  uid,
  { date, exercise, type, duration, notes }
) {
  return addDoc(collection(db, "users", uid, "workouts"), {
    date: date || todayKey(),
    exercise,
    type: type || "other",
    duration: duration || null,
    notes: notes || "",
    createdAt: serverTimestamp(),
  });
}

export async function deleteWorkout(uid, workoutId) {
  return deleteDoc(doc(db, "users", uid, "workouts", workoutId));
}

export async function setTrackerMode(uid, mode) {
  return setDoc(
    doc(db, "users", uid),
    {
      trackerMode: mode,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/* =========================================================================
   SUPPORT REQUESTS
   ========================================================================= */

export function listenSupportRequests(spaceId, cb) {
  return listenSafely(
    query(
      sp(spaceId, "supportRequests"),
      orderBy("createdAt", "desc"),
      limit(10)
    ),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "supportRequests"
  );
}

export async function sendSupportRequest(
  spaceId,
  uid,
  displayName,
  { feeling, need }
) {
  return addDoc(sp(spaceId, "supportRequests"), {
    uid,
    displayName,
    feeling,
    need,
    status: "open",
    response: null,
    createdAt: serverTimestamp(),
  });
}

export async function respondToSupportRequest(
  spaceId,
  requestId,
  response
) {
  return updateDoc(spDoc(spaceId, "supportRequests", requestId), {
    response,
    status: "responded",
    respondedAt: serverTimestamp(),
  });
}

/* =========================================================================
   THINKING OF YOU PINGS
   ========================================================================= */

export function listenPings(spaceId, cb) {
  return listenSafely(
    query(
      sp(spaceId, "pings"),
      orderBy("createdAt", "desc"),
      limit(5)
    ),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "pings"
  );
}

export async function sendPing(spaceId, uid, displayName) {
  return addDoc(sp(spaceId, "pings"), {
    uid,
    displayName,
    createdAt: serverTimestamp(),
  });
}

/* =========================================================================
   DAILY QUESTION
   ========================================================================= */

const QUESTION_BANK = [
  "What made you smile today?",
  "What is one thing you appreciate about me?",
  "What memory would you relive?",
  "What should we do together soon?",
  "What's something small I did that meant a lot?",
  "What are you looking forward to this week?",
];

export function pickDailyQuestion(dateStr) {
  let hash = 0;

  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }

  return QUESTION_BANK[hash % QUESTION_BANK.length];
}

export function listenDailyQuestion(spaceId, dateStr, cb) {
  return listenSafely(
    doc(db, "spaces", spaceId, "dailyQuestions", dateStr),
    (snap) => cb(snap.exists() ? snap.data() : null),
    "dailyQuestion"
  );
}

export async function answerDailyQuestion(
  spaceId,
  dateStr,
  uid,
  question,
  answer
) {
  const ref = doc(db, "spaces", spaceId, "dailyQuestions", dateStr);

  return setDoc(
    ref,
    {
      question,
      [`answers.${uid}`]: answer,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/* =========================================================================
   NIGHT CHECK-IN
   ========================================================================= */

export function listenNightCheckin(spaceId, dateStr, uid, cb) {
  return listenSafely(
    doc(db, "spaces", spaceId, "days", dateStr, "progress", uid),
    (snap) => {
      cb(snap.exists() ? snap.data().nightCheckin || null : null);
    },
    "nightCheckin"
  );
}

/* =========================================================================
   LEGACY MIGRATION
   ========================================================================= */

export async function migrateLegacyCoupleData(
  spaceId,
  meUid,
  meIdentity,
  meName,
  partnerUid,
  partnerName
) {
  const spaceRef = doc(db, "spaces", spaceId);
  const spaceSnap = await getDoc(spaceRef);

  if (!spaceSnap.exists()) {
    throw new Error("Space does not exist.");
  }

  if (spaceSnap.data()?.legacyMigrated) {
    return {
      migrated: false,
      reason: "Legacy data has already been migrated.",
    };
  }

  const legacySnap = await getDoc(doc(db, "coupleData", "shared"));

  if (!legacySnap.exists()) {
    return {
      migrated: false,
      reason: "No legacy data found.",
    };
  }

  const legacy = legacySnap.data();
  const otherIdentity = meIdentity === "me" ? "him" : "me";

  const owners = [
    { uid: meUid, name: meName, identity: meIdentity },
    { uid: partnerUid, name: partnerName, identity: otherIdentity },
  ];

  for (const owner of owners) {
    if (!owner.uid) continue;

    const legacyTasks = (legacy.tasksByIdentity || {})[owner.identity] || [];

    for (const t of legacyTasks) {
      await addDoc(sp(spaceId, "tasks"), {
        title: t.title,
        category: t.category,
        visibility: t.visibility || "private",
        ownerUid: owner.uid,
        repeat: true,
        active: true,
        createdAt: serverTimestamp(),
      });
    }

    const legacyRoutines =
      (legacy.userRoutinesByIdentity || {})[owner.identity] || [];

    for (const r of legacyRoutines) {
      await addDoc(sp(spaceId, "routines"), {
        name: r.name,
        icon: r.icon,
        items: (r.items || []).map((i) => ({ text: i.text })),
        ownerUid: owner.uid,
        createdAt: serverTimestamp(),
      });
    }

    const legacyHabits =
      (legacy.userHabitsByIdentity || {})[owner.identity] || [];

    for (const h of legacyHabits) {
      await addDoc(sp(spaceId, "habits"), {
        name: h.name,
        icon: h.icon,
        ownerUid: owner.uid,
        completions: h.completions || {},
        bestStreak: h.bestStreak || 0,
        createdAt: serverTimestamp(),
      });
    }
  }

  for (const m of legacy.userMemories || []) {
    await addDoc(sp(spaceId, "memories"), {
      title: m.title,
      date: m.date,
      text: m.text,
      caption: m.caption,
      imageUrl: m.image || null,
      storagePath: null,
      authorUid: meUid,
      authorName: meName,
      reactions: {},
      createdAt: serverTimestamp(),
    });
  }

  for (const n of legacy.sharedNotes || []) {
    await addDoc(sp(spaceId, "notes"), {
      type: "text",
      text: n.text,
      authorUid: meUid,
      authorName: meName,
      createdAt: serverTimestamp(),
    });
  }

  for (const g of legacy.sharedGoals || []) {
    await addDoc(sp(spaceId, "goals"), {
      title: g.title,
      description: g.description || "",
      progress: g.progress || 0,
      targetDate: g.targetDate || null,
      createdByUid: meUid,
      createdByName: meName,
      createdAt: serverTimestamp(),
    });
  }

  for (const dc of legacy.dailyConnections || []) {
    const dateStr = dc.timestamp
      ? todayKey(new Date(dc.timestamp))
      : todayKey();

    const entryRef = doc(
      db,
      "spaces",
      spaceId,
      "dailyConnections",
      dateStr,
      "entries",
      meUid
    );

    await setDoc(
      entryRef,
      {
        type: dc.type,
        text: dc.text,
        uid: meUid,
        displayName: meName,
        updatedAt: dc.timestamp || Date.now(),
      },
      { merge: true }
    );
  }

  await updateDoc(spaceRef, { legacyMigrated: true });
  return { migrated: true };
}

/* =========================================================================
   WISH JAR
   ========================================================================= */

export function listenWishes(spaceId, cb) {
  return listenSafely(
    query(sp(spaceId, "wishes"), orderBy("createdAt", "desc")),
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    "wishes"
  );
}

export async function addWish(
  spaceId,
  uid,
  displayName,
  { text, category = "random" }
) {
  const cleanText = (text || "").trim();

  if (!cleanText) {
    throw new Error("Wish cannot be empty.");
  }

  return addDoc(sp(spaceId, "wishes"), {
    text: cleanText,
    category: category || "random",
    authorUid: uid,
    authorName: displayName || "You",
    completed: false,
    createdAt: serverTimestamp(),
  });
}

export async function toggleWishCompleted(spaceId, wishId, completed) {
  return updateDoc(spDoc(spaceId, "wishes", wishId), {
    completed: !!completed,
    completedAt: completed ? serverTimestamp() : deleteField(),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteWish(spaceId, wishId) {
  return deleteDoc(spDoc(spaceId, "wishes", wishId));
}

export async function updateWish(
  spaceId,
  wishId,
  { text, category }
) {
  const cleanText = (text || "").trim();

  if (!cleanText) {
    throw new Error("Wish cannot be empty.");
  }

  return updateDoc(spDoc(spaceId, "wishes", wishId), {
    text: cleanText,
    category: category || "random",
    updatedAt: serverTimestamp(),
  });
}