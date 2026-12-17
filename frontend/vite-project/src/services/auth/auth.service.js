import { apiClient } from "../core/api.client.js";

async function login(credentials) {
  try {
    const response = await apiClient.post("/api/auth/login", credentials);
    const { user, token } = response.data;

    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));

    return { user, token };
  } catch (error) {
    throw handleAuthError(error);
  }
}

async function register(userData) {
  try {
    const response = await apiClient.post("/api/auth/register", userData);
    return { user: response.data.user };
  } catch (error) {
    throw handleAuthError(error);
  }
}

async function getCurrentUser() {
  try {
    const response = await apiClient.get("/api/auth/me");
    return response.data?.user ?? null;
  } catch (error) {
    throw handleAuthError(error);
  }
}

function getStoredToken() {
  return localStorage.getItem("token");
}

function getStoredUser() {
  const storedUser = localStorage.getItem("user");

  if (!storedUser) return null;

  try {
    return JSON.parse(storedUser);
  } catch {
    localStorage.removeItem("user");
    return null;
  }
}

function logout() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
}

function isAuthenticated() {
  return Boolean(getStoredToken());
}

function handleAuthError(error) {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return new Error("Request timed out. Please try again.");
    }
    return new Error(
      "Unable to connect to the server. Make sure the backend is running and try again.",
    );
  }

  const { status, data } = error.response;
  const backendMessage = data?.msg || data?.message;

  switch (status) {
    case 400:
      return new Error(backendMessage || "Invalid input data.");
    case 401:
      return new Error(backendMessage || "Invalid email or password.");
    case 500:
      return new Error(
        "Something went wrong on our end. Please try again later.",
      );
    default:
      return new Error(backendMessage || "An unexpected error occurred.");
  }
}

async function verifyEmail(token) {
  const response = await apiClient.post("/api/auth/verify-email", { token });
  return response.data;
}

async function resendVerification(email) {
  const response = await apiClient.post("/api/auth/resend-verification", {
    email,
  });
  return response.data;
}

async function forgotPassword(email) {
  const response = await apiClient.post("/api/auth/forgot-password", { email });
  return response.data;
}

async function resetPassword({ token, password }) {
  const response = await apiClient.post("/api/auth/reset-password", {
    token,
    password,
  });
  return response.data;
}

export const authService = {
  login,
  register,
  getCurrentUser,
  getStoredToken,
  getStoredUser,
  logout,
  isAuthenticated,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
};
