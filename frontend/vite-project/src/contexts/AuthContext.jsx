import { useEffect, useState } from "react";
import { authService } from "./../services/auth/auth.service";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "./auth-context.js";
import { useLanguage } from "./LanguageContext.jsx";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const token = authService.getStoredToken();
    const storedUser = authService.getStoredUser();
    return token && storedUser ? storedUser : null;
  });
  const [loading] = useState(false);
  const navigate = useNavigate();
  const { setLanguage } = useLanguage();

  const login = async (credentials) => {
    const { user: loginUser } = await authService.login(credentials);

    try {
      const liveUser = await authService.getCurrentUser();
      const resolvedUser = liveUser || loginUser;
      setUser(resolvedUser);
      localStorage.setItem("user", JSON.stringify(resolvedUser));
      setLanguage("en");
      return { success: true, user: resolvedUser };
    } catch {
      setUser(loginUser);
      setLanguage("en");
      return { success: true, user: loginUser };
    }
  };

  async function register(userData) {
    const { user: registeredUser } = await authService.register(userData);
    return { success: true, user: registeredUser };
  }

  function logout() {
    authService.logout();
    setUser(null);
    navigate("/auth");
  }

  function updateUser(nextUser) {
    setUser(nextUser);
    localStorage.setItem("user", JSON.stringify(nextUser));
  }

  function clearSession() {
    authService.logout();
    setUser(null);
  }

  useEffect(() => {
    if (!authService.getStoredToken()) return;

    setLanguage("en");

    authService
      .getCurrentUser()
      .then((liveUser) => {
        if (!liveUser) return;
        setUser(liveUser);
        localStorage.setItem("user", JSON.stringify(liveUser));
      })
      .catch(() => {});
  }, [setLanguage]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        clearSession,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
