import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Search, LogOut, Sparkles, PanelLeft, Bell } from "lucide-react";
import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../../services/notification/notification.service.js";
import { useLanguage } from "../../contexts/LanguageContext.jsx";
import styles from "./Navbar.module.css";

/** The backend rejects semantic queries shorter than this (GET /api/questions/search). */
const MIN_SEMANTIC_LENGTH = 5;

/**
 * Top bar: page title, debounced text search → `/dashboard?q=…`, optional AI semantic search.
 * Search state is driven by the URL on the dashboard so bookmarks and refresh keep context.
 */
export default function Navbar({
  title,
  subtitle,
  user,
  onLogout,
  onToggleSidebar,
  sidebarExpanded = true,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Initialize searchTerm from URL if we are already on the dashboard
  const [searchTerm, setSearchTerm] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get("q") || params.get("semantic") || "";
  });

  // Keep input in sync with URL if it changes externally
  useEffect(() => {
    const nextSearchTerm =
      location.pathname === "/dashboard"
        ? new URLSearchParams(location.search).get("q") ||
          new URLSearchParams(location.search).get("semantic") ||
          ""
        : "";

    queueMicrotask(() => setSearchTerm(nextSearchTerm));
  }, [location.search, location.pathname]);

  // Debounced keyword search: updates `?q=` on the dashboard (500ms quiet period).
  useEffect(() => {
    if (location.pathname !== "/dashboard") {
      return;
    }

    const delayDebounceFn = setTimeout(() => {
      if (searchTerm.trim() !== "") {
        navigate(`/dashboard?q=${encodeURIComponent(searchTerm)}`);
      } else if (!new URLSearchParams(location.search).get("semantic")) {
        navigate("/dashboard");
      }
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm, navigate, location.pathname, location.search]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;

    const load = async () => {
      try {
        const result = await listNotifications();
        if (active) {
          setNotifications(result.notifications);
          setUnreadCount(result.unreadCount);
        }
      } catch {
        // Keep the navbar usable if notifications are temporarily unavailable.
      }
    };

    load();
    const intervalId = window.setInterval(load, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [user]);

  const handleNotificationOpen = () => {
    setNotificationsOpen((open) => !open);
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead();
    setUnreadCount(0);
    setNotifications((items) => items.map((item) => ({ ...item, is_read: 1 })));
  };

  const handleNotificationClick = async (notification) => {
    if (!notification.is_read) {
      try {
        await markNotificationRead(notification.notification_id);
        setUnreadCount((count) => Math.max(0, count - 1));
        setNotifications((items) =>
          items.map((item) =>
            item.notification_id === notification.notification_id
              ? { ...item, is_read: 1 }
              : item,
          ),
        );
      } catch {
        // Navigation remains available if marking the notification fails.
      }
    }

    const conversationId =
      notification.conversation_id ?? notification.conversationId;
    if (notification.type === "private_message" && conversationId != null) {
      navigate(`/messages/${encodeURIComponent(conversationId)}`);
      setNotificationsOpen(false);
    } else if (notification.question_hash) {
      navigate(`/questions/${notification.question_hash}`);
      setNotificationsOpen(false);
    }
  };

  const handleSemanticSearch = (e) => {
    e.preventDefault();
    if (searchTerm.trim().length >= MIN_SEMANTIC_LENGTH) {
      navigate(`/dashboard?semantic=${encodeURIComponent(searchTerm)}`);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      navigate(`/dashboard?q=${encodeURIComponent(searchTerm)}`);
    }
  };

  return (
    <header className={styles.navbar} data-translator-anchor>
      <div className={styles.navbar__lead}>
        {onToggleSidebar && (
          <button
            type="button"
            className={styles.navbar__menu}
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar"
            aria-expanded={sidebarExpanded}
            aria-controls="app-sidebar"
          >
            <PanelLeft size={20} />
          </button>
        )}
        <div className={styles.navbar__titleBlock}>
          <h2 className={styles.navbar__pageTitle}>{title}</h2>
          {subtitle ? (
            <p className={styles.navbar__pageSubtitle}>{subtitle}</p>
          ) : null}
        </div>
      </div>

      {user && (
        <form className={styles.navbar__search} onSubmit={handleSearchSubmit}>
          <div className={styles["navbar__search-icon"]}>
            <Search size={16} />
          </div>
          <input
            id="search"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t("search")}
            className={styles["navbar__search-input"]}
            aria-label={t("search")}
          />
          {searchTerm.trim().length >= MIN_SEMANTIC_LENGTH && (
            <button
              type="button"
              onClick={handleSemanticSearch}
              className={styles["navbar__semantic-button"]}
              title="Use AI Semantic Search"
            >
              <Sparkles size={14} />
              <span className={styles["navbar__semantic-text"]}>
                {t("aiSearch")}
              </span>
            </button>
          )}
        </form>
      )}

      <div className={styles.navbar__actions}>
        {!user && (
          <Link
            to="/auth"
            state={{ from: location }}
            className={styles.navbar__signIn}
          >
            Sign in
          </Link>
        )}
        {user && (
          <div className={styles.notificationWrap}>
            <button
              type="button"
              className={styles.navbar__notification}
              onClick={handleNotificationOpen}
              aria-label="Notifications"
              aria-expanded={notificationsOpen}
            >
              <Bell size={20} />
              {unreadCount > 0 && (
                <span className={styles.notificationBadge}>{unreadCount}</span>
              )}
            </button>

            {notificationsOpen && (
              <div className={styles.notificationDropdown}>
                <div className={styles.notificationHeader}>
                  <strong>Notifications</strong>
                  {unreadCount > 0 && (
                    <button type="button" onClick={handleMarkAllRead}>
                      Mark all read
                    </button>
                  )}
                </div>

                <div className={styles.notificationList}>
                  {notifications.length === 0 ? (
                    <p className={styles.notificationEmpty}>
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.map((notification) => {
                      const actor =
                        [notification.first_name, notification.last_name]
                          .filter(Boolean)
                          .join(" ") || "A community member";
                      const message =
                        notification.type === "private_message"
                          ? `${actor} sent you a private message`
                          : notification.type === "answer"
                            ? `${actor} answered your question`
                            : notification.type === "comment"
                              ? `${actor} commented on your answer`
                              : notification.type === "accepted"
                                ? `${actor} accepted your answer`
                                : `${actor} voted for your answer`;

                      return (
                        <button
                          type="button"
                          key={notification.notification_id}
                          className={`${styles.notificationItem}${notification.is_read ? "" : ` ${styles.notificationUnread}`}`}
                          onClick={() => handleNotificationClick(notification)}
                        >
                          <strong>{message}</strong>
                          {notification.question_title && (
                            <span>{notification.question_title}</span>
                          )}
                          <small>
                            {new Date(notification.created_at).toLocaleString()}
                          </small>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className={styles.navbar__user}>
          <span className={styles["navbar__user-name"]}>
            {user ? `${user.firstName} ${user.lastName}` : t("guest")}
          </span>
          <div className={styles["navbar__user-avatar"]}>
            <img
              src={
                user?.avatar ||
                `https://ui-avatars.com/api/?name=${
                  user?.firstName || "User"
                }+${user?.lastName || ""}&background=random`
              }
              alt="avatar"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
        {user && (
          <button
            type="button"
            className={styles.navbar__logout}
            onClick={onLogout}
            aria-label="Logout"
            title="Logout"
          >
            <LogOut size={20} />
          </button>
        )}
      </div>
    </header>
  );
}
