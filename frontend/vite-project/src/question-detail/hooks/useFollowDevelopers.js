import { useEffect, useState } from "react";

import { followService } from "../../services/follow/follow.service.js";

// Tracks which developers the current user follows and toggles follows.
export function useFollowDevelopers({
  isAuthenticated,
  currentUserId,
  setError,
}) {
  const [followedDevelopers, setFollowedDevelopers] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    followService
      .getSettings()
      .then((result) => {
        if (active)
          setFollowedDevelopers(
            result.developers.map((developer) => Number(developer.id)),
          );
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, setError]);

  const canFollow = (userId) =>
    Boolean(
      isAuthenticated && userId && Number(userId) !== Number(currentUserId),
    );

  const isFollowing = (userId) => followedDevelopers.includes(Number(userId));

  const toggle = async (developerId) => {
    const id = Number(developerId);
    if (
      !isAuthenticated ||
      !Number.isSafeInteger(id) ||
      id === Number(currentUserId)
    )
      return;
    const next = !followedDevelopers.includes(id);
    setBusy(true);
    setError("");
    try {
      await followService.setDeveloperFollow(id, next);
      setFollowedDevelopers((previous) =>
        next ? [...previous, id] : previous.filter((item) => item !== id),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return { busy, canFollow, isFollowing, toggle };
}
