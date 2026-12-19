import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import GlassCard from "../components/GlassCard";
import { setUserSettings, signOutUser } from "../services/auth";
import {
  sendInvite,
  listenToMyInvites,
  listenToMySentInvites,
  acceptInvite,
  cancelInvite,
  parseInviteId,
  removePartnerFromSpace,
  leaveSpace,
  rejoinSavedSpace,
  listenDiscoverableSpaces,
  setSpaceDiscoverable,
  joinDiscoverableSpace,
} from "../services/space";
import { enablePushNotifications } from "../services/notifications";
import "./Settings.css";

const DEFAULTS = {
  notifications: false,
  dailyReminder: true,
  reminderTime: "21:00",
  sounds: true,
};

export default function Settings({ ctx }) {
  const { user, profile, space, partner, spaceError } = ctx;
  const navigate = useNavigate();

  const [settings, setSettings] = useState({
    ...DEFAULTS,
    ...(profile?.settings || {}),
  });

  const [status, setStatus] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteStatus, setInviteStatus] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [receivedInvites, setReceivedInvites] = useState([]);
  const [sentInvites, setSentInvites] = useState([]);
  const [acceptingInviteId, setAcceptingInviteId] = useState("");
  const [cancelBusyId, setCancelBusyId] = useState("");
  const [manualInviteInput, setManualInviteInput] = useState("");
  const [manualInviteError, setManualInviteError] = useState("");
  const [showRemovePartnerConfirm, setShowRemovePartnerConfirm] = useState(false);
  const [removingPartner, setRemovingPartner] = useState(false);
  const [notificationBusy, setNotificationBusy] = useState(false);

  // Local flag: free seat ke baad partner stale ho tab bhi invite form turant dikhe
  const [localPartnerRemoved, setLocalPartnerRemoved] = useState(false);

  const [spaceBusy, setSpaceBusy] = useState(false);
  const [spaceStatus, setSpaceStatus] = useState("");
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showRejoin, setShowRejoin] = useState(false);

  // DISCOVER SPACES
  const [discoverableSpaces, setDiscoverableSpaces] = useState([]);
  const [discoverLoading, setDiscoverLoading] = useState(true);
  const [discoverError, setDiscoverError] = useState("");
  const [discoverRetryKey, setDiscoverRetryKey] = useState(0);
  const [spaceSearch, setSpaceSearch] = useState("");
  const [ownerDiscoverStatus, setOwnerDiscoverStatus] = useState({ text: "", type: "" });
  const [discoverStatus, setDiscoverStatus] = useState({ text: "", type: "" });
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [joinBusyId, setJoinBusyId] = useState("");
  const [isDiscoverable, setIsDiscoverable] = useState(false);
  const [discoverDescription, setDiscoverDescription] = useState("");
  const [descriptionTouched, setDescriptionTouched] = useState(false);

  useEffect(() => {
    setSettings({
      ...DEFAULTS,
      ...(profile?.settings || {}),
    });
  }, [profile]);

  useEffect(() => {
    setShowRejoin(!space && Boolean(profile?.savedSpaceId));
  }, [space, profile?.savedSpaceId]);

  useEffect(() => {
    if (partner) {
      setLocalPartnerRemoved(false);
    }
  }, [partner]);

  useEffect(() => {
    setLocalPartnerRemoved(false);
    setInviteLink("");
    setInviteStatus("");
  }, [space?.id]);

  useEffect(() => {
    if (!user?.email) {
      setReceivedInvites([]);
      return undefined;
    }
    return listenToMyInvites(user.email, setReceivedInvites);
  }, [user?.email]);

  useEffect(() => {
    if (!space?.id || !user?.uid) {
      setSentInvites([]);
      return undefined;
    }
    return listenToMySentInvites(space.id, user.uid, setSentInvites);
  }, [space?.id, user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setDiscoverableSpaces([]);
      setDiscoverLoading(false);
      setDiscoverError("");
      return undefined;
    }

    setDiscoverLoading(true);
    setDiscoverError("");

    return listenDiscoverableSpaces(
      (spaces) => {
        setDiscoverableSpaces(spaces);
        setDiscoverLoading(false);
        setDiscoverError("");
      },
      (error) => {
        setDiscoverableSpaces([]);
        setDiscoverLoading(false);
        setDiscoverError(
          error?.code === "permission-denied"
            ? "Could not load Discover Spaces because Firestore permissions denied access to publicSpaces. Publish the updated firestore.rules in Firebase Console."
            : error?.message || "Could not load discoverable Spaces right now."
        );
      }
    );
  }, [user?.uid, discoverRetryKey]);

  const currentListing = space?.id
    ? discoverableSpaces.find((item) => item.id === space.id) || null
    : null;

  useEffect(() => {
    setIsDiscoverable(Boolean(currentListing));
    if (!descriptionTouched) {
      setDiscoverDescription(currentListing?.description || "");
    }
  }, [currentListing, descriptionTouched]);

  useEffect(() => {
    setDescriptionTouched(false);
  }, [space?.id]);

  const searchQuery = spaceSearch.trim().toLowerCase();
  const filteredDiscoverableSpaces = discoverableSpaces.filter((item) => {
    if (!searchQuery) return true;
    const nameMatch = (item.name || "Our Space")
      .toLowerCase()
      .includes(searchQuery);
    const descMatch = (item.description || "")
      .toLowerCase()
      .includes(searchQuery);
    return nameMatch || descMatch;
  });

  // Partner ko absent treat karo agar seat abhi-abhi free ki hai
  const effectivePartner = localPartnerRemoved ? null : partner;

  // Sabse recent pending invite (quick link ke liye)
  const activeSentInvite = useMemo(() => {
    if (!sentInvites.length) return null;
    return [...sentInvites].sort((a, b) => {
      const at = a.createdAt?.toMillis?.() ?? 0;
      const bt = b.createdAt?.toMillis?.() ?? 0;
      return bt - at;
    })[0];
  }, [sentInvites]);

  async function update(patch) {
    const previous = settings;
    const next = { ...settings, ...patch };

    setSettings(next);
    setStatus("Saving…");

    try {
      await setUserSettings(user.uid, next);
      setStatus("Saved ♥");
      window.setTimeout(() => setStatus(""), 1800);
      return true;
    } catch (error) {
      console.error("Settings save failed:", error);
      setSettings(previous);
      setStatus(error?.message || "Could not save settings.");
      return false;
    }
  }

  async function enableNotifications() {
    if (notificationBusy) return;
    setNotificationBusy(true);
    setStatus("Enabling browser notifications…");

    try {
      await enablePushNotifications();
      const saved = await update({ notifications: true });
      if (saved) setStatus("Notifications enabled ♥");
    } catch (error) {
      console.error("Notification setup failed:", error);
      setStatus(error?.message || "Could not enable notifications.");
    } finally {
      setNotificationBusy(false);
    }
  }

  async function disableNotifications() {
    await update({ notifications: false });
  }

  async function handleInvite(event) {
    event.preventDefault();
    const email = inviteEmail.trim().toLowerCase();

    if (!email) {
      setInviteStatus("Enter their email address first.");
      return;
    }
    if (email === user.email?.toLowerCase()) {
      setInviteStatus("You can't invite your own account.");
      return;
    }
    if (effectivePartner) {
      setInviteStatus("Your Space already has two members.");
      return;
    }
    if (!space?.id) {
      setInviteStatus("Your Space isn't ready yet. Please try again.");
      return;
    }
    if (sentInvites.some((inv) => inv.invitedEmail === email)) {
      setInviteStatus(
        `An invite is already pending for ${email}. Cancel it first or use the existing link.`
      );
      return;
    }

    setInviteBusy(true);
    setInviteStatus("Sending invite…");

    try {
      const inviteId = await sendInvite(
        space.id,
        space.name || "Our Space",
        user.uid,
        profile?.displayName ||
          user.displayName ||
          user.email?.split("@")[0] ||
          "Your person",
        email
      );

      const link = `${window.location.origin}/join?invite=${encodeURIComponent(inviteId)}`;
      setInviteLink(link);
      setInviteEmail("");
      setInviteStatus("Invite created ♥ Copy the link or share it.");
    } catch (error) {
      console.error("Invite creation failed:", error);
      if (error?.code === "permission-denied") {
        setInviteStatus(
          "Permission denied. The Space must have exactly 1 member to send a new invite. If your partner was just removed, wait a moment and try again."
        );
      } else {
        setInviteStatus(error?.message || "Couldn't send the invite.");
      }
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyText(value, successMsg = "Copied!") {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(successMsg);
      window.setTimeout(() => setCopyStatus(""), 1600);
    } catch (error) {
      console.error("Copy failed:", error);
      setCopyStatus("Copy failed — select the link manually.");
    }
  }

  async function copyInviteLink() {
    await copyText(inviteLink, "Copied!");
  }

  async function handleAcceptReceivedInvite(invite) {
    if (!invite?.id || !user?.uid || acceptingInviteId) return;

    setAcceptingInviteId(invite.id);
    setSpaceStatus(`Switching to "${invite.spaceName || "Space"}"…`);

    try {
      await acceptInvite(
        invite.id,
        user.uid,
        user.email,
        profile?.displayName ||
          user.displayName ||
          user.email?.split("@")[0] ||
          "You"
      );
      setSpaceStatus(`Joined "${invite.spaceName || "Space"}" ♥`);
    } catch (error) {
      console.error("Accept received invite failed:", error);
      if (error?.code === "permission-denied") {
        setSpaceStatus(
          "Permission denied. Make sure the latest firestore.rules are published, then try again."
        );
      } else {
        setSpaceStatus(error?.message || "Couldn't accept this invite.");
      }
    } finally {
      setAcceptingInviteId("");
    }
  }

  function handleOpenInviteLink(event) {
    event.preventDefault();
    const code = parseInviteId(manualInviteInput);
    if (!code) {
      setManualInviteError("Paste a valid invite link or invite code first.");
      return;
    }
    setManualInviteError("");
    navigate(`/join?invite=${encodeURIComponent(code)}`);
  }

  async function handleCancelSentInvite(inviteId) {
    if (!inviteId || cancelBusyId) return;
    setCancelBusyId(inviteId);
    setInviteStatus("");

    try {
      await cancelInvite(inviteId);
      setInviteStatus("Invite cancelled.");
    } catch (error) {
      console.error("Cancel invite failed:", error);
      setInviteStatus(error?.message || "Could not cancel invite.");
    } finally {
      setCancelBusyId("");
    }
  }

  async function handleRemovePartnerSeat() {
    if (!space?.id || !user?.uid || !partner?.uid || removingPartner) return;

    setRemovingPartner(true);
    setInviteStatus("");

    try {
      await removePartnerFromSpace(space.id, user.uid, partner.uid);
      setShowRemovePartnerConfirm(false);
      setLocalPartnerRemoved(true);
      setInviteLink("");
      setInviteStatus(
        "Partner seat freed ♥ You can now send a new invite or enable discovery."
      );
    } catch (error) {
      console.error("Remove partner seat failed:", error);
      if (error?.code === "permission-denied") {
        setInviteStatus(
          "Permission denied. Please publish the updated firestore.rules and space.js changes, then try again."
        );
      } else {
        setInviteStatus(error?.message || "Could not free the member seat.");
      }
    } finally {
      setRemovingPartner(false);
    }
  }

  function shareOnWhatsApp() {
    if (!inviteLink) return;
    const message = `Join my Our Little World Space ♥\n\n${inviteLink}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleLeaveSpace() {
    if (!user?.uid || spaceBusy) return;
    setSpaceBusy(true);
    setSpaceStatus("Disconnecting your Space…");

    try {
      await leaveSpace(user.uid);
      setShowLeaveConfirm(false);
      setShowRejoin(true);
      setSpaceStatus("Space disconnected. Your shared data is safe ♥");
    } catch (error) {
      console.error("Leave Space failed:", error);
      setSpaceStatus(error?.message || "Couldn't disconnect Space.");
    } finally {
      setSpaceBusy(false);
    }
  }

  async function handleRejoinSpace() {
    if (!user?.uid || spaceBusy) return;
    setSpaceBusy(true);
    setSpaceStatus("Reconnecting to your saved Space…");

    try {
      await rejoinSavedSpace(user.uid);
      setShowRejoin(false);
      setSpaceStatus("You're connected again ♥");
    } catch (error) {
      console.error("Rejoin Space failed:", error);
      setSpaceStatus(error?.message || "Couldn't reconnect to Space.");
    } finally {
      setSpaceBusy(false);
    }
  }

  async function handleDiscoverabilityToggle() {
    if (!space?.id || !user?.uid || discoverBusy) return;

    if (space.createdBy !== user.uid) {
      setOwnerDiscoverStatus({
        text: "Only the Space owner can change this setting.",
        type: "error",
      });
      return;
    }

    const nextValue = !isDiscoverable;
    setDiscoverBusy(true);
    setOwnerDiscoverStatus({
      text: nextValue ? "Publishing Space…" : "Making Space private…",
      type: "",
    });

    try {
      await setSpaceDiscoverable(space.id, user.uid, nextValue, {
        description: discoverDescription,
      });
      setIsDiscoverable(nextValue);
      setDescriptionTouched(false);
      setOwnerDiscoverStatus({
        text: nextValue
          ? "Your Space is now discoverable ♥"
          : "Your Space is private again.",
        type: "success",
      });
    } catch (error) {
      console.error("Discoverability update failed:", error);
      setOwnerDiscoverStatus({
        text:
          error?.code === "permission-denied"
            ? "Permission denied while updating discovery settings. Make sure the latest firestore.rules are published."
            : error?.message || "Could not update discovery setting.",
        type: "error",
      });
    } finally {
      setDiscoverBusy(false);
    }
  }

  async function handleSaveDiscoverDescription() {
    if (!space?.id || !user?.uid || discoverBusy || !isDiscoverable) return;

    if (space.createdBy !== user.uid) {
      setOwnerDiscoverStatus({
        text: "Only the Space owner can update the public description.",
        type: "error",
      });
      return;
    }

    setDiscoverBusy(true);
    setOwnerDiscoverStatus({ text: "Saving description…", type: "" });

    try {
      await setSpaceDiscoverable(space.id, user.uid, true, {
        description: discoverDescription,
      });
      setDescriptionTouched(false);
      setOwnerDiscoverStatus({
        text: "Public description updated ♥",
        type: "success",
      });
    } catch (error) {
      console.error("Discover description update failed:", error);
      setOwnerDiscoverStatus({
        text: error?.message || "Could not save description.",
        type: "error",
      });
    } finally {
      setDiscoverBusy(false);
    }
  }

  async function handleJoinDiscoverableSpace(item) {
    if (!item?.id || !user?.uid || joinBusyId) return;

    if (profile?.spaceId) {
      setDiscoverStatus({
        text: "Disconnect from your current Space before joining another one.",
        type: "error",
      });
      return;
    }

    const isSaved = profile?.savedSpaceId === item.id;
    const confirmed = window.confirm(
      isSaved
        ? `Reconnect to "${item.name || "Our Space"}"?`
        : `Join "${item.name || "Our Space"}"? Your current saved Space shortcut may be replaced, but its shared data will not be deleted.`
    );

    if (!confirmed) return;

    setJoinBusyId(item.id);
    setDiscoverStatus({
      text: isSaved ? "Reconnecting to Space…" : "Joining Space…",
      type: "",
    });

    try {
      if (isSaved) {
        await rejoinSavedSpace(user.uid);
      } else {
        await joinDiscoverableSpace(
          item.id,
          user.uid,
          user.email,
          profile?.displayName ||
            user.displayName ||
            user.email?.split("@")[0] ||
            "You"
        );
      }
      setDiscoverStatus({
        text: "You're connected to this Space ♥",
        type: "success",
      });
    } catch (error) {
      console.error("Join discoverable Space failed:", error);
      setDiscoverStatus({
        text: error?.message || "Couldn't join this Space.",
        type: "error",
      });
    } finally {
      setJoinBusyId("");
    }
  }

  async function handleLogout() {
    await signOutUser();
  }

  return (
    <div className="page-container settings-page">
      {/* HEADER */}
      <motion.div
        className="settings-header"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <p className="eyebrow">PERSONAL CONTROL CENTER</p>
        <h1 className="editorial-heading">
          Settings <em>& comfort.</em>
        </h1>
        <p className="settings-sub">
          A little space to make everything feel right.
        </p>
      </motion.div>

      <div className="settings-grid">
        {/* SHARED SPACE */}
        <GlassCard
          accent="shared"
          className="settings-card space-share-card"
        >
          <div className="settings-card-top">
            <div>
              <p className="eyebrow">YOUR SHARED WORLD</p>
              <h2>Our Space</h2>
            </div>
            <span className="settings-icon">♡</span>
          </div>

          <p className="settings-description">
            Your private little corner together. Manage your connection
            whenever you need.
          </p>

          {space ? (
            <div className="connected-space-panel">
              <div className="connected-space-heading">
                <div className="space-avatar">♡</div>

                <div className="connected-space-info">
                  <span className="connection-label">
                    <i className="space-connected-dot" />
                    CONNECTED
                  </span>

                  <h3>{space.name || "Our Space"}</h3>

                  <p>
                    {effectivePartner
                      ? `${effectivePartner.displayName || effectivePartner.email} is in your Space`
                      : "Your personal shared Space"}
                  </p>
                </div>
              </div>

              <div className="space-details">
                <div>
                  <span>SPACE STATUS</span>
                  <strong>Active</strong>
                </div>

                <div>
                  <span>YOUR PARTNER</span>
                  <strong>
                    {effectivePartner
                      ? effectivePartner.displayName || effectivePartner.email
                      : "Not connected yet"}
                  </strong>
                </div>

                <div>
                  <span>MEMBERS</span>
                  <strong>
                    {Array.isArray(space.memberUids)
                      ? space.memberUids.length
                      : 1}
                    /2 connected
                  </strong>
                </div>

                <div>
                  <span>SPACE ID</span>
                  <strong
                    title={space.id}
                    style={{ fontFamily: "monospace", fontSize: "10px", userSelect: "all" }}
                  >
                    {space.id}
                  </strong>
                </div>
              </div>

              {/* DISCOVERY VISIBILITY STATUS & OWNER CONTROL */}
              <div className="discover-visibility-box">
                <div className="discover-visibility-row">
                  <div>
                    <div className="discover-visibility-heading">
                      <strong>Show in Discover Spaces</strong>
                      <span
                        className={`visibility-badge ${
                          isDiscoverable ? "is-public" : "is-private"
                        }`}
                      >
                        {isDiscoverable ? "Discoverable" : "Private"}
                      </span>
                    </div>
                    <small>
                      {space.createdBy === user.uid
                        ? isDiscoverable
                          ? "Other signed-in users can find this Space by name."
                          : "Your Space stays private until you enable this."
                        : isDiscoverable
                          ? "This Space is currently listed in Discover Spaces. Only the owner can change visibility."
                          : "This Space is private. Only the owner can enable discovery."}
                    </small>
                  </div>

                  {space.createdBy === user.uid && (
                    <button
                      type="button"
                      className={`toggle ${isDiscoverable ? "on" : ""}`}
                      onClick={handleDiscoverabilityToggle}
                      disabled={discoverBusy}
                      aria-label="Toggle Space discovery"
                      aria-pressed={isDiscoverable}
                    >
                      <span />
                    </button>
                  )}
                </div>

                {space.createdBy === user.uid && (
                  <div className="discover-description-editor">
                    <label htmlFor="discover-description">
                      Public description (optional)
                    </label>
                    <input
                      id="discover-description"
                      type="text"
                      maxLength={160}
                      value={discoverDescription}
                      onChange={(event) => {
                        setDiscoverDescription(event.target.value);
                        setDescriptionTouched(true);
                        setOwnerDiscoverStatus({ text: "", type: "" });
                      }}
                      placeholder="A short note shown in Discover Spaces…"
                      disabled={discoverBusy}
                    />
                    {isDiscoverable && descriptionTouched && (
                      <button
                        type="button"
                        className="discover-save-desc-btn"
                        onClick={handleSaveDiscoverDescription}
                        disabled={discoverBusy}
                      >
                        {discoverBusy ? "Saving…" : "Save description"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {ownerDiscoverStatus.text && (
                <p
                  className={`discover-status ${
                    ownerDiscoverStatus.type ? `is-${ownerDiscoverStatus.type}` : ""
                  }`}
                  role={ownerDiscoverStatus.type === "error" ? "alert" : "status"}
                >
                  {ownerDiscoverStatus.text}
                </p>
              )}

              {/* RECEIVED INVITES (SWITCH INTO ANOTHER SPACE) */}
              {receivedInvites.filter((inv) => inv.spaceId !== space.id).length > 0 && (
                <div className="received-invites-box">
                  <label>INVITATIONS FOR YOUR ACCOUNT</label>
                  {receivedInvites
                    .filter((inv) => inv.spaceId !== space.id)
                    .map((inv) => (
                      <div className="received-invite-row" key={inv.id}>
                        <div>
                          <strong>{inv.spaceName || "Shared Space"}</strong>
                          <small>
                            Invited by {inv.invitedByName || "your partner"}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="discover-join-btn"
                          onClick={() => handleAcceptReceivedInvite(inv)}
                          disabled={acceptingInviteId === inv.id}
                        >
                          {acceptingInviteId === inv.id ? "Joining…" : "Accept & Switch"}
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {/* INVITE / RE-INVITE PARTNER SECTION */}
              <div className="invite-section-box">
                {effectivePartner ? (
                  <>
                    <div className="partner-connected-note">
                      <span>♥</span>
                      <p>
                        Your shared world is connected (2/2 members). Memories,
                        tasks and other shared features stay together.
                      </p>
                    </div>

                    {/* FIXED: Owner check hata diya — ab dono members seat free kar sakte hain */}
                    <div className="reinvite-owner-box">
                      <small>
                        Partner lost access to their old account? Free the
                        seat to invite a new email into{" "}
                        <strong>{space.name || "this Space"}</strong> (all
                        shared data stays safe).
                      </small>
                      <button
                        type="button"
                        className="reinvite-seat-btn"
                        onClick={() => setShowRemovePartnerConfirm(true)}
                        disabled={removingPartner}
                      >
                        {removingPartner
                          ? "Freeing seat…"
                          : "Free seat & invite a different account"}
                      </button>
                    </div>
                  </>
                ) : (
                  <form onSubmit={handleInvite} className="invite-form">
                    <label htmlFor="invite-email">Invite your person</label>

                    <input
                      id="invite-email"
                      type="email"
                      value={inviteEmail}
                      onChange={(event) => {
                        setInviteEmail(event.target.value);
                        setInviteStatus("");
                      }}
                      placeholder="their@email.com"
                      autoComplete="email"
                      disabled={inviteBusy}
                      required
                    />

                    <button
                      type="submit"
                      className="auth-submit invite-submit"
                      disabled={inviteBusy}
                    >
                      {inviteBusy ? "Creating invite…" : "Send Invite ♥"}
                    </button>

                    {inviteLink && (
                      <div className="invite-link-box">
                        <label htmlFor="invite-link">
                          PRIVATE INVITE LINK
                        </label>

                        <div className="invite-link-row">
                          <input
                            id="invite-link"
                            value={inviteLink}
                            readOnly
                            onFocus={(event) => event.target.select()}
                          />

                          <button
                            type="button"
                            className="invite-copy-btn"
                            onClick={copyInviteLink}
                          >
                            {copyStatus || "Copy"}
                          </button>
                        </div>

                        <button
                          type="button"
                          className="whatsapp-btn"
                          onClick={shareOnWhatsApp}
                        >
                          Share on WhatsApp ↗
                        </button>
                      </div>
                    )}
                  </form>
                )}

                {inviteStatus && (
                  <p className="invite-status" role="status">
                    {inviteStatus}
                  </p>
                )}

                {!effectivePartner && activeSentInvite && !inviteLink && (
                  <div className="sent-invites-box">
                    <label>ACTIVE PENDING INVITE</label>
                    <div className="sent-invite-row">
                      <div>
                        <strong>{activeSentInvite.invitedEmail}</strong>
                        <small>Pending · Code: {activeSentInvite.id}</small>
                      </div>
                      <div className="sent-invite-actions">
                        <button
                          type="button"
                          className="invite-copy-btn"
                          onClick={() => {
                            const link = `${window.location.origin}/join?invite=${encodeURIComponent(activeSentInvite.id)}`;
                            setInviteLink(link);
                            copyText(link, "Link copied!");
                          }}
                        >
                          Use this link
                        </button>
                        <button
                          type="button"
                          className="invite-cancel-mini"
                          onClick={() => handleCancelSentInvite(activeSentInvite.id)}
                          disabled={cancelBusyId === activeSentInvite.id}
                        >
                          {cancelBusyId === activeSentInvite.id ? "…" : "Cancel"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {sentInvites.length > 0 && (
                  <div className="sent-invites-box">
                    <label>PENDING INVITES YOU SENT</label>
                    {sentInvites.map((inv) => {
                      const link = `${window.location.origin}/join?invite=${encodeURIComponent(inv.id)}`;
                      return (
                        <div className="sent-invite-row" key={inv.id}>
                          <div>
                            <strong>{inv.invitedEmail}</strong>
                            <small>Pending · Code: {inv.id}</small>
                          </div>
                          <div className="sent-invite-actions">
                            <button
                              type="button"
                              className="invite-copy-btn"
                              onClick={() => copyText(link, "Link copied!")}
                            >
                              Copy link
                            </button>
                            <button
                              type="button"
                              className="invite-cancel-mini"
                              onClick={() => handleCancelSentInvite(inv.id)}
                              disabled={cancelBusyId === inv.id}
                            >
                              {cancelBusyId === inv.id ? "…" : "Cancel"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* MANUAL INVITE LINK / CODE BACKUP */}
              <form onSubmit={handleOpenInviteLink} className="manual-invite-form">
                <label htmlFor="manual-invite-code">
                  Have an invite link or code for another Space?
                </label>
                <div className="invite-link-row">
                  <input
                    id="manual-invite-code"
                    type="text"
                    value={manualInviteInput}
                    onChange={(event) => {
                      setManualInviteInput(event.target.value);
                      setManualInviteError("");
                    }}
                    placeholder="Paste invite link or code…"
                  />
                  <button type="submit" className="invite-copy-btn">
                    Open
                  </button>
                </div>
                {manualInviteError && (
                  <p className="invite-status" role="alert">
                    {manualInviteError}
                  </p>
                )}
              </form>

              <button
                type="button"
                className="leave-space-btn"
                onClick={() => setShowLeaveConfirm(true)}
                disabled={spaceBusy}
              >
                Disconnect from this Space
              </button>
            </div>
          ) : (
            <div className="disconnected-space-panel">
              <div className="disconnected-symbol">♡</div>

              <span className="connection-label offline">
                {profile?.spaceId && spaceError ? "ACCESS UNAVAILABLE" : "NOT CONNECTED"}
              </span>

              <h3>
                {profile?.spaceId && spaceError
                  ? "Space access issue"
                  : "Your Space is waiting"}
              </h3>

              <p>
                {profile?.spaceId && spaceError
                  ? spaceError.message
                  : showRejoin
                    ? "Your previous Space is saved. You can reconnect whenever you want."
                    : "You are not connected to a shared Space right now."}
              </p>

              {profile?.spaceId && spaceError ? (
                <button
                  type="button"
                  className="leave-space-btn"
                  onClick={handleLeaveSpace}
                  disabled={spaceBusy}
                >
                  {spaceBusy
                    ? "Disconnecting…"
                    : "Disconnect from unavailable Space"}
                </button>
              ) : showRejoin ? (
                <button
                  type="button"
                  className="rejoin-space-btn"
                  onClick={handleRejoinSpace}
                  disabled={spaceBusy}
                >
                  {spaceBusy
                    ? "Reconnecting…"
                    : "Rejoin My Saved Space ♥"}
                </button>
              ) : (
                <p className="space-empty-hint">
                  Create or join a Space to start sharing your little world.
                </p>
              )}
            </div>
          )}

          {spaceStatus && (
            <p className="space-status" role="status" aria-live="polite">
              {spaceStatus}
            </p>
          )}

          <div className="invite-note">
            <span>🔒</span>
            <span>
              Leaving or logging out does not delete your shared memories
              or Space data.
            </span>
          </div>
        </GlassCard>

        {/* DISCOVER SPACES */}
        <GlassCard
          accent="shared"
          className="settings-card discover-spaces-card"
        >
          <div className="settings-card-top">
            <div>
              <p className="eyebrow">FIND YOUR SPACE</p>
              <h2>Discover Spaces</h2>
            </div>
            <span className="settings-icon">⌕</span>
          </div>

          <p className="settings-description">
            Explore Spaces that their owners have chosen to make discoverable.
          </p>

          <input
            className="space-search-input"
            type="search"
            value={spaceSearch}
            onChange={(event) => setSpaceSearch(event.target.value)}
            placeholder="Search Spaces by name…"
            aria-label="Search discoverable Spaces"
          />

          {discoverLoading ? (
            <div className="discover-empty-state discover-loading-state" role="status">
              <span>♡</span>
              <strong>Loading discoverable Spaces…</strong>
              <p>Checking public Spaces shared by their owners.</p>
            </div>
          ) : discoverError ? (
            <div className="discover-empty-state discover-error-state" role="alert">
              <span>!</span>
              <strong>Could not load Discover Spaces</strong>
              <p>{discoverError}</p>
              <button
                type="button"
                className="discover-retry-btn"
                onClick={() => setDiscoverRetryKey((value) => value + 1)}
              >
                Try again
              </button>
            </div>
          ) : filteredDiscoverableSpaces.length > 0 ? (
            <div className="discover-space-list">
              {filteredDiscoverableSpaces.map((item) => {
                const isCurrent = profile?.spaceId === item.id;
                const isSaved = profile?.savedSpaceId === item.id && !profile?.spaceId;
                const memberCount = Number(item.memberCount || 1);
                const isFull = memberCount >= 2;
                const cannotJoin =
                  Boolean(profile?.spaceId) || isCurrent || (isFull && !isSaved);

                return (
                  <div className="discover-space-item" key={item.id}>
                    <div className="discover-space-avatar">♡</div>
                    <div className="discover-space-copy">
                      <strong>{item.name || "Our Space"}</strong>
                      {item.description && (
                        <p className="discover-space-desc">{item.description}</p>
                      )}
                      <small>
                        {memberCount}/2 members
                        {isCurrent
                          ? " · Your current Space"
                          : isSaved
                            ? " · Previously yours"
                            : isFull
                              ? " · Full"
                              : " · Discoverable"}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="discover-join-btn"
                      onClick={() => handleJoinDiscoverableSpace(item)}
                      disabled={cannotJoin || joinBusyId === item.id}
                    >
                      {joinBusyId === item.id
                        ? isSaved
                          ? "Rejoining…"
                          : "Joining…"
                        : isCurrent
                          ? "Connected"
                          : isSaved
                            ? "Rejoin"
                            : isFull
                              ? "Full"
                              : profile?.spaceId
                                ? "Disconnect first"
                                : "Join"}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="discover-empty-state">
              <span>♡</span>
              <strong>
                {spaceSearch.trim()
                  ? "No matching Spaces"
                  : "No discoverable Spaces yet"}
              </strong>
              <p>
                {spaceSearch.trim()
                  ? "Try another Space name."
                  : "When a Space owner enables discovery, it will appear here."}
              </p>
            </div>
          )}

          {discoverStatus.text && (
            <p
              className={`discover-status ${
                discoverStatus.type ? `is-${discoverStatus.type}` : ""
              }`}
              role={discoverStatus.type === "error" ? "alert" : "status"}
            >
              {discoverStatus.text}
            </p>
          )}

          <p className="discover-privacy-note">
            🔒 Only the Space name, optional description, and member count are shown publicly.
            Private content stays private.
          </p>
        </GlassCard>

        {/* NOTIFICATIONS */}
        <GlassCard accent="shared" className="settings-card">
          <div className="settings-card-top">
            <div>
              <p className="eyebrow">YOUR ALERTS</p>
              <h2>Stay connected</h2>
            </div>
            <span className="settings-icon">⌁</span>
          </div>

          <div className="setting-row">
            <div>
              <strong>Browser notifications</strong>
              <small>Alerts for supported connection and partner activity.</small>
            </div>
            <button
              type="button"
              className={`toggle ${settings.notifications ? "on" : ""}`}
              onClick={() =>
                settings.notifications ? disableNotifications() : enableNotifications()
              }
              disabled={notificationBusy}
              aria-label="Toggle browser notifications"
              aria-pressed={Boolean(settings.notifications)}
            >
              <span />
            </button>
          </div>

          <div className="setting-row">
            <div>
              <strong>Daily reminder</strong>
              <small>A gentle reminder for your daily check-in.</small>
            </div>
            <button
              type="button"
              className={`toggle ${settings.dailyReminder ? "on" : ""}`}
              onClick={() => update({ dailyReminder: !settings.dailyReminder })}
              aria-label="Toggle daily reminder"
              aria-pressed={Boolean(settings.dailyReminder)}
            >
              <span />
            </button>
          </div>

          <label className="time-setting">
            Reminder time
            <input
              type="time"
              value={settings.reminderTime}
              onChange={(event) => update({ reminderTime: event.target.value })}
            />
          </label>

          <div className="setting-row">
            <div>
              <strong>Soft sounds</strong>
              <small>Subtle sounds for supported interactions.</small>
            </div>
            <button
              type="button"
              className={`toggle ${settings.sounds ? "on" : ""}`}
              onClick={() => update({ sounds: !settings.sounds })}
              aria-label="Toggle sounds"
              aria-pressed={Boolean(settings.sounds)}
            >
              <span />
            </button>
          </div>

          {(status || notificationBusy) && (
            <p className="settings-status" role="status" aria-live="polite">
              {notificationBusy ? "Registering this device…" : status}
            </p>
          )}
        </GlassCard>

        {/* PRIVACY */}
        <GlassCard accent="samiha" className="settings-card">
          <div className="settings-card-top">
            <div>
              <p className="eyebrow">YOUR BOUNDARIES</p>
              <h2>Private by nature</h2>
            </div>
            <span className="settings-icon">⌑</span>
          </div>
          <p className="settings-description">
            Your personal information stays under your authenticated
            account, separate from the shared Space.
          </p>
          <div className="privacy-pills">
            <span>🔒 Private diary</span>
            <span>🌸 Private cycle</span>
            <span>🏋️ Private workouts</span>
            <span>♡ Private moods</span>
          </div>
        </GlassCard>

        {/* ACCOUNT */}
        <GlassCard accent="him" className="settings-card account-card">
          <div className="settings-card-top">
            <div>
              <p className="eyebrow">YOUR ACCOUNT</p>
              <h2>Account details</h2>
            </div>
            <span className="settings-icon">◉</span>
          </div>

          <div className="account-identity">
            <div className="account-avatar">
              {(profile?.displayName || user.email || "U").charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>
                {profile?.displayName || user.email?.split("@")[0]}
              </strong>
              <small>{user.email}</small>
            </div>
          </div>

          <button type="button" className="signout-btn" onClick={handleLogout}>
            Log out of this account <span>↗</span>
          </button>

          <p className="logout-hint">
            Your account and saved Space membership will remain safe.
          </p>
        </GlassCard>
      </div>

      {/* LEAVE CONFIRMATION */}
      <AnimatePresence>
        {showLeaveConfirm && (
          <motion.div
            className="space-confirm-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!spaceBusy) setShowLeaveConfirm(false);
            }}
          >
            <motion.div
              className="space-confirm-modal"
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(event) => event.stopPropagation()}
            >
              <span className="confirm-heart">♡</span>
              <p className="eyebrow">YOUR SHARED WORLD</p>
              <h2>Disconnect from this Space?</h2>
              <p>
                You will temporarily disconnect, but your membership and
                shared memories will remain saved. You can rejoin later
                without an invitation.
              </p>
              <button
                type="button"
                className="confirm-leave-btn"
                onClick={handleLeaveSpace}
                disabled={spaceBusy}
              >
                {spaceBusy ? "Disconnecting…" : "Yes, disconnect"}
              </button>
              <button
                type="button"
                className="confirm-cancel-btn"
                onClick={() => setShowLeaveConfirm(false)}
                disabled={spaceBusy}
              >
                Stay connected
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FREE PARTNER SEAT CONFIRMATION */}
      <AnimatePresence>
        {showRemovePartnerConfirm && partner && (
          <motion.div
            className="space-confirm-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!removingPartner) setShowRemovePartnerConfirm(false);
            }}
          >
            <motion.div
              className="space-confirm-modal"
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(event) => event.stopPropagation()}
            >
              <span className="confirm-heart">♡</span>
              <p className="eyebrow">FREE MEMBER SEAT</p>
              <h2>Remove {partner.displayName || partner.email}?</h2>
              <p>
                This frees the second seat in{" "}
                <strong>{space?.name || "this Space"}</strong> so you can
                invite a new account. All memories, voice notes, albums and
                shared data will remain safe and untouched.
              </p>
              <button
                type="button"
                className="confirm-leave-btn"
                onClick={handleRemovePartnerSeat}
                disabled={removingPartner}
              >
                {removingPartner ? "Freeing seat…" : "Yes, free seat"}
              </button>
              <button
                type="button"
                className="confirm-cancel-btn"
                onClick={() => setShowRemovePartnerConfirm(false)}
                disabled={removingPartner}
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}