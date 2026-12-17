import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "./use-auth.js";
import { MessagingContext } from "./messaging-context.js";
import { messagesService } from "../services/messages/messages.service.js";

export function MessagingProvider({ children }) {
  const { user } = useAuth();
  return (
    <MessagingSession
      key={user?.id ?? user?.userId ?? "guest"}
      authenticated={Boolean(user)}
    >
      {children}
    </MessagingSession>
  );
}

function MessagingSession({ children, authenticated }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const sequence = useRef(0);
  const location = useLocation();
  const refreshUnread = useCallback(async () => {
    if (!authenticated) return;
    const request = ++sequence.current;
    try {
      const count = await messagesService.unreadCount();
      if (request === sequence.current)
        setUnreadCount(Math.max(0, Number(count) || 0));
    } catch {
      // Keep the last known count on transient failures.
    }
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) return undefined;
    const requestSequence = sequence;
    let timer;
    let stopped = false;
    const poll = async () => {
      await refreshUnread();
      if (!stopped)
        timer = window.setTimeout(poll, document.hidden ? 120000 : 30000);
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) refreshUnread();
      timer = window.setTimeout(poll, document.hidden ? 120000 : 30000);
    };
    poll();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      requestSequence.current++;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authenticated, refreshUnread, location.pathname]);

  return (
    <MessagingContext.Provider value={{ unreadCount, refreshUnread }}>
      {children}
    </MessagingContext.Provider>
  );
}
