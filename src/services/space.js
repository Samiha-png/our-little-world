
/* =========================================================================
   SPACE SERVICE
   Firebase is the source of truth.
   Leave = temporary disconnect. It does NOT remove membership or data.
   Rejoin = reconnect to the previously saved Space.
   ========================================================================= */

import { db } from "./firebase";

import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  collection,
  query,
  where,
  addDoc,
  runTransaction,
  writeBatch,
  deleteDoc,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  deleteField,
} from "firebase/firestore";

/* =========================================================================
   HELPERS
========================================================================= */

function normalizeEmail(email) {
  return (email || "").trim().toLowerCase();
}

function safeDisplayName(displayName, email) {
  return (
    displayName ||
    (email || "").split("@")[0] ||
    "You"
  );
}

/** Accepts either a full /join?invite=ID URL or a raw invite document ID. */
export function parseInviteId(rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return "";

  try {
    if (trimmed.includes("invite=")) {
      const url = new URL(
        trimmed.startsWith("http") ? trimmed : `https://local.app/${trimmed.replace(/^\/+/, "")}`
      );
      return (url.searchParams.get("invite") || "").trim();
    }
  } catch {
    // Fall back to regex extraction below.
  }

  const match = trimmed.match(/[?&]invite=([^&#]+)/);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }

  return trimmed.replace(/[^a-zA-Z0-9_-]/g, "");
}

/* =========================================================================
   OWNER-ONLY: REMOVE PARTNER SEAT (FOR RE-INVITING A NEW ACCOUNT)
   Does NOT delete the Space or any shared memories, albums, or voice notes.
   ========================================================================= */

export async function removePartnerFromSpace(spaceId, ownerUid, partnerUid) {
  if (!spaceId || !ownerUid || !partnerUid) {
    throw new Error("Missing Space or member information.");
  }

  if (ownerUid === partnerUid) {
    throw new Error("The Space owner cannot remove themselves.");
  }

  const spaceRef = doc(db, "spaces", spaceId);
  const publicRef = doc(db, "publicSpaces", spaceId);

  await runTransaction(db, async (tx) => {
    const [spaceSnap, publicSnap] = await Promise.all([
      tx.get(spaceRef),
      tx.get(publicRef),
    ]);

    if (!spaceSnap.exists()) {
      throw new Error("This Space could not be found.");
    }

    const spaceData = spaceSnap.data();
    if (spaceData.createdBy !== ownerUid) {
      throw new Error("Only the Space owner can free a member seat.");
    }

    const existingUids = Array.isArray(spaceData.memberUids)
      ? spaceData.memberUids
      : [];
    const remainingCount = existingUids.filter((id) => id !== partnerUid).length;

    tx.update(spaceRef, {
      memberUids: arrayRemove(partnerUid),
      [`members.${partnerUid}`]: deleteField(),
    });

    if (publicSnap.exists()) {
      tx.update(publicRef, {
        memberCount: Math.max(1, Math.min(2, remainingCount)),
        updatedAt: serverTimestamp(),
      });
    }
  });

  return true;
}

/* =========================================================================
   RESOLVE CURRENT USER'S SPACE
========================================================================= */

export async function resolveUserSpaceId(uid) {
  if (!uid) return null;

  try {
    const userSnap = await getDoc(doc(db, "users", uid));

    if (!userSnap.exists()) return null;

    return userSnap.data()?.spaceId || null;
  } catch (error) {
    console.error("[Firebase] Failed to resolve user's Space:", error);
    throw error;
  }
}

/* =========================================================================
   GET SAVED SPACE ID
========================================================================= */

export async function resolveSavedSpaceId(uid) {
  if (!uid) return null;

  try {
    const userSnap = await getDoc(doc(db, "users", uid));

    if (!userSnap.exists()) return null;

    const data = userSnap.data();

    // Prefer active Space, otherwise use previously saved Space.
    return data?.spaceId || data?.savedSpaceId || null;
  } catch (error) {
    console.error("[Firebase] Failed to resolve saved Space:", error);
    throw error;
  }
}

/* =========================================================================
   CREATE SPACE
========================================================================= */

export async function createSpace(
  uid,
  email,
  displayName,
  spaceName
) {
  if (!uid) {
    throw new Error("You must be signed in to create a Space.");
  }

  const normalizedEmail = normalizeEmail(email);
  const finalDisplayName = safeDisplayName(displayName, normalizedEmail);
  const finalSpaceName = (spaceName || "").trim() || "Our Space";

  try {
    const spaceRef = doc(collection(db, "spaces"));
    const userRef = doc(db, "users", uid);
    const batch = writeBatch(db);

    batch.set(spaceRef, {
      name: finalSpaceName,
      memberUids: [uid],

      members: {
        [uid]: {
          displayName: finalDisplayName,
          email: normalizedEmail,
          joinedAt: Date.now(),
        },
      },

      legacyMigrated: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    batch.set(
      userRef,
      {
        uid,
        email: normalizedEmail,
        displayName: finalDisplayName,

        spaceId: spaceRef.id,
        savedSpaceId: spaceRef.id,

        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();

    return spaceRef.id;
  } catch (error) {
    console.error("[Firebase] Failed to create Space:", error);
    throw error;
  }
}

/* =========================================================================
   LISTEN TO CURRENT SPACE
========================================================================= */

export function listenToSpace(spaceId, callback, onError) {
  if (!spaceId) {
    callback(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, "spaces", spaceId),

    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }

      callback({
        id: snap.id,
        ...snap.data(),
      });
    },

    (error) => {
      console.error("[Firebase listener] space:", error);

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("firebase-listener-error", {
            detail: { label: "space", error },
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
   LEAVE SPACE — TEMPORARY DISCONNECT
   -------------------------------------------------------------------------
   IMPORTANT:
   - Does NOT delete the Space.
   - Does NOT delete shared data.
   - Does NOT remove UID from memberUids.
   - Saves the Space ID as savedSpaceId.
   ========================================================================= */

export async function leaveSpace(uid) {
  if (!uid) {
    throw new Error("Your account information is missing.");
  }

  try {
    const userRef = doc(db, "users", uid);

    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);

      if (!userSnap.exists()) {
        throw new Error("Your user profile could not be found.");
      }

      const userData = userSnap.data();
      const currentSpaceId = userData.spaceId;

      if (!currentSpaceId) {
        throw new Error("You are not currently connected to a Space.");
      }

      tx.set(
        userRef,
        {
          savedSpaceId: currentSpaceId,
          spaceId: null,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    return true;
  } catch (error) {
    console.error("[Firebase] Failed to leave Space:", error);
    throw error;
  }
}

/* =========================================================================
   REJOIN SAVED SPACE
   -------------------------------------------------------------------------
   The user must still be a member of the saved Space.
   No email or invitation is required.
   ========================================================================= */

export async function rejoinSavedSpace(uid) {
  if (!uid) {
    throw new Error("Your account information is missing.");
  }

  try {
    const userRef = doc(db, "users", uid);

    const rejoinedSpaceId = await runTransaction(
      db,
      async (tx) => {
        const userSnap = await tx.get(userRef);

        if (!userSnap.exists()) {
          throw new Error("Your user profile could not be found.");
        }

        const userData = userSnap.data();

        if (userData.spaceId) {
          throw new Error("You are already connected to a Space.");
        }

        const savedSpaceId = userData.savedSpaceId;

        if (!savedSpaceId) {
          throw new Error("You don't have a previously saved Space.");
        }

        const spaceRef = doc(db, "spaces", savedSpaceId);
        const spaceSnap = await tx.get(spaceRef);

        if (!spaceSnap.exists()) {
          throw new Error("Your saved Space could not be found.");
        }

        const spaceData = spaceSnap.data();

        const isMember =
          Array.isArray(spaceData.memberUids) &&
          spaceData.memberUids.includes(uid);

        if (!isMember) {
          throw new Error(
            "Your account is no longer listed as a member of this Space."
          );
        }

        tx.set(
          userRef,
          {
            spaceId: savedSpaceId,
            savedSpaceId,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        return savedSpaceId;
      }
    );

    return rejoinedSpaceId;
  } catch (error) {
    console.error("[Firebase] Failed to rejoin Space:", error);
    if (error?.code === "permission-denied") {
      throw new Error(
        "Your account does not currently have membership access to your saved Space."
      );
    }
    throw error;
  }
}

/* =========================================================================
   SEND INVITE
========================================================================= */

export async function sendInvite(
  spaceId,
  spaceName,
  byUid,
  byName,
  invitedEmail
) {
  if (!spaceId) throw new Error("Space ID is missing.");
  if (!byUid) throw new Error("Your account information is missing.");

  const normalizedEmail = normalizeEmail(invitedEmail);

  if (!normalizedEmail) {
    throw new Error("Please enter an email address.");
  }

  const finalSpaceName = (spaceName || "").trim() || "Our Space";
  const finalByName = byName || "Your partner";

  try {
    const inviteRef = await addDoc(collection(db, "invites"), {
      spaceId,
      spaceName: finalSpaceName,
      invitedByUid: byUid,
      invitedByName: finalByName,
      invitedEmail: normalizedEmail,
      status: "pending",
      createdAt: serverTimestamp(),
    });

    return inviteRef.id;
  } catch (error) {
    console.error("[Firebase] Failed to send invite:", error);
    throw error;
  }
}

/* =========================================================================
   LISTEN TO MY RECEIVED INVITES
========================================================================= */

export function listenToMyInvites(email, callback) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    callback([]);
    return () => {};
  }

  const invitesQuery = query(
    collection(db, "invites"),
    where("invitedEmail", "==", normalizedEmail)
  );

  return onSnapshot(
    invitesQuery,

    (snap) => {
      const invites = snap.docs
        .map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))
        .filter((invite) => invite.status === "pending");

      callback(invites);
    },

    (error) => {
      console.error("[Firebase listener] my invites:", error);
      callback([]);
    }
  );
}

/* =========================================================================
   GET SINGLE INVITE
========================================================================= */

export async function getInvite(inviteId) {
  if (!inviteId) return null;

  try {
    const snap = await getDoc(doc(db, "invites", inviteId));

    if (!snap.exists()) return null;

    return {
      id: snap.id,
      ...snap.data(),
    };
  } catch (error) {
    console.error("[Firebase] Failed to get invite:", error);
    throw error;
  }
}

/* =========================================================================
   ACCEPT INVITE
========================================================================= */

export async function acceptInvite(
  inviteId,
  uid,
  email,
  displayName
) {
  const normalizedEmail = normalizeEmail(email);

  if (!inviteId) {
    throw new Error("Invitation ID is missing.");
  }

  if (!uid) {
    throw new Error("Your account information is missing.");
  }

  if (!normalizedEmail) {
    throw new Error("Your email information is missing.");
  }

  const finalDisplayName = safeDisplayName(
    displayName,
    normalizedEmail
  );

  try {
    await runTransaction(db, async (tx) => {
      const inviteRef = doc(db, "invites", inviteId);
      const inviteSnap = await tx.get(inviteRef);

      if (!inviteSnap.exists()) {
        throw new Error("This invite no longer exists.");
      }

      const invite = inviteSnap.data();

      if (invite.status !== "pending") {
        throw new Error("This invite was already used.");
      }

      if (
        normalizeEmail(invite.invitedEmail) !== normalizedEmail
      ) {
        throw new Error("This invite isn't for your account.");
      }

      if (!invite.spaceId) {
        throw new Error("This invitation is missing its Space.");
      }

      const spaceRef = doc(db, "spaces", invite.spaceId);
      const publicRef = doc(db, "publicSpaces", invite.spaceId);
      const userRef = doc(db, "users", uid);
      const publicSnap = await tx.get(publicRef);

      tx.update(spaceRef, {
        memberUids: arrayUnion(uid),

        [`members.${uid}`]: {
          displayName: finalDisplayName,
          email: normalizedEmail,
          joinedAt: Date.now(),
        },

        lastInviteId: inviteId,
      });

      if (publicSnap.exists()) {
        const nextCount = Math.min(
          2,
          Number(publicSnap.data().memberCount || 1) + 1
        );
        tx.update(publicRef, {
          memberCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(inviteRef, {
        status: "accepted",
        acceptedAt: Date.now(),
        acceptedByUid: uid,
      });

      tx.set(
        userRef,
        {
          uid,
          email: normalizedEmail,
          displayName: finalDisplayName,

          spaceId: invite.spaceId,
          savedSpaceId: invite.spaceId,

          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    return true;
  } catch (error) {
    console.error("[Firebase] Failed to accept invite:", error);
    throw error;
  }
}

/* =========================================================================
   CANCEL INVITE
========================================================================= */

export async function cancelInvite(inviteId) {
  if (!inviteId) {
    throw new Error("Invitation ID is missing.");
  }

  try {
    await deleteDoc(doc(db, "invites", inviteId));
  } catch (error) {
    console.error("[Firebase] Failed to cancel invite:", error);
    throw error;
  }
}

/* =========================================================================
   LIST MY SENT INVITES
========================================================================= */

export function listenToMySentInvites(spaceId, byUid, callback) {
  if (!spaceId || !byUid) {
    callback([]);
    return () => {};
  }

  const invitesQuery = query(
    collection(db, "invites"),
    where("spaceId", "==", spaceId),
    where("invitedByUid", "==", byUid),
    where("status", "==", "pending")
  );

  return onSnapshot(
    invitesQuery,

    (snap) => {
      callback(
        snap.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))
      );
    },

    (error) => {
      console.error("[Firebase listener] sent invites:", error);
      callback([]);
    }
  );
}

/* =========================================================================
   GET OTHER SPACE MEMBERS
========================================================================= */

export function otherMembers(space, myUid) {
  if (!space || !space.members) return [];

  return Object.entries(space.members)
    .filter(([uid]) => uid !== myUid)
    .map(([uid, member]) => ({
      uid,
      ...member,
    }));
}


/* =========================================================================
   DISCOVERABLE SPACES
   Public directory contains ONLY safe display metadata.
   Private Space data remains under /spaces/{spaceId}.
========================================================================= */

/** Live list of Spaces whose owners explicitly enabled discovery. */
export function listenDiscoverableSpaces(callback, onError) {
  const publicQuery = query(
    collection(db, "publicSpaces"),
    where("discoverable", "==", true)
  );

  return onSnapshot(
    publicQuery,
    (snap) => {
      const spaces = snap.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .filter((item) => item.discoverable === true)
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      callback(spaces);
    },
    (error) => {
      console.error("[Firebase listener] discoverable spaces:", error);
      callback([]);
      if (typeof onError === "function") {
        onError(error);
      }
    }
  );
}

/** Owner-only publish/unpublish. Public document contains no member emails. */
export async function setSpaceDiscoverable(
  spaceId,
  uid,
  discoverable,
  options = {}
) {
  if (!spaceId || !uid) {
    throw new Error("Space or account information is missing.");
  }

  const spaceRef = doc(db, "spaces", spaceId);
  const publicRef = doc(db, "publicSpaces", spaceId);

  return runTransaction(db, async (tx) => {
    const spaceSnap = await tx.get(spaceRef);
    if (!spaceSnap.exists()) throw new Error("This Space no longer exists.");

    const spaceData = spaceSnap.data();
    if (spaceData.createdBy !== uid) {
      throw new Error("Only the Space owner can change discovery settings.");
    }
    if (!Array.isArray(spaceData.memberUids) || !spaceData.memberUids.includes(uid)) {
      throw new Error("You must be a member of this Space.");
    }

    const publicSnap = await tx.get(publicRef);

    if (!discoverable) {
      if (publicSnap.exists()) tx.delete(publicRef);
      return false;
    }

    const existingDescription =
      publicSnap.exists() && typeof publicSnap.data().description === "string"
        ? publicSnap.data().description
        : typeof spaceData.description === "string"
          ? spaceData.description
          : "";

    const rawDescription =
      options.description !== undefined ? options.description : existingDescription;
    const cleanDescription = String(rawDescription || "").trim().slice(0, 160);
    const cleanName = String(spaceData.name || "Our Space").trim().slice(0, 80) || "Our Space";

    const publicData = {
      spaceId,
      ownerUid: uid,
      name: cleanName,
      description: cleanDescription,
      memberCount: Math.min(2, Math.max(1, spaceData.memberUids.length)),
      discoverable: true,
      updatedAt: serverTimestamp(),
    };

    if (!publicSnap.exists()) {
      tx.set(publicRef, {
        ...publicData,
        createdAt: serverTimestamp(),
      });
    } else {
      tx.set(publicRef, publicData, { merge: true });
    }

    return true;
  });
}

/** Join a published Space. User must not already have an active Space. */
export async function joinDiscoverableSpace(
  spaceId,
  uid,
  email,
  displayName
) {
  if (!spaceId || !uid) {
    throw new Error("Space or account information is missing.");
  }

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new Error("Your email information is missing.");
  }

  const finalDisplayName = safeDisplayName(displayName, normalizedEmail);

  const spaceRef = doc(db, "spaces", spaceId);
  const publicRef = doc(db, "publicSpaces", spaceId);
  const userRef = doc(db, "users", uid);

  try {
    await runTransaction(db, async (tx) => {
      // All transaction reads happen before writes.
      // A non-member must never read the private /spaces document.
      // The public listing provides only the safe member count needed here.
      const [userSnap, publicSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(publicRef),
      ]);

      if (!userSnap.exists()) {
        throw new Error("Your user profile could not be found.");
      }
      if (!publicSnap.exists()) {
        throw new Error("This Space is no longer available.");
      }

      const userData = userSnap.data();
      const publicData = publicSnap.data();
      const currentMemberCount = Number(publicData.memberCount || 0);

      if (publicData.spaceId && publicData.spaceId !== spaceId) {
        throw new Error("This Space listing is invalid.");
      }
      if (userData.spaceId) {
        throw new Error("Disconnect from your current Space before joining another one.");
      }
      if (publicData.discoverable !== true) {
        throw new Error("This Space is no longer discoverable.");
      }
      if (currentMemberCount < 1) {
        throw new Error("This Space listing is unavailable right now.");
      }
      if (currentMemberCount >= 2) {
        throw new Error("This Space is already full (maximum 2 members).");
      }

      tx.update(spaceRef, {
        memberUids: arrayUnion(uid),
        [`members.${uid}`]: {
          displayName: finalDisplayName,
          email: normalizedEmail,
          joinedAt: Date.now(),
        },
      });

      tx.update(publicRef, {
        memberCount: currentMemberCount + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(userRef, {
        uid,
        email: normalizedEmail,
        displayName: finalDisplayName,
        spaceId,
        savedSpaceId: spaceId,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    });

    return spaceId;
  } catch (error) {
    console.error("[Firebase] Failed to join discoverable Space:", error);
    if (error?.code === "permission-denied") {
      throw new Error(
        "Could not join this Space. It may already be full, private, or you may already belong to an active Space."
      );
    }
    throw error;
  }
}
