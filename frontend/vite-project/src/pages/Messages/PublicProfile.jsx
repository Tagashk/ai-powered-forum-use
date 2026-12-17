import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../contexts/use-auth.js";
import {
  displayName,
  messagesService,
} from "../../services/messages/messages.service.js";
import styles from "./Messages.module.css";

export default function PublicProfile() {
  const { userId } = useParams();
  return <ProfileForUser key={userId} userId={userId} />;
}

function ProfileForUser({ userId }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    messagesService
      .publicProfile(userId)
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch(() => {
        if (active) setError("This profile is unavailable.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      const conversation = await messagesService.createConversation(
        profile.userId,
      );
      navigate(`/messages/${encodeURIComponent(conversation.conversationId)}`);
    } catch {
      setError("Messaging is unavailable for this user.");
    } finally {
      setBusy(false);
    }
  };
  const own = user && String(user.id ?? user.userId) === String(userId);
  return (
    <section className={styles.profile}>
      {loading ? (
        <p role="status">Loading profile…</p>
      ) : profile ? (
        <>
          <div className={styles.profileHead}>
            {profile.avatarUrl && /^https?:\/\//i.test(profile.avatarUrl) ? (
              <img
                className={styles.avatarLarge}
                src={profile.avatarUrl}
                alt=""
              />
            ) : (
              <span className={styles.avatarLarge} aria-hidden="true">
                {displayName(profile)[0]}
              </span>
            )}
            <div>
              <p className={styles.eyebrow}>Community member</p>
              <h1>{displayName(profile)}</h1>
              <p>{profile.bio || "No bio yet."}</p>
            </div>
          </div>
          {!own &&
            (user ? (
              <button
                className={styles.primary}
                onClick={start}
                disabled={busy}
              >
                {busy ? "Opening…" : "Message"}
              </button>
            ) : (
              <Link
                className={styles.primaryLink}
                to="/auth"
                state={{ from: location }}
              >
                Sign in to message
              </Link>
            ))}
        </>
      ) : null}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
