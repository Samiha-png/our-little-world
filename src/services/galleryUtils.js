/* =========================================================================
   GALLERY UTILITIES
   Pure helpers for folder inspection, duplicate detection, client-side
   image compression, and Cloudinary delivery transformations.
   No React hooks and no Firebase calls in this file.

   NOW SUPPORTS VIDEOS TOO (MP4, WEBM, MOV, M4V, OGV, 3GP).
   ========================================================================= */

export const SUPPORTED_IMAGE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
];

export const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

export const SUPPORTED_VIDEO_EXTENSIONS = [
  "mp4",
  "webm",
  "mov",
  "m4v",
  "ogv",
  "3gp",
];

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/ogg",
  "video/3gpp",
];

const AUDIO_EXTENSIONS = [
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "webm",
  "aac",
  "flac",
  "opus",
];

export const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB before compression
export const MAX_UPLOAD_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB Cloudinary unsigned limit
export const COMPRESSION_THRESHOLD_BYTES = 350 * 1024; // Skip re-encoding tiny files
export const MAX_IMAGE_DIMENSION = 2048;
export const DEFAULT_JPEG_QUALITY = 0.82;

/* Video limits */
export const MAX_RAW_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_UPLOAD_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

export const EXAMPLE_ALBUMS = [
  { name: "Our Pictures", description: "Us, just as we are." },
  { name: "Special Days", description: "Milestones we want to keep forever." },
  { name: "Birthdays", description: "Cake, candles, and wishes together." },
  { name: "Trips", description: "Every road, view, and getaway." },
  { name: "Random Moments", description: "The quiet little days in between." },
  { name: "Favourite Memories", description: "The ones our hearts return to first." },
];

export function getFileExtension(filename = "") {
  const clean = String(filename || "").trim().toLowerCase();
  const lastDot = clean.lastIndexOf(".");
  if (lastDot === -1 || lastDot === clean.length - 1) return "";
  return clean.slice(lastDot + 1);
}

/* ------------------------------------------------------------------ */
/*  IMAGE FILE DETECTION                                               */
/* ------------------------------------------------------------------ */

export function isSupportedImageFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  const ext = getFileExtension(file.name);

  if (mime.startsWith("audio/") || AUDIO_EXTENSIONS.includes(ext)) {
    return false;
  }

  return (
    SUPPORTED_IMAGE_MIME_TYPES.includes(mime) ||
    SUPPORTED_IMAGE_EXTENSIONS.includes(ext)
  );
}

export function isHeicFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  const ext = getFileExtension(file.name);
  return (
    mime === "image/heic" ||
    mime === "image/heif" ||
    ext === "heic" ||
    ext === "heif"
  );
}

/* ------------------------------------------------------------------ */
/*  VIDEO FILE DETECTION                                               */
/* ------------------------------------------------------------------ */

export function isSupportedVideoFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  const ext = getFileExtension(file.name);
  return (
    mime.startsWith("video/") ||
    SUPPORTED_VIDEO_MIME_TYPES.includes(mime) ||
    SUPPORTED_VIDEO_EXTENSIONS.includes(ext)
  );
}

/** Alias for readability in components. */
export function isVideoFile(file) {
  return isSupportedVideoFile(file);
}

/* ------------------------------------------------------------------ */
/*  AUDIO FILE DETECTION                                               */
/* ------------------------------------------------------------------ */

export function isAudioFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  const ext = getFileExtension(file.name);
  if (mime.startsWith("video/") || SUPPORTED_VIDEO_EXTENSIONS.includes(ext)) {
    return false;
  }
  return mime.startsWith("audio/") || AUDIO_EXTENSIONS.includes(ext);
}

/** Lightweight fingerprint used to catch accidental duplicate uploads. */
export function createUploadFingerprint(file) {
  if (!file) return "";
  const safeName = String(file.name || "")
    .trim()
    .toLowerCase();
  return `${safeName}::${Number(file.size || 0)}::${Number(file.lastModified || 0)}`;
}

export function normalizeAlbumKey(value = "") {
  return String(value || "")
    .trim()
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function formatFolderPath(segments = []) {
  return segments
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join(" / ");
}

/** Extract nested album name & path from webkitRelativePath. */
export function extractFolderInfo(file) {
  const relative = String(file?.webkitRelativePath || "").replace(/\\/g, "/");
  if (!relative || !relative.includes("/")) {
    return {
      albumName: "",
      folderPath: "",
      parentPath: "",
      segments: [],
      relativePath: file?.name || "",
    };
  }

  const parts = relative
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);

  // Drop the filename itself.
  const folderSegments = parts.slice(0, -1);
  if (folderSegments.length === 0) {
    return {
      albumName: "",
      folderPath: "",
      parentPath: "",
      segments: [],
      relativePath: relative,
    };
  }

  const albumName = folderSegments[folderSegments.length - 1].slice(0, 100);
  const folderPath = formatFolderPath(folderSegments).slice(0, 200);
  const parentPath =
    folderSegments.length > 1
      ? formatFolderPath(folderSegments.slice(0, -1)).slice(0, 200)
      : "";

  return {
    albumName,
    folderPath,
    parentPath,
    segments: folderSegments,
    relativePath: relative,
  };
}

export function titleFromFilename(filename = "") {
  const base = String(filename || "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return "Sweet moment";
  return base.slice(0, 90);
}

export function inferPhotoDate(file, fallbackDate) {
  const ts = Number(file?.lastModified || 0);
  if (Number.isFinite(ts) && ts > 946684800000) {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
  }
  return fallbackDate;
}

export function formatFileSize(bytes = 0) {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Splits a FileList from <input type="file" /> or webkitdirectory into:
 * - accepted: image OR video items ready for the upload queue
 * - unsupported: files rejected because format isn't supported
 * - audioFiles: audio files detected inside folders (belong in Voices)
 * - duplicates: files matching an existing fingerprint or repeated in batch
 * - oversized: files exceeding their media-type limit
 * - folderPaths: unique nested folder paths detected
 */
export function inspectSelectedFiles(fileList, existingFingerprints = new Set()) {
  const files = Array.from(fileList || []);
  const accepted = [];
  const unsupported = [];
  const audioFiles = [];
  const duplicates = [];
  const oversized = [];
  const seenInBatch = new Set();
  const folderPathSet = new Set();

  for (const file of files) {
    const name = file.name || "";
    // Ignore OS metadata noise like .DS_Store, Thumbs.db, desktop.ini
    if (
      name === ".DS_Store" ||
      name.toLowerCase() === "thumbs.db" ||
      name.toLowerCase() === "desktop.ini" ||
      name.startsWith("._")
    ) {
      continue;
    }

    if (isAudioFile(file)) {
      audioFiles.push({
        name,
        relativePath: file.webkitRelativePath || name,
      });
      continue;
    }

    const video = isSupportedVideoFile(file);
    const image = isSupportedImageFile(file);

    if (!image && !video) {
      unsupported.push({
        name,
        relativePath: file.webkitRelativePath || name,
      });
      continue;
    }

    const maxBytes = video ? MAX_RAW_VIDEO_BYTES : MAX_RAW_IMAGE_BYTES;
    if (file.size > maxBytes) {
      oversized.push({
        name,
        size: file.size,
        relativePath: file.webkitRelativePath || name,
        mediaType: video ? "video" : "image",
      });
      continue;
    }

    const fingerprint = createUploadFingerprint(file);
    if (existingFingerprints.has(fingerprint) || seenInBatch.has(fingerprint)) {
      duplicates.push({
        name,
        relativePath: file.webkitRelativePath || name,
      });
      continue;
    }

    seenInBatch.add(fingerprint);
    const folderInfo = extractFolderInfo(file);
    if (folderInfo.folderPath) {
      folderPathSet.add(folderInfo.folderPath);
    }

    accepted.push({
      file,
      fingerprint,
      mediaType: video ? "video" : "image",
      ...folderInfo,
    });
  }

  return {
    accepted,
    unsupported,
    audioFiles,
    duplicates,
    oversized,
    folderPaths: Array.from(folderPathSet).sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Compresses large decodable images client-side using canvas before upload.
 * Falls back safely to the original file for HEIC/HEIF or unsupported codecs.
 * Videos are NOT compressed here — they upload directly to Cloudinary.
 */
export async function compressImageIfNeeded(
  file,
  {
    maxDimension = MAX_IMAGE_DIMENSION,
    quality = DEFAULT_JPEG_QUALITY,
    thresholdBytes = COMPRESSION_THRESHOLD_BYTES,
  } = {}
) {
  if (!file) {
    return { file, width: null, height: null, compressed: false };
  }

  // Skip non-image / video files.
  if (isSupportedVideoFile(file)) {
    return { file, width: null, height: null, compressed: false };
  }

  // Let Cloudinary handle HEIC/HEIF if the browser cannot decode it.
  const mime = String(file.type || "").toLowerCase();
  if (isHeicFile(file) && typeof createImageBitmap !== "function") {
    return { file, width: null, height: null, compressed: false };
  }

  const loadBitmap = async () => {
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(file);
      } catch {
        // Fall through to <img> decoding.
      }
    }

    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  };

  let source = null;
  try {
    source = await loadBitmap();
    const origWidth = source.width || source.naturalWidth || 0;
    const origHeight = source.height || source.naturalHeight || 0;

    if (!origWidth || !origHeight) {
      return { file, width: null, height: null, compressed: false };
    }

    const needsResize = origWidth > maxDimension || origHeight > maxDimension;
    const needsCompress = file.size > thresholdBytes || isHeicFile(file);

    if (!needsResize && !needsCompress) {
      return {
        file,
        width: origWidth,
        height: origHeight,
        compressed: false,
      };
    }

    const scale = needsResize
      ? Math.min(maxDimension / origWidth, maxDimension / origHeight)
      : 1;
    const targetWidth = Math.max(1, Math.round(origWidth * scale));
    const targetHeight = Math.max(1, Math.round(origHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, width: origWidth, height: origHeight, compressed: false };
    }

    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const outputType = mime === "image/webp" ? "image/webp" : "image/jpeg";
    const ext = outputType === "image/webp" ? "webp" : "jpg";

    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, outputType, quality);
    });

    if (!blob) {
      return { file, width: origWidth, height: origHeight, compressed: false };
    }

    if (!needsResize && !isHeicFile(file) && blob.size >= file.size) {
      return {
        file,
        width: origWidth,
        height: origHeight,
        compressed: false,
      };
    }

    const cleanBase = String(file.name || "photo").replace(/\.[^/.]+$/, "");
    const compressedFile = new File([blob], `${cleanBase}.${ext}`, {
      type: outputType,
      lastModified: file.lastModified || Date.now(),
    });

    return {
      file: compressedFile,
      width: targetWidth,
      height: targetHeight,
      compressed: true,
    };
  } catch {
    return { file, width: null, height: null, compressed: false };
  } finally {
    if (source && typeof source.close === "function") {
      try {
        source.close();
      } catch {
        // Ignore close errors.
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  CLOUDINARY URL TRANSFORMS                                          */
/* ------------------------------------------------------------------ */

/**
 * Generates an optimized Cloudinary delivery URL without touching stored URLs.
 * Works for images only.
 */
export function getCloudinaryOptimizedUrl(
  url,
  { width = 720, height = null, crop = "limit", quality = "auto", format = "auto" } = {}
) {
  if (!url || typeof url !== "string") return "";
  if (!url.includes("res.cloudinary.com") || !url.includes("/image/upload/")) {
    return url;
  }

  const marker = "/image/upload/";
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const prefix = url.slice(0, idx + marker.length);
  const suffix = url.slice(idx + marker.length);

  if (/^(f_|q_|w_|h_|c_)/.test(suffix)) {
    return url;
  }

  const transforms = [`f_${format}`, `q_${quality}`];
  if (width) transforms.push(`w_${width}`);
  if (height) transforms.push(`h_${height}`);
  if (crop) transforms.push(`c_${crop}`);

  return `${prefix}${transforms.join(",")}/${suffix}`;
}

/** Detect whether a stored Cloudinary URL points to a video. */
export function isVideoUrl(url = "") {
  if (!url || typeof url !== "string") return false;
  if (url.includes("/video/upload/")) return true;
  return /\.(mp4|webm|mov|m4v|ogv|3gp)(\?|$)/i.test(url);
}

/**
 * Generates an optimized Cloudinary delivery URL for videos.
 */
export function getCloudinaryVideoOptimizedUrl(
  url,
  { width = 1280, quality = "auto", format = "auto" } = {}
) {
  if (!url || typeof url !== "string") return "";
  if (!url.includes("res.cloudinary.com") || !url.includes("/video/upload/")) {
    return url;
  }

  const marker = "/video/upload/";
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const prefix = url.slice(0, idx + marker.length);
  const suffix = url.slice(idx + marker.length);

  if (/^(f_|q_|w_|h_|c_|so_|vc_)/.test(suffix)) {
    return url;
  }

  const transforms = [`f_${format}`, `q_${quality}`];
  if (width) transforms.push(`w_${width}`);

  return `${prefix}${transforms.join(",")}/${suffix}`;
}

/**
 * Builds a poster thumbnail URL for a Cloudinary video.
 * Cloudinary can extract a frame by switching extension to .jpg
 * (using `so_0` / `f_jpg` transforms).
 */
export function getCloudinaryVideoThumbUrl(url, { width = 640 } = {}) {
  if (!url || typeof url !== "string") return "";
  if (!url.includes("res.cloudinary.com") || !url.includes("/video/upload/")) {
    return url;
  }

  const marker = "/video/upload/";
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const prefix = url.slice(0, idx + marker.length);
  const suffix = url.slice(idx + marker.length);

  // Avoid double-transforming URLs that already specify transformation tokens.
  if (/^(f_|q_|w_|h_|c_|so_|vc_)/.test(suffix)) {
    return url;
  }

  const transforms = [`f_jpg`, `q_auto`, `w_${width}`, `c_limit`];
  // Use frame 0 (or 1s in) as the poster.
  const safeSuffix = suffix.replace(/\.[^/.]+$/, ".jpg");

  return `${prefix}${transforms.join(",")}/${safeSuffix}`;
}