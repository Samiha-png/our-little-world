import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import AnimatedBackground from "../components/AnimatedBackground";
import GlassCard from "../components/GlassCard";
import {
  createSpace,
  listenToMyInvites,
  acceptInvite,
  rejoinSavedSpace,
  listenDiscoverableSpaces,
  joinDiscoverableSpace,
  parseInviteId,
} from "../services/space";
import { signOutUser } from "../services/auth";
import "./Auth.css";

export default function SpaceGate({ user, profile }) {
  const navigate = useNavigate();
  const [spaceName, setSpaceName] = useState("Our Space");
  const [invites, setInvites] = useState([]);
  const [inviteInput, setInviteInput] = useState("");
  const [discoverableSpaces, setDiscoverableSpaces] = useState([]);
  const [discoverSearch, setDiscoverSearch] = useState("");
  const [discoverError, setDiscoverError] = useState("");
  const [busy, setBusy] = useState(false);
  const [joinBusyId, setJoinBusyId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.email) return undefined;
    return listenToMyInvites(user.email, setInvites);
  }, [user?.email]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    return listenDiscoverableSpaces(
      (spaces) => {
        setDiscoverableSpaces(spaces);
        setDiscoverError("");
      },
      (err) => {
        setDiscoverableSpaces([]);
        setDiscoverError(
          err?.code === "permission-denied"
            ? "Could not load Discover Spaces (publish latest firestore.rules)."
            : err?.message || "Could not load discoverable Spaces."
        );
      }
    );
  }, [user?.uid]);

  const displayName =
    profile?.displayName || user.displayName || user.email.split("@")[0];

  const filteredSpaces = discoverableSpaces.filter((item) => {
    const q = discoverSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.name || "Our Space").toLowerCase().includes(q) ||
      (item.description || "").toLowerCase().includes(q)
    );
  });

  async function handleCreate(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createSpace(user.uid, user.email, displayName, spaceName);
    } catch (err) {
      setError(err.message || "Couldn't create your Space.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAccept(invite) {
    setBusy(true);
    setError("");
    try {
      await acceptInvite(invite.id, user.uid, user.email, displayName);
    } catch (err) {
      setError(err.message || "Couldn't accept that invite.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRejoinSaved() {
    if (!user?.uid || busy) return;
    setBusy(true);
    setError("");
    try {
      await rejoinSavedSpace(user.uid);
    } catch (err) {
      setError(err.message || "Couldn't reconnect to your saved Space.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinDiscoverable(item) {
    if (!item?.id || !user?.uid || joinBusyId) return;
    setJoinBusyId(item.id);
    setError("");
    try {
      if (profile?.savedSpaceId === item.id) {
        await rejoinSavedSpace(user.uid);
      } else {
        await joinDiscoverableSpace(item.id, user.uid, user.email, displayName);
      }
    } catch (err) {
      setError(err.message || "Couldn't join that Space.");
    } finally {
      setJoinBusyId("");
    }
  }

  function handleOpenInvite(e) {
    e.preventDefault();
    const code = parseInviteId(inviteInput);
    if (!code) {
      setError("Paste a valid invite link or code first.");
      return;
    }
    setError("");
    navigate(`/join?invite=${encodeURIComponent(code)}`);
  }

  return (
    <div className="app-shell">
      <AnimatedBackground variant="shared" />
      <div className="auth-screen">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="auth-intro"
        >
          <p className="eyebrow">one last step</p>
          <h1 className="editorial-heading">
            let's build <em>your world</em>
          </h1>
        </motion.div>

        {/* REJOIN SAVED SPACE */}
        {profile?.savedSpaceId && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
          >
            <GlassCard className="auth-card" accent="shared">
              <p className="eyebrow">welcome back</p>
              <h3 style={{ marginTop: 6, marginBottom: 8 }}>
                Rejoin your saved Space
              </h3>
              <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14 }}>
                Your previous Space is still saved safely with all your shared memories.
              </p>
              <button
                type="button"
                className="auth-submit"
                style={{ marginTop: 0 }}
                disabled={busy}
                onClick={handleRejoinSaved}
              >
                {busy ? "Reconnecting…" : "Rejoin My Saved Space ♥"}
              </button>
            </GlassCard>
          </motion.div>
        )}

        {/* RECEIVED EMAIL INVITES */}
        {invites.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <GlassCard className="auth-card" accent="gold">
              <h3 style={{ marginBottom: 10 }}>You've been invited</h3>
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <span style={{ fontSize: 14, color: "var(--text-secondary)" }}>
                    {inv.invitedByName} invited you to "{inv.spaceName}"
                  </span>
                  <button
                    className="auth-submit"
                    style={{ marginTop: 0, padding: "8px 16px" }}
                    disabled={busy}
                    onClick={() => handleAccept(inv)}
                  >
                    Join
                  </button>
                </div>
              ))}
            </GlassCard>
          </motion.div>
        )}

        {/* JOIN WITH INVITE LINK OR CODE */}
        <motion.div
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14 }}
        >
          <GlassCard className="auth-card" accent="shared">
            <h3 style={{ marginBottom: 10 }}>Join with an invite link or code</h3>
            <form onSubmit={handleOpenInvite} className="auth-form">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="Paste invite link or code…"
              />
              <button type="submit" className="auth-submit" disabled={busy}>
                Open Invite ♥
              </button>
            </form>
          </GlassCard>
        </motion.div>

        {/* DISCOVER SPACES */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
        >
          <GlassCard className="auth-card" accent="shared">
            <h3 style={{ marginBottom: 8 }}>Discover Spaces</h3>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
              Find a Space whose owner enabled discovery.
            </p>
            <input
              type="search"
              value={discoverSearch}
              onChange={(e) => setDiscoverSearch(e.target.value)}
              placeholder="Search Spaces by name…"
              style={{ width: "100%", marginBottom: 12 }}
            />
            {discoverError ? (
              <p className="auth-error">{discoverError}</p>
            ) : filteredSpaces.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filteredSpaces.map((item) => {
                  const isSaved = profile?.savedSpaceId === item.id;
                  const count = Number(item.memberCount || 1);
                  const isFull = count >= 2;
                  return (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 12,
                        border: "1px solid rgba(255,255,255,0.1)",
                        background: "rgba(255,255,255,0.03)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 14 }}>
                          {item.name || "Our Space"}
                        </strong>
                        <small style={{ color: "var(--text-muted)", fontSize: 11 }}>
                          {count}/2 members
                          {isSaved ? " · Previously yours" : isFull ? " · Full" : ""}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="auth-submit"
                        style={{ marginTop: 0, padding: "7px 14px", width: "auto" }}
                        disabled={Boolean(joinBusyId) || (isFull && !isSaved)}
                        onClick={() => handleJoinDiscoverable(item)}
                      >
                        {joinBusyId === item.id
                          ? "Joining…"
                          : isSaved
                            ? "Rejoin"
                            : isFull
                              ? "Full"
                              : "Join"}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                No discoverable Spaces found right now.
              </p>
            )}
          </GlassCard>
        </motion.div>

        {/* CREATE A NEW SPACE */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22 }}
        >
          <GlassCard className="auth-card" accent="shared">
            <h3 style={{ marginBottom: 14 }}>Create a new Space</h3>
            <form onSubmit={handleCreate} className="auth-form">
              <input
                type="text"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="Space name"
              />
              {error && <p className="auth-error">{error}</p>}
              <button type="submit" className="auth-submit" disabled={busy}>
                {busy ? "Creating…" : "Create Our Space"}
              </button>
            </form>
            <button
              type="button"
              onClick={() => signOutUser()}
              style={{ marginTop: 14, fontSize: 12, color: "var(--text-muted)" }}
            >
              Sign out
            </button>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  );
}
