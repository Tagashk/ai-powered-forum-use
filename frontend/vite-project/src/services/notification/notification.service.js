import { apiClient } from "../core/api.client.js";

export async function listNotifications() {
  const response = await apiClient.get("/api/notifications");
  return {
    notifications: response.data?.data ?? [],
    unreadCount: Number(response.data?.unreadCount || 0),
  };
}

export async function getUnreadNotificationCount() {
  const response = await apiClient.get("/api/notifications/unread-count");
  return Number(response.data?.data?.unreadCount || 0);
}

export async function markNotificationRead(notificationId) {
  const response = await apiClient.patch(
    `/api/notifications/${notificationId}/read`,
  );
  return response.data?.data ?? null;
}

export async function markAllNotificationsRead() {
  const response = await apiClient.patch("/api/notifications/read-all");
  return response.data?.data ?? null;
}
