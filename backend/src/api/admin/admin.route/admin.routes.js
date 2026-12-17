import express from "express";
import {
  authenticateUser,
  authorizeAdmin,
  authorizeModeratorOrAdmin,
} from "../../../middleware/authentication.js";
import {
  deleteAdminAnswerController,
  deleteAdminQuestionController,
  getAdminOverviewController,
  getAdminAnalyticsController,
  listAdminUsersController,
  updateAdminUserRoleController,
  listAdminQuestionsController,
  listAdminAnswersController,
  listAdminDocumentsController,
  listAdminReportsController,
  getPrivateReportEvidenceController,
  resolveAdminReportController,
  moderateQuestionController,
  moderateAnswerController,
  updateAdminUserAccountStateController,
  listModerationAuditLogsController,
  getAdminUserDetailController,
} from "../admin.controller/admin.controller.js";

const router = express.Router();
router.use(authenticateUser);

router.get("/overview", authorizeModeratorOrAdmin, getAdminOverviewController);
router.get(
  "/analytics",
  authorizeModeratorOrAdmin,
  getAdminAnalyticsController,
);
router.get("/users", authorizeAdmin, listAdminUsersController);
router.patch(
  "/users/:userId/role",
  authorizeAdmin,
  updateAdminUserRoleController,
);
router.patch(
  "/users/:userId/account-state",
  authorizeAdmin,
  updateAdminUserAccountStateController,
);
router.delete(
  "/questions/:questionId",
  authorizeModeratorOrAdmin,
  deleteAdminQuestionController,
);
router.delete(
  "/answers/:answerId",
  authorizeModeratorOrAdmin,
  deleteAdminAnswerController,
);
router.patch(
  "/questions/:questionId/moderation",
  authorizeModeratorOrAdmin,
  moderateQuestionController,
);
router.patch(
  "/answers/:answerId/moderation",
  authorizeModeratorOrAdmin,
  moderateAnswerController,
);
router.get(
  "/questions",
  authorizeModeratorOrAdmin,
  listAdminQuestionsController,
);
router.get("/answers", authorizeModeratorOrAdmin, listAdminAnswersController);
router.get("/documents", authorizeAdmin, listAdminDocumentsController);
router.get("/reports", authorizeModeratorOrAdmin, listAdminReportsController);
router.get(
  "/reports/:reportId/private-evidence",
  authorizeModeratorOrAdmin,
  getPrivateReportEvidenceController,
);
router.patch(
  "/reports/:reportId/review",
  authorizeModeratorOrAdmin,
  resolveAdminReportController,
);
router.patch(
  "/reports/:reportId",
  authorizeModeratorOrAdmin,
  resolveAdminReportController,
);
router.get(
  "/audit-logs",
  authorizeModeratorOrAdmin,
  listModerationAuditLogsController,
);
router.get("/users/:userId", authorizeAdmin, getAdminUserDetailController);
router.get(
  "/users/:userId/histories",
  authorizeAdmin,
  getAdminUserDetailController,
);

export default router;
