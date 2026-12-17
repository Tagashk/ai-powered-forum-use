import { apiClient } from "../core/api.client.js";

const root = "/api/messages";
const id = (value) => encodeURIComponent(value);

export const messagesService = {
  async listConversations(search = "", params = {}) {
    return (
      await apiClient.get(`${root}/conversations`, {
        params: { ...params, search },
      })
    ).data;
  },
  async createConversation(userId) {
    return (await apiClient.post(`${root}/conversations`, { userId })).data
      .data;
  },
  async getConversation(conversationId) {
    return (await apiClient.get(`${root}/conversations/${id(conversationId)}`))
      .data.data;
  },
  async getMessages(conversationId, params = {}) {
    return (
      await apiClient.get(
        `${root}/conversations/${id(conversationId)}/messages`,
        { params },
      )
    ).data;
  },
  async sendMessage(conversationId, content) {
    return (
      await apiClient.post(
        `${root}/conversations/${id(conversationId)}/messages`,
        { content },
      )
    ).data.data;
  },
  async markRead(conversationId) {
    return (
      await apiClient.patch(`${root}/conversations/${id(conversationId)}/read`)
    ).data;
  },
  async editMessage(messageId, content) {
    return (await apiClient.patch(`${root}/${id(messageId)}`, { content })).data
      .data;
  },
  async deleteMessage(messageId) {
    return (await apiClient.delete(`${root}/${id(messageId)}`)).data.data;
  },
  async blockUser(userId) {
    return (await apiClient.post(`${root}/block/${id(userId)}`)).data;
  },
  async unblockUser(userId) {
    return (await apiClient.delete(`${root}/block/${id(userId)}`)).data;
  },
  async blockedUsers(params = {}) {
    return (await apiClient.get(`${root}/blocked-users`, { params })).data;
  },
  async unreadCount() {
    return (
      (await apiClient.get(`${root}/unread-count`)).data.data?.unreadCount ?? 0
    );
  },
  async publicProfile(userId) {
    return (await apiClient.get(`/api/profile/${id(userId)}/public`)).data.data;
  },
};

export const displayName = (user) =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
  "Community member";

export const pageHasMore = (page, limit) =>
  Boolean(
    page.meta?.hasMore ?? page.meta?.hasNextPage ?? page.data?.length === limit,
  );

export const messageReadStatus = (message) =>
  message.readAt ? "Read" : "Sent";

// Poll results overlap older pages and mutation responses; retain one copy per ID.
export function mergeMessages(current, incoming) {
  const byId = new Map(
    current.map((message) => [String(message.messageId), message]),
  );
  incoming.forEach((message) => byId.set(String(message.messageId), message));
  return [...byId.values()].sort((a, b) => {
    const time =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return (
      time ||
      String(a.messageId).localeCompare(String(b.messageId), undefined, {
        numeric: true,
      })
    );
  });
}
