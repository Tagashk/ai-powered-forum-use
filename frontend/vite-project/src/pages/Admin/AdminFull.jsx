import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Library,
  MessageSquare,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import Pagination from "../../components/Pagination/Pagination.jsx";
import useActionDialog from "../../components/ActionDialog/useActionDialog.jsx";
import { useAuth } from "../../contexts/use-auth.js";
import { adminService } from "../../services/admin/admin.service.js";
import AdminAnalytics from "./AdminAnalytics.jsx";
import styles from "./AdminSource.module.css";

const TABS = [
  { id: "analytics", label: "Analytics", icon: Activity },
  { id: "users", label: "Users", icon: Users, adminOnly: true },
  { id: "questions", label: "Questions", icon: MessageSquare },
  { id: "answers", label: "Answers", icon: Activity },
  { id: "documents", label: "Documents", icon: Library, adminOnly: true },
  { id: "reports", label: "Reports", icon: AlertTriangle },
  { id: "audit", label: "Audit logs", icon: ShieldCheck },
];

const LIMIT = 10;

export default function AdminFull() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isModerator = user?.role === "moderator";
  const allowedTabs = TABS.filter((tab) => !tab.adminOnly || isAdmin);
  const [selectedTab, setSelectedTab] = useState(() =>
    isModerator ? "reports" : isAdmin ? "users" : "reports",
  );
  const activeTab =
    !isAdmin && (selectedTab === "users" || selectedTab === "documents")
      ? "reports"
      : selectedTab;
  const [overview, setOverview] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState(null);
  const [privateEvidence, setPrivateEvidence] = useState(null);
  const [reload, setReload] = useState(0);
  const [dialog, ask] = useActionDialog();

  useEffect(() => {
    let cancelled = false;
    adminService
      .getOverview()
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (activeTab === "analytics") {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        let data = [];
        if (activeTab === "users") data = await adminService.getUsers();
        if (activeTab === "questions") data = await adminService.getQuestions();
        if (activeTab === "answers") data = await adminService.getAnswers();
        if (activeTab === "documents") data = await adminService.getDocuments();
        if (activeTab === "reports") data = await adminService.getReports();
        if (activeTab === "audit")
          data = await adminService.getAuditLogs({ limit: 200 });
        if (!cancelled) setRows(Array.isArray(data) ? data : []);
      } catch (requestError) {
        if (!cancelled)
          setError(requestError.message || `Unable to load ${activeTab}.`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [activeTab, reload, isAdmin]);

  const changeTab = (tab) => {
    setSelectedTab(tab);
    setPage(1);
    setPrivateEvidence(null);
  };

  const filteredRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (status !== "all") {
        const rowStatus = String(
          row.status || row.account_status || row.moderation_status || "",
        ).toLowerCase();
        if (rowStatus !== status) return false;
      }
      if (!needle) return true;
      return JSON.stringify(row).toLowerCase().includes(needle);
    });
  }, [rows, search, status]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / LIMIT));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice(
    (safePage - 1) * LIMIT,
    safePage * LIMIT,
  );

  const refresh = () => setReload((value) => value + 1);

  const moderateContent = async (kind, id, action) => {
    const confirmed = await ask({
      title: `${action[0].toUpperCase()}${action.slice(1)} this ${kind}?`,
      message: "This change is recorded in the moderation audit log.",
      confirmLabel: action === "deleted" ? "Delete" : action,
      tone: action === "deleted" ? "danger" : "primary",
      fields: [
        {
          name: "note",
          label: "Moderation note",
          type: "textarea",
          required: true,
          maxLength: 500,
        },
      ],
    });
    if (!confirmed) return;
    try {
      setBusy(`${kind}-${id}-${action}`);
      if (kind === "question")
        await adminService.moderateQuestion(id, {
          action,
          note: confirmed.note,
        });
      else
        await adminService.moderateAnswer(id, { action, note: confirmed.note });
      refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  };

  const changeAccount = async (row, state) => {
    const confirmed = await ask({
      title: `${state[0].toUpperCase()}${state.slice(1)} account`,
      message: `Change ${row.first_name} ${row.last_name}'s account state?`,
      confirmLabel: state,
      tone: state === "active" ? "primary" : "danger",
      fields:
        state === "suspended"
          ? [
              {
                name: "reason",
                label: "Suspension reason",
                type: "textarea",
                required: true,
                maxLength: 255,
              },
              {
                name: "suspensionDays",
                label: "Suspension length (days)",
                type: "number",
                required: true,
                defaultValue: 7,
              },
            ]
          : state === "banned"
            ? [
                {
                  name: "reason",
                  label: "Ban reason",
                  type: "textarea",
                  required: true,
                  maxLength: 255,
                },
              ]
            : [
                {
                  name: "reason",
                  label: "Reason",
                  type: "textarea",
                  required: true,
                  defaultValue: "Account restored by administrator",
                  maxLength: 255,
                },
              ],
    });
    if (!confirmed) return;
    await adminService.updateUserAccountState(row.user_id, {
      state,
      reason: confirmed.reason,
      suspensionDays: confirmed.suspensionDays,
    });
    refresh();
  };

  const changeRole = async (row, role) => {
    const confirmed = await ask({
      title: "Change user role",
      message: `Set ${row.first_name} ${row.last_name} as ${role}?`,
      confirmLabel: "Change role",
    });
    if (!confirmed) return;
    await adminService.updateUserRole(row.user_id, role);
    refresh();
  };

  const openUserDetail = async (row) => {
    try {
      setSelectedUser({ user: row, loading: true, detail: null });
      const detail = await adminService.getUserDetail(row.user_id);
      setSelectedUser({ user: row, loading: false, detail });
    } catch (requestError) {
      setSelectedUser({
        user: row,
        loading: false,
        detail: null,
        error: requestError.message,
      });
    }
  };

  const reviewReport = async (report, statusToSet, action) => {
    const confirmed = await ask({
      title:
        statusToSet === "dismissed"
          ? "Dismiss report"
          : `Resolve report — ${action}`,
      message: `Review report #${report.report_id}`,
      confirmLabel: statusToSet === "dismissed" ? "Dismiss" : "Resolve",
      tone: statusToSet === "dismissed" ? "primary" : "danger",
      fields: [
        {
          name: "note",
          label: "Review note",
          type: "textarea",
          required: true,
          maxLength: 500,
        },
        ...(action === "suspend"
          ? [
              {
                name: "suspensionDays",
                label: "Suspension length (days)",
                type: "number",
                required: true,
                defaultValue: 7,
              },
            ]
          : []),
      ],
    });
    if (!confirmed) return;
    try {
      await adminService.reviewReport(report.report_id, {
        status: statusToSet,
        action,
        note: confirmed.note,
        suspensionDays: confirmed.suspensionDays,
      });
      refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openPrivateEvidence = async (reportId) => {
    setPrivateEvidence({ reportId, loading: true });
    try {
      const data = await adminService.getPrivateReportEvidence(reportId);
      setPrivateEvidence((current) =>
        current?.reportId === reportId ? { reportId, data } : current,
      );
    } catch (requestError) {
      setPrivateEvidence((current) =>
        current?.reportId === reportId
          ? { reportId, error: requestError.message }
          : current,
      );
    }
  };

  const counts = overview?.counts || {};

  if (!isAdmin && !isModerator) {
    return (
      <main className={styles.page}>
        <div className={styles.denied}>
          <ShieldCheck size={32} />
          <h1>Staff access required</h1>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      {dialog}
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Moderation</span>
          <h1>{isModerator ? "Moderation Center" : "Forum Control Center"}</h1>
        </div>
      </header>

      <section className={styles.metrics}>
        {isAdmin && (
          <button type="button" onClick={() => changeTab("users")}>
            <Users />
            <span>Users</span>
            <strong>{counts.user_count || 0}</strong>
          </button>
        )}
        <button type="button" onClick={() => changeTab("questions")}>
          <MessageSquare />
          <span>Questions</span>
          <strong>{counts.question_count || 0}</strong>
        </button>
        <button type="button" onClick={() => changeTab("answers")}>
          <Activity />
          <span>Answers</span>
          <strong>{counts.answer_count || 0}</strong>
        </button>
        <button type="button" onClick={() => changeTab("reports")}>
          <AlertTriangle />
          <span>Pending reports</span>
          <strong>{counts.pending_report_count || 0}</strong>
        </button>
      </section>

      <nav className={styles.tabs} aria-label="Administration sections">
        {allowedTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={activeTab === tab.id ? styles.activeTab : ""}
            onClick={() => changeTab(tab.id)}
          >
            <tab.icon size={16} /> {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "analytics" ? (
        <AdminAnalytics key={reload} />
      ) : (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>{TABS.find((tab) => tab.id === activeTab)?.label}</h2>
            <label className={styles.search}>
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={`Search ${activeTab}...`}
              />
            </label>
            {(activeTab === "users" ||
              activeTab === "questions" ||
              activeTab === "answers" ||
              activeTab === "reports") && (
              <select
                className={styles.filter}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All statuses</option>
                {activeTab === "users" && (
                  <>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="banned">Banned</option>
                  </>
                )}
                {(activeTab === "questions" || activeTab === "answers") && (
                  <>
                    <option value="visible">Visible</option>
                    <option value="hidden">Hidden</option>
                    <option value="deleted">Deleted</option>
                  </>
                )}
                {activeTab === "reports" && (
                  <>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                  </>
                )}
              </select>
            )}
          </div>

          {loading ? (
            <p className={styles.loading}>Loading records...</p>
          ) : pagedRows.length === 0 ? (
            <p className={styles.empty}>No records found.</p>
          ) : (
            <>
              {activeTab === "users" && (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Account</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRows.map((row) => (
                        <tr key={row.user_id}>
                          <td data-label="User">
                            <button
                              className={styles.linkButton}
                              onClick={() => openUserDetail(row)}
                            >
                              {row.first_name} {row.last_name}
                            </button>
                          </td>
                          <td data-label="Email">{row.email}</td>
                          <td data-label="Role">
                            <select
                              value={row.role}
                              disabled={row.user_id === user.id}
                              onChange={(event) =>
                                changeRole(row, event.target.value)
                              }
                            >
                              <option value="user">User</option>
                              <option value="moderator">Moderator</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td data-label="Account">
                            <span className={styles.chip}>
                              {row.account_status || "active"}
                            </span>
                          </td>
                          <td data-label="Actions">
                            <div className={styles.actions}>
                              <button
                                onClick={() => changeAccount(row, "active")}
                              >
                                Activate
                              </button>
                              <button
                                onClick={() => changeAccount(row, "suspended")}
                              >
                                Suspend
                              </button>
                              <button
                                className={styles.danger}
                                onClick={() => changeAccount(row, "banned")}
                              >
                                Ban
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(activeTab === "questions" || activeTab === "answers") && (
                <div className={styles.cardList}>
                  {pagedRows.map((row) => (
                    <article
                      className={styles.card}
                      key={
                        activeTab === "questions"
                          ? row.question_id
                          : row.answer_id
                      }
                    >
                      <div>
                        <strong>
                          {row.title ||
                            row.question_title ||
                            `Answer #${row.answer_id}`}
                        </strong>
                        <p>{row.content}</p>
                        <small>
                          {row.first_name} {row.last_name} ·{" "}
                          {row.moderation_status || "visible"}
                        </small>
                      </div>
                      <div className={styles.actions}>
                        <button
                          disabled={Boolean(busy)}
                          onClick={() =>
                            moderateContent(
                              activeTab === "questions" ? "question" : "answer",
                              activeTab === "questions"
                                ? row.question_id
                                : row.answer_id,
                              "visible",
                            )
                          }
                        >
                          Restore
                        </button>
                        <button
                          disabled={Boolean(busy)}
                          onClick={() =>
                            moderateContent(
                              activeTab === "questions" ? "question" : "answer",
                              activeTab === "questions"
                                ? row.question_id
                                : row.answer_id,
                              "hidden",
                            )
                          }
                        >
                          Hide
                        </button>
                        <button
                          className={styles.danger}
                          disabled={Boolean(busy)}
                          onClick={() =>
                            moderateContent(
                              activeTab === "questions" ? "question" : "answer",
                              activeTab === "questions"
                                ? row.question_id
                                : row.answer_id,
                              "deleted",
                            )
                          }
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {activeTab === "documents" && (
                <div className={styles.cardList}>
                  {pagedRows.map((row) => (
                    <article className={styles.card} key={row.document_id}>
                      <div>
                        <strong>{row.title}</strong>
                        <p>
                          {row.status} ·{" "}
                          {Math.round((row.byte_size || 0) / 1024)} KB
                        </p>
                        <small>
                          {row.first_name} {row.last_name}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {activeTab === "reports" && (
                <div className={styles.cardList}>
                  {pagedRows.map((row) => (
                    <article className={styles.card} key={row.report_id}>
                      <div>
                        <strong>
                          Report #{row.report_id} · {row.target_type} #
                          {row.target_id}
                        </strong>
                        <p>
                          {row.reason} —{" "}
                          <span data-private-content>
                            {row.description || "No description"}
                          </span>
                        </p>
                        <small>
                          Status: {row.status} · Reporter:{" "}
                          {row.reporter_first_name} {row.reporter_last_name}
                        </small>
                      </div>
                      <div className={styles.actions}>
                        {Boolean(Number(row.has_private_evidence)) && (
                          <button
                            type="button"
                            onClick={() => openPrivateEvidence(row.report_id)}
                          >
                            View private evidence
                          </button>
                        )}
                        {row.status === "pending" && (
                          <>
                            <button
                              onClick={() =>
                                reviewReport(row, "dismissed", "none")
                              }
                            >
                              Dismiss
                            </button>
                            {(row.target_type === "question" ||
                              row.target_type === "answer") && (
                              <>
                                <button
                                  onClick={() =>
                                    reviewReport(row, "resolved", "hide")
                                  }
                                >
                                  Hide
                                </button>
                                <button
                                  className={styles.danger}
                                  onClick={() =>
                                    reviewReport(row, "resolved", "delete")
                                  }
                                >
                                  Delete
                                </button>
                              </>
                            )}
                            {row.target_type === "private_message" && (
                              <button
                                onClick={() =>
                                  reviewReport(row, "resolved", "none")
                                }
                              >
                                Mark reviewed
                              </button>
                            )}
                            {row.target_type === "user" && (
                              <>
                                <button
                                  onClick={() =>
                                    reviewReport(row, "resolved", "suspend")
                                  }
                                >
                                  Suspend
                                </button>
                                <button
                                  className={styles.danger}
                                  onClick={() =>
                                    reviewReport(row, "resolved", "ban")
                                  }
                                >
                                  Ban
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {activeTab === "audit" && (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Actor</th>
                        <th>Action</th>
                        <th>Target</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRows.map((row) => (
                        <tr key={row.log_id}>
                          <td data-label="Time">
                            {new Date(row.created_at).toLocaleString()}
                          </td>
                          <td data-label="Actor">
                            {row.actor_first_name} {row.actor_last_name}
                          </td>
                          <td data-label="Action">{row.action_type}</td>
                          <td data-label="Target">
                            {row.target_type} #{row.target_id}
                          </td>
                          <td data-label="Note">{row.note || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                totalItems={filteredRows.length}
                limit={LIMIT}
                limitOptions={[10]}
                isLoading={loading}
                onChange={setPage}
              />
            </>
          )}
        </section>
      )}
      {privateEvidence && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) =>
            event.target === event.currentTarget && setPrivateEvidence(null)
          }
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="private-evidence-title"
            data-private-content
          >
            <button
              className={styles.close}
              type="button"
              aria-label="Close"
              onClick={() => setPrivateEvidence(null)}
            >
              ×
            </button>
            <h2 id="private-evidence-title">
              Private evidence · report #{privateEvidence.reportId}
            </h2>
            <p>
              This snapshot is limited to the reported conversation and each
              view is audited.
            </p>
            {privateEvidence.loading ? (
              <p>Loading evidence...</p>
            ) : privateEvidence.error ? (
              <p className={styles.error} role="alert">
                {privateEvidence.error}
              </p>
            ) : (
              <>
                <p>
                  Captured{" "}
                  {new Date(privateEvidence.data?.capturedAt).toLocaleString()}
                </p>
                <ul>
                  {(privateEvidence.data?.context?.messages || []).map(
                    (message) => (
                      <li key={message.messageId}>
                        <strong>
                          User #{message.senderId}
                          {String(message.messageId) ===
                          String(privateEvidence.data?.messageId)
                            ? " · reported message"
                            : ""}
                        </strong>
                        {" · "}
                        {new Date(message.createdAt).toLocaleString()}
                        <p
                          style={{
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {message.content}
                        </p>
                      </li>
                    ),
                  )}
                </ul>
              </>
            )}
          </section>
        </div>
      )}
      {selectedUser && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) =>
            event.target === event.currentTarget && setSelectedUser(null)
          }
        >
          <section className={styles.modal} role="dialog" aria-modal="true">
            <button
              className={styles.close}
              type="button"
              onClick={() => setSelectedUser(null)}
            >
              ×
            </button>
            <h2>
              {selectedUser.user.first_name} {selectedUser.user.last_name}
            </h2>
            {selectedUser.loading ? (
              <p>Loading history...</p>
            ) : selectedUser.error ? (
              <p className={styles.error}>{selectedUser.error}</p>
            ) : (
              <>
                <p>
                  {selectedUser.detail?.user?.email} ·{" "}
                  {selectedUser.detail?.user?.role}
                </p>
                <h3>
                  Questions ({selectedUser.detail?.questions?.length || 0})
                </h3>
                <ul>
                  {(selectedUser.detail?.questions || []).map((item) => (
                    <li key={item.question_id}>{item.title}</li>
                  ))}
                </ul>
                <h3>Answers ({selectedUser.detail?.answers?.length || 0})</h3>
                <ul>
                  {(selectedUser.detail?.answers || []).map((item) => (
                    <li key={item.answer_id}>{item.content}</li>
                  ))}
                </ul>
                <h3>Reports ({selectedUser.detail?.reports?.length || 0})</h3>
                <ul>
                  {(selectedUser.detail?.reports || []).map((item) => (
                    <li key={item.report_id}>
                      #{item.report_id} · {item.target_type} · {item.status}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
