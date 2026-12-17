import { useEffect, useState } from "react";
import {
  ShieldCheck,
  Users,
  MessageSquare,
  Library,
  AlertTriangle,
  ScrollText,
} from "lucide-react";

import { adminService } from "../../services/admin/admin.service.js";
import { useAuth } from "../../contexts/use-auth.js";
import styles from "./Admin.module.css";

export default function Admin() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [activeView, setActiveView] = useState(() =>
    user?.role === "moderator" ? "reports" : "users",
  );
  const [detailRows, setDetailRows] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isAdministrator = user?.role === "admin";
  const isModerator = user?.role === "moderator";

  useEffect(() => {
    let cancelled = false;
    const loadAdminData = async () => {
      try {
        setLoading(true);
        setError("");
        const overviewData = await adminService.getOverview();
        const userRows = isAdministrator ? await adminService.getUsers() : [];
        if (!cancelled) {
          setOverview(overviewData);
          setUsers(userRows);
        }
      } catch (err) {
        if (!cancelled) setError(err.message || "Unable to load admin data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    const timeoutId = setTimeout(() => {
      loadAdminData();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [isAdministrator]);

  const changeRole = async (userId, role) => {
    try {
      await adminService.updateUserRole(userId, role);
      setUsers((rows) =>
        rows.map((row) => (row.user_id === userId ? { ...row, role } : row)),
      );
    } catch (err) {
      setError(err.message || "Unable to update user role.");
    }
  };

  const changeAccountState = async ({
    userId,
    state,
    suspensionDays,
    reason = "Manual moderation update",
  }) => {
    try {
      setBusyKey(`user-${userId}-${state}`);
      setError("");

      await adminService.updateUserAccountState(userId, {
        state,
        suspensionDays,
        reason,
      });

      const userRows = await adminService.getUsers();
      setUsers(userRows);
      if (activeView === "users" || activeView === "admins") {
        setDetailRows(userRows);
      }
    } catch (err) {
      setError(err.message || "Unable to update account state.");
    } finally {
      setBusyKey("");
    }
  };

  const reviewReport = async ({ report, status, action, suspensionDays }) => {
    try {
      setBusyKey(`report-${report.report_id}-${status}-${action}`);
      setError("");

      await adminService.reviewReport(report.report_id, {
        status,
        action,
        suspensionDays,
        note: `Reviewed from Admin page (${action})`,
      });

      const [reports, overviewData] = await Promise.all([
        adminService.getReports(),
        adminService.getOverview(),
      ]);
      setDetailRows(reports);
      setOverview(overviewData);
    } catch (err) {
      setError(err.message || "Unable to review report.");
    } finally {
      setBusyKey("");
    }
  };

  const moderateQuestion = async (questionId, action) => {
    try {
      setBusyKey(`question-${questionId}-${action}`);
      setError("");
      await adminService.moderateQuestion(questionId, {
        action,
        note: `Moderated from Admin page (${action})`,
      });
      setDetailRows(await adminService.getQuestions());
      setOverview(await adminService.getOverview());
    } catch (err) {
      setError(err.message || "Unable to moderate question.");
    } finally {
      setBusyKey("");
    }
  };

  const moderateAnswer = async (answerId, action) => {
    try {
      setBusyKey(`answer-${answerId}-${action}`);
      setError("");
      await adminService.moderateAnswer(answerId, {
        action,
        note: `Moderated from Admin page (${action})`,
      });
      setDetailRows(await adminService.getAnswers());
      setOverview(await adminService.getOverview());
    } catch (err) {
      setError(err.message || "Unable to moderate answer.");
    } finally {
      setBusyKey("");
    }
  };

  const openDetailView = async (view) => {
    setActiveView(view);

    if (view === "users") {
      setDetailRows(users);
      return;
    }

    if (view === "admins") {
      setDetailRows(users.filter((row) => row.role === "admin"));
      return;
    }

    try {
      setLoadingDetail(true);
      setError("");

      const rows =
        view === "questions"
          ? await adminService.getQuestions()
          : view === "answers"
            ? await adminService.getAnswers()
            : view === "documents"
              ? await adminService.getDocuments()
              : view === "reports"
                ? await adminService.getReports()
                : await adminService.getAuditLogs({ limit: 100 });

      setDetailRows(rows);
    } catch (err) {
      setError(err.message || `Unable to load ${view}.`);
      setDetailRows([]);
    } finally {
      setLoadingDetail(false);
    }

    document
      .getElementById("user-management")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  if (!isAdministrator && !isModerator) {
    return (
      <main className={styles.page}>
        <div className={styles.denied}>
          <ShieldCheck size={28} />
          <h1>Staff access required</h1>
          <p>This page is restricted to administrators and moderators.</p>
        </div>
      </main>
    );
  }

  if (loading) {
    return <main className={styles.page}>Loading administration...</main>;
  }

  const counts = overview?.counts || {};
  const userTableRows =
    activeView === "admins"
      ? detailRows.length
        ? detailRows
        : users.filter((row) => row.role === "admin")
      : users;

  return (
    <main className={styles.page}>
      {error && <div className={styles.error}>{error}</div>}

      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Administration</span>
          <h1>Forum Control Center</h1>
        </div>
      </header>

      <section className={styles.metrics}>
        {isAdministrator && (
          <button
            type="button"
            className={styles.metric}
            onClick={() => openDetailView("users")}
          >
            <Users size={20} />
            <span>Users</span>
            <strong>{counts.user_count || 0}</strong>
          </button>
        )}
        <button
          type="button"
          className={styles.metric}
          onClick={() => openDetailView("questions")}
        >
          <MessageSquare size={20} />
          <span>Questions</span>
          <strong>{counts.question_count || 0}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openDetailView("answers")}
        >
          <MessageSquare size={20} />
          <span>Answers</span>
          <strong>{counts.answer_count || 0}</strong>
        </button>
        {isAdministrator && (
          <button
            type="button"
            className={styles.metric}
            onClick={() => openDetailView("documents")}
          >
            <Library size={20} />
            <span>Documents</span>
            <strong>{counts.document_count || 0}</strong>
          </button>
        )}
        {isAdministrator && (
          <button
            type="button"
            className={styles.metric}
            onClick={() => openDetailView("admins")}
          >
            <ShieldCheck size={20} />
            <span>Admins</span>
            <strong>{counts.admin_count || 0}</strong>
          </button>
        )}
        <button
          type="button"
          className={styles.metric}
          onClick={() => openDetailView("reports")}
        >
          <AlertTriangle size={20} />
          <span>Reports</span>
          <strong>{counts.pending_report_count || 0}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openDetailView("audit")}
        >
          <ScrollText size={20} />
          <span>Audit Logs</span>
          <strong>View</strong>
        </button>
      </section>

      <section className={styles.panel} id="user-management">
        <h2>
          {activeView === "users"
            ? "User Management"
            : activeView === "admins"
              ? "Administrator Management"
              : activeView === "questions"
                ? "Question Management"
                : activeView === "answers"
                  ? "Answer Management"
                  : activeView === "documents"
                    ? "Document Management"
                    : activeView === "reports"
                      ? "Reports Review"
                      : "Moderation Audit Logs"}
        </h2>

        {loadingDetail ? (
          <p className={styles.detailLoading}>Loading records...</p>
        ) : activeView === "users" || activeView === "admins" ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Account</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {userTableRows.map((row) => (
                  <tr key={row.user_id}>
                    <td>
                      {row.first_name} {row.last_name}
                    </td>
                    <td>{row.email}</td>
                    <td>
                      <select
                        value={row.role}
                        disabled={row.user_id === user.id}
                        onChange={(event) =>
                          changeRole(row.user_id, event.target.value)
                        }
                      >
                        <option value="user">User</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      <div className={styles.actionRow}>
                        <span className={styles.statusChip}>
                          {row.account_status || "active"}
                        </span>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={busyKey === `user-${row.user_id}-suspended`}
                          onClick={() =>
                            changeAccountState({
                              userId: row.user_id,
                              state: "suspended",
                              suspensionDays: 7,
                              reason: "Suspended by administrator",
                            })
                          }
                        >
                          Suspend 7d
                        </button>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={busyKey === `user-${row.user_id}-banned`}
                          onClick={() =>
                            changeAccountState({
                              userId: row.user_id,
                              state: "banned",
                              reason: "Banned by administrator",
                            })
                          }
                        >
                          Ban
                        </button>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={busyKey === `user-${row.user_id}-active`}
                          onClick={() =>
                            changeAccountState({
                              userId: row.user_id,
                              state: "active",
                              reason: "Account restored by administrator",
                            })
                          }
                        >
                          Activate
                        </button>
                      </div>
                    </td>
                    <td>{new Date(row.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : activeView === "questions" ? (
          <div className={styles.recordList}>
            {detailRows.map((row) => (
              <article key={row.question_id} className={styles.recordCard}>
                <div>
                  <strong>{row.title}</strong>
                  <p>{row.content}</p>
                  <small>
                    {row.first_name} {row.last_name} · {row.answer_count}{" "}
                    answers
                  </small>
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `question-${row.question_id}-hidden`
                      }
                      onClick={() =>
                        moderateQuestion(row.question_id, "hidden")
                      }
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `question-${row.question_id}-visible`
                      }
                      onClick={() =>
                        moderateQuestion(row.question_id, "visible")
                      }
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `question-${row.question_id}-deleted`
                      }
                      onClick={() =>
                        moderateQuestion(row.question_id, "deleted")
                      }
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : activeView === "answers" ? (
          <div className={styles.recordList}>
            {detailRows.map((row) => (
              <article key={row.answer_id} className={styles.recordCard}>
                <div>
                  <strong>{row.question_title}</strong>
                  <p>{row.content}</p>
                  <small>
                    {row.first_name} {row.last_name}
                  </small>
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={busyKey === `answer-${row.answer_id}-hidden`}
                      onClick={() => moderateAnswer(row.answer_id, "hidden")}
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={busyKey === `answer-${row.answer_id}-visible`}
                      onClick={() => moderateAnswer(row.answer_id, "visible")}
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={busyKey === `answer-${row.answer_id}-deleted`}
                      onClick={() => moderateAnswer(row.answer_id, "deleted")}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : activeView === "documents" ? (
          <div className={styles.recordList}>
            {detailRows.map((row) => (
              <article key={row.document_id} className={styles.recordCard}>
                <div>
                  <strong>{row.title}</strong>
                  <p>
                    Status: {row.status} ·{" "}
                    {Math.round((row.byte_size || 0) / 1024)} KB
                  </p>
                  <small>
                    {row.first_name} {row.last_name}
                  </small>
                </div>
              </article>
            ))}
          </div>
        ) : activeView === "reports" ? (
          <div className={styles.recordList}>
            {detailRows.map((row) => (
              <article key={row.report_id} className={styles.recordCard}>
                <div>
                  <strong>
                    Report #{row.report_id} · {row.target_type} #{row.target_id}
                  </strong>
                  <p>
                    Reason: {row.reason} · Status: {row.status}
                  </p>
                  <small>
                    Reporter: {row.reporter_first_name} {row.reporter_last_name}
                  </small>
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `report-${row.report_id}-dismissed-none`
                      }
                      onClick={() =>
                        reviewReport({
                          report: row,
                          status: "dismissed",
                          action: "none",
                        })
                      }
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `report-${row.report_id}-resolved-hide`
                      }
                      onClick={() =>
                        reviewReport({
                          report: row,
                          status: "resolved",
                          action: "hide",
                        })
                      }
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={
                        busyKey === `report-${row.report_id}-resolved-delete`
                      }
                      onClick={() =>
                        reviewReport({
                          report: row,
                          status: "resolved",
                          action: "delete",
                        })
                      }
                    >
                      Delete
                    </button>
                    {row.target_type === "user" && (
                      <>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={
                            busyKey ===
                            `report-${row.report_id}-resolved-suspend`
                          }
                          onClick={() =>
                            reviewReport({
                              report: row,
                              status: "resolved",
                              action: "suspend",
                              suspensionDays: 7,
                            })
                          }
                        >
                          Suspend 7d
                        </button>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={
                            busyKey === `report-${row.report_id}-resolved-ban`
                          }
                          onClick={() =>
                            reviewReport({
                              report: row,
                              status: "resolved",
                              action: "ban",
                            })
                          }
                        >
                          Ban User
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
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
                {detailRows.map((row) => (
                  <tr key={row.log_id}>
                    <td>{new Date(row.created_at).toLocaleString()}</td>
                    <td>
                      {row.actor_first_name} {row.actor_last_name}
                    </td>
                    <td>{row.action_type}</td>
                    <td>
                      {row.target_type} #{row.target_id}
                    </td>
                    <td>{row.note || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
