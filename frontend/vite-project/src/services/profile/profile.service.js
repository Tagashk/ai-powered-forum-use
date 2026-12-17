import { apiClient } from "../core/api.client.js";

function getProfileError(error, fallback) {
  return new Error(
    error?.response?.data?.msg || error?.response?.data?.message || fallback,
  );
}

export const profileService = {
  async getProfile() {
    try {
      return (await apiClient.get("/api/profile")).data;
    } catch (error) {
      throw getProfileError(error, "Unable to load your profile.");
    }
  },
  async updateProfile(payload) {
    try {
      return (await apiClient.patch("/api/profile", payload)).data;
    } catch (error) {
      throw getProfileError(error, "Unable to update your profile.");
    }
  },
  async uploadAvatar(formData) {
    try {
      return (
        await apiClient.post("/api/profile/avatar", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        })
      ).data;
    } catch (error) {
      throw getProfileError(error, "Unable to upload your profile picture.");
    }
  },
  async removeAvatar() {
    try {
      return (await apiClient.delete("/api/profile/avatar")).data;
    } catch (error) {
      throw getProfileError(error, "Unable to remove your profile picture.");
    }
  },
};
