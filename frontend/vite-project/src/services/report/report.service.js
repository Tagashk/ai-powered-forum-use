import { apiClient } from "../core/api.client.js";

async function createReport(payload) {
  const response = await apiClient.post("/api/report", payload);
  return response.data?.data ?? null;
}

async function getMyReports() {
  const response = await apiClient.get("/api/report/mine");
  return response.data?.data ?? [];
}

export const reportService = {
  createReport,
  getMyReports,
};
