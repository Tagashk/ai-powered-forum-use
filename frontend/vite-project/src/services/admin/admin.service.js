import { apiClient } from "../core/api.client.js";

async function getOverview() {
  const response = await apiClient.get("/api/admin/overview");
  return response.data?.data ?? null;
}

async function getAnalytics(params) {
  const response = await apiClient.get("/api/admin/analytics", { params });
  return response.data?.data ?? null;
}

async function getUsers(params = {}) {
  const response = await apiClient.get("/api/admin/users", { params });
  return response.data?.data ?? [];
}

async function getUserDetail(userId, params = {}) {
  const response = await apiClient.get(`/api/admin/users/${userId}`, {
    params,
  });
  return response.data?.data ?? null;
}

async function updateUserRole(userId, role) {
  const response = await apiClient.patch(`/api/admin/users/${userId}/role`, {
    role,
  });
  return response.data?.data ?? null;
}

async function deleteQuestion(questionId) {
  const response = await apiClient.delete(`/api/admin/questions/${questionId}`);
  return response.data?.data ?? null;
}

async function deleteAnswer(answerId) {
  const response = await apiClient.delete(`/api/admin/answers/${answerId}`);
  return response.data?.data ?? null;
}

async function getQuestions() {
  const response = await apiClient.get("/api/admin/questions");
  return response.data?.data ?? [];
}

async function getAnswers() {
  const response = await apiClient.get("/api/admin/answers");
  return response.data?.data ?? [];
}

async function getDocuments() {
  const response = await apiClient.get("/api/admin/documents");
  return response.data?.data ?? [];
}

async function getReports(params = {}) {
  const response = await apiClient.get("/api/admin/reports", { params });
  return response.data?.data ?? [];
}

async function getPrivateReportEvidence(reportId) {
  const response = await apiClient.get(
    `/api/admin/reports/${reportId}/private-evidence`,
  );
  return response.data?.data ?? null;
}

async function reviewReport(reportId, payload) {
  const response = await apiClient.patch(
    `/api/admin/reports/${reportId}/review`,
    payload,
  );
  return response.data?.data ?? null;
}

async function updateUserAccountState(userId, payload) {
  const response = await apiClient.patch(
    `/api/admin/users/${userId}/account-state`,
    payload,
  );
  return response.data?.data ?? null;
}

async function getAuditLogs(params = {}) {
  const response = await apiClient.get("/api/admin/audit-logs", { params });
  return response.data?.data ?? [];
}

async function moderateQuestion(questionId, payload) {
  const response = await apiClient.patch(
    `/api/admin/questions/${questionId}/moderation`,
    payload,
  );
  return response.data?.data ?? null;
}

async function moderateAnswer(answerId, payload) {
  const response = await apiClient.patch(
    `/api/admin/answers/${answerId}/moderation`,
    payload,
  );
  return response.data?.data ?? null;
}

export const adminService = {
  getOverview,
  getAnalytics,
  getUsers,
  getUserDetail,
  updateUserRole,
  updateUserAccountState,
  deleteQuestion,
  deleteAnswer,
  getQuestions,
  getAnswers,
  getDocuments,
  getReports,
  getPrivateReportEvidence,
  reviewReport,
  getAuditLogs,
  moderateQuestion,
  moderateAnswer,
};
