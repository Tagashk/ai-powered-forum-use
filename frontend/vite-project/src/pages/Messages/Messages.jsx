import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../contexts/use-auth.js";
import { useMessaging } from "../../contexts/messaging-context.js";
import {
  displayName,
  mergeMessages,
  messageReadStatus,
  messagesService,
  pageHasMore,
} from "../../services/messages/messages.service.js";
import ReportDialog from "./ReportDialog.jsx";
import styles from "./Messages.module.css";

const PAGE_SIZE = 30;
const LIST_PAGE_SIZE = 25;
const unavailable = "This conversation is unavailable.";

export default function Messages() {
  const { conversationId } = useParams();
  const { user } = useAuth();
  const { refreshUnread } = useMessaging();
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [showBlocked, setShowBlocked] = useState(false);
  const refreshList = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let timer;
    let sequence = 0;
    const load = async () => {
      const request = ++sequence;
      try {
        const result = await messagesService.listConversations(search.trim(), {
          page,
          limit: LIST_PAGE_SIZE,
        });
        if (active && request === sequence) {
          setConversations(result.data || []);
          setHasMoreConversations(pageHasMore(result, LIST_PAGE_SIZE));
          setError("");
          setLoading(false);
        }
      } catch {
        if (active && request === sequence) {
          setError("Could not load conversations. Please try again.");
          setLoading(false);
        }
      }
      if (active && request === sequence)
        timer = window.setTimeout(load, document.hidden ? 120000 : 30000);
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) load();
      else timer = window.setTimeout(load, 120000);
    };
    timer = window.setTimeout(load, search ? 300 : 0);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      sequence++;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [search, page, revision]);

  const changePage = (nextPage) => {
    setLoading(true);
    setError("");
    setConversations([]);
    setHasMoreConversations(false);
    setPage(nextPage);
  };

  return (
    <section
      className={styles.page}
      aria-label="Private messages"
      data-private-content
    >
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Your inbox</p>
          <h1>Messages</h1>
          <p>Private conversations with community members.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowBlocked((value) => !value)}
          aria-expanded={showBlocked}
        >
          {showBlocked ? "Close blocked users" : "Blocked users"}
        </button>
      </header>
      {showBlocked && (
        <BlockedUsers
          onChange={() => {
            refreshList();
            refreshUnread();
          }}
        />
      )}
      <div className={styles.shell}>
        <aside className={styles.list} aria-label="Conversations">
          <label htmlFor="conversation-search">Search conversations</label>
          <input
            id="conversation-search"
            type="search"
            value={search}
            onChange={(event) => {
              setLoading(true);
              setError("");
              setConversations([]);
              setHasMoreConversations(false);
              setPage(1);
              setSearch(event.target.value);
            }}
            placeholder="Search by name"
          />
          {loading && <p role="status">Loading conversations…</p>}
          {error && (
            <p role="alert" className={styles.error}>
              {error}{" "}
              <button type="button" onClick={refreshList}>
                Retry
              </button>
            </p>
          )}
          {!loading && !error && !conversations.length && (
            <p className={styles.muted}>
              {search
                ? "No matching conversations."
                : "No conversations yet. Visit a community member’s profile to start one."}
            </p>
          )}
          <ul className={styles.conversations}>
            {conversations.map((conversation) => (
              <li key={conversation.conversationId}>
                <Link
                  className={`${styles.conversation} ${String(conversationId) === String(conversation.conversationId) ? styles.selected : ""}`}
                  to={`/messages/${encodeURIComponent(conversation.conversationId)}`}
                  aria-current={
                    String(conversationId) ===
                    String(conversation.conversationId)
                      ? "page"
                      : undefined
                  }
                >
                  <Avatar user={conversation.otherUser} />
                  <span className={styles.conversationText}>
                    <strong>{displayName(conversation.otherUser)}</strong>
                    <small>
                      {conversation.lastMessage?.deletedAt
                        ? "Message deleted"
                        : conversation.lastMessage?.content ||
                          "Start a conversation"}
                    </small>
                  </span>
                  {Number(conversation.unreadCount) > 0 && (
                    <span
                      className={styles.badge}
                      aria-label={`${conversation.unreadCount} unread messages`}
                    >
                      {conversation.unreadCount}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <div className={styles.pagination} aria-label="Conversation pages">
            <button
              type="button"
              disabled={loading || page === 1}
              onClick={() => changePage(page - 1)}
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              type="button"
              disabled={loading || !hasMoreConversations}
              onClick={() => changePage(page + 1)}
            >
              Next
            </button>
          </div>
        </aside>
        {conversationId ? (
          <Conversation
            key={`${user?.id ?? user?.userId}:${conversationId}`}
            conversationId={conversationId}
            currentUserId={user?.id ?? user?.userId}
            refreshList={refreshList}
            refreshUnread={refreshUnread}
          />
        ) : (
          <div className={styles.empty}>
            <h2>Select a conversation</h2>
            <p>Or visit a community member’s profile to send a message.</p>
            <Link to="/leaderboard">Explore community members</Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Avatar({ user }) {
  const safeAvatar = (() => {
    if (!user?.avatarUrl) return null;
    try {
      const url = new URL(user.avatarUrl, window.location.origin);
      return ["http:", "https:"].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  })();
  return safeAvatar ? (
    <img className={styles.avatar} src={safeAvatar} alt="" />
  ) : (
    <span className={styles.avatar} aria-hidden="true">
      {displayName(user)[0]}
    </span>
  );
}

function BlockedUsers({ onChange }) {
  const [users, setUsers] = useState(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const load = () => setRevision((value) => value + 1);
  useEffect(() => {
    let active = true;
    messagesService
      .blockedUsers({ page, limit: LIST_PAGE_SIZE })
      .then((result) => {
        if (active) {
          const items = result.data || [];
          if (!items.length && page > 1) {
            setPage(page - 1);
            return;
          }
          setUsers(items);
          setHasMore(pageHasMore(result, LIST_PAGE_SIZE));
          setError("");
        }
      })
      .catch(() => {
        if (active) setError("Could not load blocked users.");
      });
    return () => {
      active = false;
    };
  }, [page, revision]);
  const changePage = (nextPage) => {
    setUsers(null);
    setError("");
    setHasMore(false);
    setPage(nextPage);
  };
  const unblock = async (id) => {
    setBusy(String(id));
    setError("");
    try {
      await messagesService.unblockUser(id);
      load();
      onChange();
    } catch {
      setError("Could not unblock this user.");
    } finally {
      setBusy("");
    }
  };
  return (
    <section className={styles.blocked} aria-label="Blocked users">
      <h2>Blocked users</h2>
      {error && (
        <p role="alert" className={styles.error}>
          {error} <button onClick={load}>Retry</button>
        </p>
      )}
      {!users && !error && <p role="status">Loading blocked users…</p>}
      {users && !users.length && <p>No blocked users.</p>}
      {users?.map((person) => {
        const id = person.userId;
        return (
          <div key={id} className={styles.blockedRow}>
            <span>{displayName(person)}</span>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => unblock(id)}
            >
              {busy === String(id) ? "Unblocking…" : "Unblock"}
            </button>
          </div>
        );
      })}
      <div className={styles.pagination} aria-label="Blocked user pages">
        <button
          type="button"
          disabled={!users || Boolean(busy) || page === 1}
          onClick={() => changePage(page - 1)}
        >
          Previous
        </button>
        <span>Page {page}</span>
        <button
          type="button"
          disabled={!users || Boolean(busy) || !hasMore}
          onClick={() => changePage(page + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

function Conversation({
  conversationId,
  currentUserId,
  refreshList,
  refreshUnread,
}) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const sequence = useRef(0);
  const alive = useRef(true);
  const initializedPage = useRef(false);

  useEffect(() => {
    alive.current = true;
    const requestSequence = sequence;
    let timer;
    let stopped = false;
    const load = async () => {
      const request = ++sequence.current;
      try {
        const [detail, page] = await Promise.all([
          messagesService.getConversation(conversationId),
          messagesService.getMessages(conversationId, { limit: PAGE_SIZE }),
        ]);
        if (stopped || request !== sequence.current) return;
        setConversation(detail);
        setMessages((current) => mergeMessages(current, page.data || []));
        if (!initializedPage.current) {
          setHasMore(
            Boolean(
              page.meta?.hasMore ??
              page.meta?.hasNextPage ??
              page.data?.length === PAGE_SIZE,
            ),
          );
          initializedPage.current = true;
        }
        setError("");
        setLoading(false);
        if (!document.hidden) {
          await messagesService.markRead(conversationId);
          if (!stopped && request === sequence.current) {
            refreshUnread();
            refreshList();
          }
        }
      } catch (requestError) {
        if (!stopped && request === sequence.current) {
          if ([403, 404].includes(requestError.response?.status)) {
            setConversation(null);
            setMessages([]);
            setError(unavailable);
          } else
            setError("Could not load this conversation. Please try again.");
          setLoading(false);
        }
      } finally {
        if (!stopped && request === sequence.current)
          timer = window.setTimeout(load, document.hidden ? 120000 : 10000);
      }
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) load();
      else timer = window.setTimeout(load, 120000);
    };
    load();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      alive.current = false;
      requestSequence.current++;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [conversationId, refreshList, refreshUnread, reload]);

  const reloadConversation = () => setReload((value) => value + 1);
  const act = async (operation, success) => {
    setBusy(true);
    setActionError("");
    sequence.current++;
    try {
      const result = await operation();
      if (alive.current) {
        success?.(result);
        refreshList();
        refreshUnread();
      }
    } catch (requestError) {
      if (alive.current)
        setActionError(
          [403, 404].includes(requestError.response?.status)
            ? unavailable
            : requestError.response?.data?.msg ||
                requestError.response?.data?.message ||
                "Action failed. Please try again.",
        );
    } finally {
      if (alive.current) {
        sequence.current++;
        setBusy(false);
        reloadConversation();
      }
    }
  };
  const send = (event) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || content.length > 4000) return;
    act(
      () => messagesService.sendMessage(conversationId, content),
      (result) => {
        if (result) setMessages((current) => mergeMessages(current, [result]));
        setDraft("");
      },
    );
  };
  const loadOlder = async () => {
    if (!messages.length) return;
    setOlderBusy(true);
    setActionError("");
    try {
      const page = await messagesService.getMessages(conversationId, {
        before: messages[0].messageId,
        limit: PAGE_SIZE,
      });
      if (alive.current) {
        setMessages((current) => mergeMessages(page.data || [], current));
        setHasMore(
          Boolean(
            page.meta?.hasMore ??
            page.meta?.hasNextPage ??
            page.data?.length === PAGE_SIZE,
          ),
        );
      }
    } catch {
      if (alive.current) setActionError("Could not load older messages.");
    } finally {
      if (alive.current) setOlderBusy(false);
    }
  };
  const other = conversation?.otherUser;
  return (
    <section className={styles.thread} aria-label="Conversation">
      {loading && <p role="status">Loading conversation…</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {error} <button onClick={reloadConversation}>Retry</button>
        </p>
      )}
      {conversation && (
        <>
          <header className={styles.threadHeader}>
            <div className={styles.identity}>
              <Avatar user={other} />
              <div>
                <h2>
                  <Link to={`/users/${encodeURIComponent(other?.userId)}`}>
                    {displayName(other)}
                  </Link>
                </h2>
                <small>Private conversation</small>
              </div>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setReport({ type: "user", id: other.userId })}
              >
                Report user
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  act(() =>
                    conversation.blockedByMe
                      ? messagesService.unblockUser(other.userId)
                      : messagesService.blockUser(other.userId),
                  )
                }
              >
                {conversation.blockedByMe ? "Unblock" : "Block"}
              </button>
            </div>
          </header>
          {actionError && (
            <p role="alert" className={styles.error}>
              {actionError}
            </p>
          )}
          <div className={styles.history} aria-label="Messages">
            {hasMore && (
              <button type="button" onClick={loadOlder} disabled={olderBusy}>
                {olderBusy ? "Loading…" : "Load older messages"}
              </button>
            )}
            {!messages.length && (
              <p className={styles.muted}>No messages yet.</p>
            )}
            {messages.map((message) => {
              const mine = String(message.senderId) === String(currentUserId);
              return (
                <article
                  className={`${styles.message} ${mine ? styles.mine : ""}`}
                  key={message.messageId}
                >
                  <div className={styles.messageMeta}>
                    <strong>{mine ? "You" : displayName(other)}</strong>
                    <time dateTime={message.createdAt}>
                      {formatTimestamp(message.createdAt)}
                    </time>
                    {message.editedAt && !message.deletedAt && (
                      <span>Edited</span>
                    )}
                    {mine && !message.deletedAt && (
                      <span>{messageReadStatus(message)}</span>
                    )}
                  </div>
                  {edit?.id === message.messageId ? (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const content = edit.content.trim();
                        if (content && content.length <= 4000)
                          act(
                            () =>
                              messagesService.editMessage(
                                message.messageId,
                                content,
                              ),
                            (result) => {
                              if (result)
                                setMessages((current) =>
                                  mergeMessages(current, [result]),
                                );
                              setEdit(null);
                            },
                          );
                      }}
                    >
                      <label htmlFor={`edit-${message.messageId}`}>
                        Edit message
                      </label>
                      <textarea
                        id={`edit-${message.messageId}`}
                        value={edit.content}
                        maxLength={4000}
                        onChange={(event) =>
                          setEdit({ ...edit, content: event.target.value })
                        }
                      />
                      <div className={styles.actions}>
                        <button
                          type="submit"
                          disabled={busy || !edit.content.trim()}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEdit(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className={styles.messageBody}>
                      {message.deletedAt ? "Message deleted" : message.content}
                    </p>
                  )}
                  {!message.deletedAt && (
                    <div className={styles.messageActions}>
                      {mine ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEdit({
                                id: message.messageId,
                                content: message.content,
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (window.confirm("Delete this message?"))
                                act(
                                  () =>
                                    messagesService.deleteMessage(
                                      message.messageId,
                                    ),
                                  (result) => {
                                    if (result)
                                      setMessages((current) =>
                                        mergeMessages(current, [result]),
                                      );
                                  },
                                );
                            }}
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setReport({
                              type: "private_message",
                              id: message.messageId,
                            })
                          }
                        >
                          Report
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          {conversation.messagingAvailable === false ||
          conversation.blockedByMe ? (
            <p className={styles.notice}>
              Messaging is currently unavailable in this conversation.
            </p>
          ) : (
            <form className={styles.composer} onSubmit={send}>
              <label htmlFor="message-draft">Your message</label>
              <textarea
                id="message-draft"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={4000}
                rows={3}
                placeholder="Write a message…"
              />
              <div className={styles.composerFooter}>
                <small>{draft.length}/4000</small>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={busy || !draft.trim()}
                >
                  {busy ? "Sending…" : "Send message"}
                </button>
              </div>
            </form>
          )}
          {report && (
            <ReportDialog
              target={report}
              conversationId={conversationId}
              onClose={() => setReport(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

const formatTimestamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown time" : date.toLocaleString();
};
