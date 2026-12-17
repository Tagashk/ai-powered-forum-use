import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Award,
  Camera,
  MessageSquare,
  Pencil,
  Save,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../contexts/use-auth.js";
import { profileService } from "../../services/profile/profile.service.js";
import styles from "./Profile.module.css";

const avatarSource = (profile) => {
  if (profile?.avatarUrl?.startsWith("/")) {
    return `${import.meta.env.VITE_API_BASE_URL || "http://localhost:3777"}${profile.avatarUrl}`;
  }
  return (
    profile?.avatarUrl ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(`${profile?.firstName || "User"} ${profile?.lastName || ""}`)}&background=random`
  );
};

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [tab, setTab] = useState("questions");
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    avatarUrl: "",
    bio: "",
  });
  const [preview, setPreview] = useState("");
  const fileRef = useRef();

  useEffect(() => {
    let active = true;
    profileService
      .getProfile()
      .then((result) => {
        if (!active) return;
        setData(result);
        setForm({
          firstName: result.profile.firstName || "",
          lastName: result.profile.lastName || "",
          avatarUrl: result.profile.avatarUrl?.startsWith("/")
            ? ""
            : result.profile.avatarUrl || "",
          bio: result.profile.bio || "",
        });
      })
      .catch((requestError) => active && setError(requestError.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const applyResult = (result) => {
    setData(result);
    const profile = result.profile;
    setForm({
      firstName: profile.firstName || "",
      lastName: profile.lastName || "",
      avatarUrl: profile.avatarUrl?.startsWith("/")
        ? ""
        : profile.avatarUrl || "",
      bio: profile.bio || "",
    });
    if (updateUser)
      updateUser({
        ...user,
        firstName: profile.firstName,
        lastName: profile.lastName,
        avatarUrl: profile.avatarUrl,
        avatar: profile.avatarUrl,
        bio: profile.bio,
      });
  };

  if (loading)
    return (
      <div className={styles.state} role="status">
        Loading profile…
      </div>
    );
  if (!data)
    return (
      <div className={styles.stateError} role="alert">
        {error || "Unable to load your profile."}
      </div>
    );

  const profile = data.profile;

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        bio: form.bio.trim(),
      };
      if (form.avatarUrl.trim()) payload.avatarUrl = form.avatarUrl.trim();
      applyResult(await profileService.updateProfile(payload));
      setEditing(false);
      setSuccess("Profile updated successfully.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    setSuccess("");
    const formData = new FormData();
    formData.append("avatar", file);
    try {
      applyResult(await profileService.uploadAvatar(formData));
      setPreview("");
      setSuccess("Profile picture updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploading(false);
    }
  };

  const removeAvatar = async () => {
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      applyResult(await profileService.removeAvatar());
      setSuccess("Profile picture removed.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <main className={styles.profile}>
      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className={styles.alertSuccess} role="status">
          {success}
        </div>
      )}
      <section className={styles.hero}>
        <div className={styles.avatarWrap}>
          <img
            className={styles.avatar}
            src={preview || avatarSource(profile)}
            alt={`${profile.firstName} ${profile.lastName}`}
          />
          <button
            type="button"
            className={styles.camera}
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            aria-label="Change profile picture"
          >
            <Camera size={17} />
          </button>
          <input
            ref={fileRef}
            className={styles.fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={uploadAvatar}
          />
        </div>
        <div className={styles.identity}>
          <p className={styles.eyebrow}>Your profile</p>
          <h1>
            {profile.firstName} {profile.lastName}
          </h1>
          <p>{profile.bio || "No bio added yet."}</p>
        </div>
        <button
          type="button"
          className={styles.editButton}
          onClick={() => {
            setEditing((value) => !value);
            setError("");
            setSuccess("");
          }}
        >
          <Pencil size={16} />
          {editing ? "Cancel" : "Edit profile"}
        </button>
      </section>

      {profile.avatarUrl && (
        <button
          type="button"
          className={styles.removeAvatar}
          onClick={removeAvatar}
          disabled={uploading}
        >
          <Trash2 size={15} />
          Remove picture
        </button>
      )}

      {editing && (
        <form className={styles.form} onSubmit={saveProfile}>
          <label>
            First name
            <input
              value={form.firstName}
              maxLength={50}
              onChange={(event) =>
                setForm({ ...form, firstName: event.target.value })
              }
            />
          </label>
          <label>
            Last name
            <input
              value={form.lastName}
              maxLength={50}
              onChange={(event) =>
                setForm({ ...form, lastName: event.target.value })
              }
            />
          </label>
          <label>
            Avatar URL
            <input
              value={form.avatarUrl}
              maxLength={2048}
              placeholder="https://example.com/avatar.jpg"
              onChange={(event) =>
                setForm({ ...form, avatarUrl: event.target.value })
              }
            />
          </label>
          <label className={styles.bio}>
            Bio
            <textarea
              value={form.bio}
              maxLength={500}
              rows={4}
              onChange={(event) =>
                setForm({ ...form, bio: event.target.value })
              }
            />
            <span>{form.bio.length}/500</span>
          </label>
          <button type="submit" className={styles.saveButton} disabled={saving}>
            <Save size={16} />
            {saving ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}

      <section className={styles.stats}>
        <div>
          <strong>{Number(data?.stats?.questions) || 0}</strong>
          <span>Questions</span>
        </div>
        <div>
          <strong>{Number(data?.stats?.answers) || 0}</strong>
          <span>Answers</span>
        </div>
        <div>
          <strong>{Number(data?.stats?.reputation) || 0}</strong>
          <span>Reputation</span>
        </div>
      </section>
      <section
        className={styles.achievements}
        aria-labelledby="achievements-title"
      >
        <div className={styles.achievementsHeading}>
          <Award size={20} />
          <div>
            <h2 id="achievements-title">Achievements</h2>
            <p>
              {Number(data?.stats?.acceptedAnswers) || 0} accepted answers ·{" "}
              {Number(data?.stats?.helpfulVotes) || 0} helpful votes
            </p>
          </div>
        </div>
        {data.badges?.length ? (
          <ul className={styles.badges}>
            {data.badges.map((badge) => (
              <li key={badge.code} title={badge.description}>
                <Award size={18} />
                <span>
                  <strong>{badge.name}</strong>
                  <small>{badge.description}</small>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.noBadges}>
            Badges you earn through helpful contributions will appear here.
          </p>
        )}
      </section>
      <section className={styles.content}>
        <nav className={styles.tabs}>
          <button
            type="button"
            className={tab === "questions" ? styles.active : ""}
            onClick={() => setTab("questions")}
          >
            Questions
          </button>
          <button
            type="button"
            className={tab === "answers" ? styles.active : ""}
            onClick={() => setTab("answers")}
          >
            Answers
          </button>
        </nav>
        {tab === "questions" ? (
          <ul className={styles.list}>
            {data.questions.map((item) => (
              <li key={item.id}>
                <Link to={`/questions/${item.questionHash}`}>
                  <MessageSquare size={16} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.answerCount} answers</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ul className={styles.list}>
            {data.answers.map((item) => (
              <li key={item.id}>
                <Link to={`/questions/${item.question.questionHash}`}>
                  <MessageSquare size={16} />
                  <span>
                    <strong>{item.question.title}</strong>
                    <small>{item.content}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
