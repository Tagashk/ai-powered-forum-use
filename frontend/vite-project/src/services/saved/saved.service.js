import { apiClient } from "../core/api.client.js";

const unwrap = (response) => response.data?.data ?? response.data;
const toError = (error, fallback) =>
  new Error(
    error.response?.data?.msg || error.response?.data?.message || fallback,
  );

export const savedService = {
  async listBookmarks(params = {}) {
    try {
      return unwrap(await apiClient.get("/api/saved/bookmarks", { params }));
    } catch (error) {
      throw toError(error, "Unable to load saved content.");
    }
  },
  async setBookmark(targetType, targetId, saved) {
    try {
      const method = saved ? "put" : "delete";
      return unwrap(
        await apiClient[method](
          `/api/saved/bookmarks/${targetType}/${targetId}`,
        ),
      );
    } catch (error) {
      throw toError(error, "Unable to update saved content.");
    }
  },
  async getBookmarkStatus(items) {
    try {
      return unwrap(
        await apiClient.post("/api/saved/bookmarks/status", { items }),
      );
    } catch (error) {
      throw toError(error, "Unable to check saved content.");
    }
  },
  async listCollections() {
    try {
      return unwrap(await apiClient.get("/api/saved/collections"));
    } catch (error) {
      throw toError(error, "Unable to load collections.");
    }
  },
  async createCollection(payload) {
    try {
      return unwrap(await apiClient.post("/api/saved/collections", payload));
    } catch (error) {
      throw toError(error, "Unable to create collection.");
    }
  },
  async updateCollection(id, payload) {
    try {
      return unwrap(
        await apiClient.patch(`/api/saved/collections/${id}`, payload),
      );
    } catch (error) {
      throw toError(error, "Unable to update collection.");
    }
  },
  async deleteCollection(id) {
    try {
      return unwrap(await apiClient.delete(`/api/saved/collections/${id}`));
    } catch (error) {
      throw toError(error, "Unable to delete collection.");
    }
  },
  async getCollectionItems(id) {
    try {
      return unwrap(await apiClient.get(`/api/saved/collections/${id}/items`));
    } catch (error) {
      throw toError(error, "Unable to load collection items.");
    }
  },
  async addCollectionItem(id, targetType, targetId) {
    try {
      return unwrap(
        await apiClient.post(`/api/saved/collections/${id}/items`, {
          targetType,
          targetId,
        }),
      );
    } catch (error) {
      throw toError(error, "Unable to add this item.");
    }
  },
  async removeCollectionItem(id, targetType, targetId) {
    try {
      return unwrap(
        await apiClient.delete(
          `/api/saved/collections/${id}/items/${targetType}/${targetId}`,
        ),
      );
    } catch (error) {
      throw toError(error, "Unable to remove this item.");
    }
  },
};
