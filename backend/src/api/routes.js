import express from "express";
import authRoutes from "./auth/routes/auth.routes.js";
import answerRoutes from "./answer/routes/answer.routes.js";
import questionRoutes from "./question/routes/question.routes.js";
import chatRoutes from "./chat/routes/chat.routes.js";
import ragRoutes from "./rag/routes/rag.routes.js";
import adminRoutes from "./admin/admin.route/admin.routes.js";
import reportRoutes from "./report/report.routes.js";
import notificationRoutes from "./notification/notification.routes.js";
import translationRoutes from "./translation/translation.routes.js";
import profileRoutes from "./profile/profile.routes.js";
import savedRoutes from "./saved/saved.routes.js";
import reputationRoutes from "./reputation/reputation.routes.js";
import followRoutes from "./follow/follow.routes.js";
import feedRoutes from "./feed/feed.routes.js";
import messagingRoutes from "./messaging/messaging.routes.js";
export const mainRouter = express.Router();

// Authentication routes
mainRouter.use("/auth", authRoutes);

// /api/questions routes

mainRouter.use("/questions", questionRoutes);

// /api/answers routes
mainRouter.use("/answers", answerRoutes);

// /api/chat routes
mainRouter.use("/chat", chatRoutes);

// /api/rag routes
mainRouter.use("/rag", ragRoutes);

// /api/admin routes
mainRouter.use("/admin", adminRoutes);

// /api/report routes
mainRouter.use("/report", reportRoutes);

// /api/notifications routes
mainRouter.use("/notifications", notificationRoutes);

// /api/translations routes
mainRouter.use("/translations", translationRoutes);

// /api/profile routes
mainRouter.use("/profile", profileRoutes);

// /api/saved routes (bookmarks and private collections)
mainRouter.use("/saved", savedRoutes);

// /api/reputation routes (public leaderboard, authenticated personal summary)
mainRouter.use("/reputation", reputationRoutes);

mainRouter.use("/follows", followRoutes);
mainRouter.use("/feed", feedRoutes);
mainRouter.use("/messages", messagingRoutes);
