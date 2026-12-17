import { apiClient } from "../core/api.client.js";

const dataOf = (response) => response.data?.data ?? response.data;
const toError = (error, message) =>
  new Error(
    error.response?.data?.msg || error.response?.data?.message || message,
    { cause: error },
  );

export const followService = {
  async getSettings() {
    try {
      return dataOf(await apiClient.get("/api/follows"));
    } catch (error) {
      throw toError(error, "Unable to load follow settings.");
    }
  },
  async setTagFollow(tagId, following) {
    try {
      const method = following ? "put" : "delete";
      return dataOf(await apiClient[method](`/api/follows/tags/${tagId}`));
    } catch (error) {
      throw toError(error, "Unable to update topic following.");
    }
  },
  async setDeveloperFollow(userId, following) {
    try {
      const method = following ? "put" : "delete";
      return dataOf(await apiClient[method](`/api/follows/users/${userId}`));
    } catch (error) {
      throw toError(error, "Unable to update developer following.");
    }
  },
  async getFeed({ page = 1, limit = 20 } = {}) {
    try {
      return await apiClient
        .get("/api/feed", { params: { page, limit } })
        .then((response) => response.data);
    } catch (error) {
      throw toError(error, "Unable to load your personalized feed.");
    }
  },
};
