import { useState } from "react";
import { Bot, MessageCircle, Pencil, Send, Trash2, X } from "lucide-react";

import { chatbotService } from "../../services/chatbot/chatbot.service.js";
import { listRagDocuments } from "../../services/rag/rag.service.js";
import styles from "./ChatbotWidget.module.css";

const INITIAL_MESSAGE = {
  role: "assistant",
  content:
    "Hi, I am your forum assistant. Ask me about debugging, backend routes, or what to post next.",
};

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState("");
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [sessions, setSessions] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [documentId, setDocumentId] = useState(null);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const rows = await chatbotService.getSessions();
      setSessions(rows);
    } catch (err) {
      setError(err.message || "Unable to load chat sessions.");
    } finally {
      setLoadingSessions(false);
    }
  };

  const openPanel = async () => {
    setOpen(true);
    try {
      const rows = await listRagDocuments();
      setDocuments(rows.filter((item) => item.status === "ready"));
    } catch {
      setDocuments([]);
    }

    if (sessions.length === 0) {
      await loadSessions();
    }
  };

  const startNewChat = () => {
    setSessionId(null);
    setMessages([INITIAL_MESSAGE]);
    setError("");
  };

  const openSession = async (nextSessionId) => {
    setLoadingMessages(true);
    setError("");

    try {
      const loaded = await chatbotService.getSessionMessages(nextSessionId);
      setSessionId(nextSessionId);
      setMessages(
        loaded.length > 0
          ? loaded
          : [
              {
                role: "assistant",
                content: "No messages in this session yet.",
              },
            ],
      );
    } catch (err) {
      setError(err.message || "Unable to load chat messages.");
    } finally {
      setLoadingMessages(false);
    }
  };

  const renameSession = async (targetSession) => {
    const nextTitle = window.prompt(
      "Rename chat session",
      targetSession.title || "",
    );

    if (!nextTitle || !nextTitle.trim()) {
      return;
    }

    try {
      await chatbotService.updateSession(targetSession.session_id, {
        title: nextTitle.trim(),
      });
      await loadSessions();
    } catch (err) {
      setError(err.message || "Unable to rename session.");
    }
  };

  const archiveSession = async (targetSession) => {
    try {
      await chatbotService.updateSession(targetSession.session_id, {
        isArchived: true,
      });

      if (sessionId === targetSession.session_id) {
        startNewChat();
      }

      await loadSessions();
    } catch (err) {
      setError(err.message || "Unable to archive session.");
    }
  };

  const removeSession = async (targetSession) => {
    const ok = window.confirm("Delete this chat session permanently?");
    if (!ok) {
      return;
    }

    try {
      await chatbotService.deleteSession(targetSession.session_id);

      if (sessionId === targetSession.session_id) {
        startNewChat();
      }

      await loadSessions();
    } catch (err) {
      setError(err.message || "Unable to delete session.");
    }
  };

  const send = async () => {
    const userText = input.trim();
    if (!userText || sending) {
      return;
    }

    const userMessage = { role: "user", content: userText };
    const nextMessages = [...messages, userMessage];

    setMessages(nextMessages);
    setInput("");
    setSending(true);
    setError("");

    try {
      const history = nextMessages.slice(-8).map((item) => ({
        role: item.role,
        content: item.content,
      }));

      const response = await chatbotService.sendMessage({
        message: userText,
        history,
        sessionId,
        documentId,
      });

      if (response.sessionId && response.sessionId !== sessionId) {
        setSessionId(response.sessionId);
      }

      await loadSessions();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: response.reply,
          grounded: response.grounded,
          sources: response.sources,
        },
      ]);
    } catch (err) {
      setError(err.message || "Assistant request failed.");
    } finally {
      setSending(false);
    }
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    await send();
  };

  return (
    <div className={styles.chatbot}>
      {open ? (
        <section className={styles.panel}>
          <header className={styles.header}>
            <div className={styles.titleRow}>
              <span className={styles.iconWrap} aria-hidden>
                <Bot size={16} />
              </span>
              <div>
                <h3 className={styles.title}>Forum Assistant</h3>
                <p className={styles.subtitle}>
                  Ask anything about your project
                </p>
              </div>
            </div>
            <button
              type="button"
              className={styles.close}
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </header>

          <div className={styles.sessionsBar}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={startNewChat}
            >
              New chat
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={loadSessions}
              disabled={loadingSessions}
            >
              {loadingSessions ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          <div className={styles.sessionsList}>
            {sessions.slice(0, 6).map((item) => (
              <div key={item.session_id} className={styles.sessionItem}>
                <button
                  type="button"
                  className={`${styles.sessionOpen} ${
                    sessionId === item.session_id
                      ? styles["sessionOpen--active"]
                      : ""
                  }`}
                  onClick={() => openSession(item.session_id)}
                >
                  {item.title || `Session ${item.session_id}`}
                </button>

                <div className={styles.sessionActions}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title="Rename"
                    onClick={() => renameSession(item)}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title="Archive"
                    onClick={() => archiveSession(item)}
                  >
                    A
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title="Delete"
                    onClick={() => removeSession(item)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={styles.documentBar}>
            <label htmlFor="chat-rag-document">Ground answers in PDF</label>
            <select
              id="chat-rag-document"
              value={documentId || ""}
              onChange={(event) =>
                setDocumentId(
                  event.target.value ? Number(event.target.value) : null,
                )
              }
            >
              <option value="">Forum assistant only</option>
              {documents.map((document) => (
                <option key={document.document_id} value={document.document_id}>
                  {document.title}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.messages}>
            {loadingMessages && (
              <article
                className={`${styles.message} ${styles["message--assistant"]}`}
              >
                Loading session messages...
              </article>
            )}

            {messages.map((message, index) => (
              <article
                key={`${message.role}-${index}`}
                className={`${styles.message} ${
                  message.role === "assistant"
                    ? styles["message--assistant"]
                    : styles["message--user"]
                }`}
              >
                {message.content}
                {message.grounded && message.sources?.length > 0 && (
                  <details className={styles.sources}>
                    <summary>PDF sources</summary>
                    {message.sources.map((source, sourceIndex) => (
                      <p key={source.chunkId || sourceIndex}>
                        {source.content}
                      </p>
                    ))}
                  </details>
                )}
              </article>
            ))}

            {sending && (
              <article
                className={`${styles.message} ${styles["message--assistant"]}`}
              >
                Thinking...
              </article>
            )}
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <form className={styles.form} onSubmit={onSubmit}>
            <input
              id="chatbot-question"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your question..."
              className={styles.input}
              disabled={sending}
            />
            <button type="submit" className={styles.send} disabled={sending}>
              <Send size={15} />
            </button>
          </form>
        </section>
      ) : (
        <button type="button" className={styles.fab} onClick={openPanel}>
          <MessageCircle size={18} />
          <span>Assistant</span>
        </button>
      )}
    </div>
  );
}
