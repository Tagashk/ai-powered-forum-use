import { useEffect, useState, useSyncExternalStore } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useAuth } from "../../contexts/use-auth.js";
import { useLanguage } from "../../contexts/LanguageContext.jsx";
import Navbar from "../Navbar/Navbar.jsx";
import Sidebar from "../Sidebar/Sidebar.jsx";
import ChatbotWidget from "../ChatbotWidget/ChatbotWidget.jsx";
import styles from "./Layout.module.css";

/** Below this width the sidebar becomes a slide-in drawer (keep in sync with the CSS). */
const MOBILE_QUERY = "(max-width: 767px)";
const COLLAPSED_KEY = "sidebar-collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false; // storage unavailable (private mode, etc.)
  }
}

function useIsMobile() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(MOBILE_QUERY);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

/**
 * Authenticated shell: fixed sidebar + scrollable main column + footer.
 * Add new `pathname` branches below when you introduce more protected routes.
 */
export default function Layout() {
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t } = useLanguage();

  // The dashboard runs edge to edge; other pages keep the capped content width.
  const isWide = location.pathname === "/dashboard";

  // Desktop: collapse to an icon rail (remembered). Phone: slide-in drawer.
  const isMobile = useIsMobile();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerOpen = isMobile && mobileOpen;
  const sidebarExpanded = isMobile ? drawerOpen : !collapsed;

  const toggleSidebar = () => {
    if (isMobile) {
      setMobileOpen((open) => !open);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // ignore: the preference just won't persist
    }
  };
  const closeDrawer = () => setMobileOpen(false);

  // Escape closes the drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  /** Navbar title: keep in sync with routes in `App.jsx`. */
  const getTitle = () => {
    const path = location.pathname;
    if (path === "/dashboard") return t("home");
    if (path === "/my-questions") return t("topics");
    if (path === "/questions/ask") return t("ask");
    if (path.startsWith("/questions/")) return t("discussion");
    if (path.startsWith("/question/")) return t("discussion");
    if (path === "/rag-documents") return t("knowledge");
    if (path === "/saved") return "Saved content";
    if (path === "/leaderboard") return "Leaderboard";
    if (path.startsWith("/messages")) return "Messages";
    if (path.startsWith("/users/")) return "Community profile";
    return t("forum");
  };

  /** One-line context under the title (helps students orient on each screen). */
  const getSubtitle = () => {
    const path = location.pathname;
    if (path === "/dashboard")
      return t("browse_the_feed_search_by_keyword_or_run_ai_similarity_search");
    if (path === "/my-questions")
      return t(
        "questions_you_have_posted_open_any_thread_to_read_replies_or_edit_context",
      );
    if (path === "/questions/ask")
      return t(
        "a_clear_title_and_reproducible_steps_get_faster_more_accurate_answers",
      );
    if (path.startsWith("/questions/"))
      return t(
        "read_the_thread_review_related_topics_and_reply_with_markdown_if_you_can_help",
      );
    if (path === "/rag-documents")
      return t(
        "private_pdf_library_reader_semantic_search_and_ai_answers_with_citations_per_document",
      );
    if (path === "/saved") return "Your private bookmarks and collections.";
    if (path === "/leaderboard")
      return "Recognizing the developers who make this community better.";
    return "";
  };

  return (
    <div
      className={`${styles.layout} ${user ? "" : styles["layout--guest"]} ${
        collapsed ? styles["layout--collapsed"] : ""
      } ${isWide ? styles["layout--wide"] : ""}`}
    >
      {user && (
        <>
          <Sidebar
            collapsed={collapsed}
            mobileOpen={drawerOpen}
            onNavigate={closeDrawer}
            onClose={closeDrawer}
            onToggle={toggleSidebar}
          />
          {drawerOpen && (
            <div
              className={styles.layout__backdrop}
              onClick={closeDrawer}
              aria-hidden
            />
          )}
        </>
      )}
      <div className={styles.layout__content}>
        <Navbar
          key={user?.id ?? user?.userId ?? "guest"}
          title={getTitle()}
          subtitle={getSubtitle()}
          user={user}
          onLogout={logout}
          onToggleSidebar={toggleSidebar}
          sidebarExpanded={sidebarExpanded}
        />
        <main className={styles.layout__main}>
          <div className={styles.layout__mainInner}>
            <Outlet />
          </div>
        </main>

        <footer className={styles.layout__footer}>
          <div className={styles["layout__footer-content"]}>
            <div className={styles["layout__footer-branding"]}>
              <span className={styles["layout__footer-logo"]} aria-hidden>
                <MessageSquare size={12} />
              </span>
              <h4 className={styles["layout__footer-title"]}>Evangadi Forum</h4>
              <span className={styles["layout__footer-copyright"]}>
                © 2026 · For educational use
              </span>
              <p className={styles["layout__footer-tagline"]}>
                Technical Q&A, peer feedback and AI-assisted search for Evangadi
                learners.
              </p>
            </div>
            <nav className={styles["layout__footer-nav"]}>
              <a href="#" className={styles["layout__footer-link"]}>
                About
              </a>
              <a href="#" className={styles["layout__footer-link"]}>
                Privacy
              </a>
              <a href="#" className={styles["layout__footer-link"]}>
                Terms
              </a>
              <a href="#" className={styles["layout__footer-link"]}>
                Contact
              </a>
            </nav>
          </div>
        </footer>
      </div>

      {user && <ChatbotWidget />}
    </div>
  );
}
