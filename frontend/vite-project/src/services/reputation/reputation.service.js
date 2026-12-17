import { apiClient } from "../core/api.client.js";

export const reputationService = {
  async getLeaderboard({ page = 1, limit = 20 } = {}) {
    try {
      const response = await apiClient.get("/api/reputation/leaderboard", {
        params: { page, limit },
      });
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.msg ||
          error.response?.data?.message ||
          "Unable to load the leaderboard.",
        { cause: error },
      );
    }
  },
};
