/**
 * Route map: public pages live outside `Layout`; forum tools use `ProtectedRoute`.
 * Add new `<Route>` entries here, then wire navigation in `Sidebar.jsx` and
 * `Layout.jsx` (`getTitle` / `getSubtitle`) so the shell stays in sync.
 */
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { LanguageProvider } from "./contexts/LanguageContext.jsx";
import Layout from "./components/Layout/Layout";
import ProtectedRoute from "./components/ProtectedRoute/ProtectedRoute";
import RoleProtectedRoute from "./components/ProtectedRoute/RoleProtectedRoute.jsx";
import SiteTranslator from "./components/SiteTranslator/SiteTranslator.jsx";
import { MessagingProvider } from "./contexts/MessagingContext.jsx";

const Auth = lazy(() => import("./pages/Auth/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard/Dashboard"));
const Landing = lazy(() => import("./pages/Landing/Landing"));
const MyQuestions = lazy(() => import("./my-questions/my-questions.jsx"));
const PostQuestion = lazy(
  () => import("./pages/PostQuestion/PostQuestion.jsx"),
);
const QuestionDetail = lazy(
  () => import("./question-detail/question-detail.jsx"),
);
const RagDocuments = lazy(
  () => import("./pages/RagDocuments/RagDocuments.jsx"),
);
const Admin = lazy(() => import("./pages/Admin/AdminFull.jsx"));
const Profile = lazy(() => import("./pages/Profile/Profile.jsx"));
const Saved = lazy(() => import("./pages/Saved/Saved.jsx"));
const Leaderboard = lazy(() => import("./pages/Leaderboard/Leaderboard.jsx"));
const Messages = lazy(() => import("./pages/Messages/Messages.jsx"));
const PublicProfile = lazy(() => import("./pages/Messages/PublicProfile.jsx"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail/VerifyEmail.jsx"));
const ForgotPassword = lazy(
  () => import("./pages/ForgotPassword/ForgotPassword.jsx"),
);
const ResetPassword = lazy(
  () => import("./pages/ResetPassword/ResetPassword.jsx"),
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        color: "#e5e7eb",
        background: "#090e18",
      }}
    >
      Loading…
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <MessagingProvider>
            <SiteTranslator />
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<Landing />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />

                {/* Protected routes with Layout */}
                <Route element={<Layout />}>
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/questions/ask"
                    element={
                      <ProtectedRoute>
                        <PostQuestion />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/my-questions"
                    element={
                      <ProtectedRoute>
                        <MyQuestions />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/questions/:questionHash"
                    element={<QuestionDetail />}
                  />
                  <Route
                    path="/question/:questionHash"
                    element={
                      <ProtectedRoute>
                        <QuestionDetail />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/rag-documents"
                    element={
                      <ProtectedRoute>
                        <RagDocuments />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <RoleProtectedRoute allowedRoles={["admin", "moderator"]}>
                        <Admin />
                      </RoleProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <Profile />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/saved"
                    element={
                      <ProtectedRoute>
                        <Saved />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/leaderboard" element={<Leaderboard />} />
                  <Route path="/users/:userId" element={<PublicProfile />} />
                  <Route
                    path="/messages"
                    element={
                      <ProtectedRoute>
                        <Messages />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/messages/:conversationId"
                    element={
                      <ProtectedRoute>
                        <Messages />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* Catch-all redirect */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </MessagingProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

export default App;
