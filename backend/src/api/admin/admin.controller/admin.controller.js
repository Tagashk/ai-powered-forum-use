import { StatusCodes } from "http-status-codes";
import { getAdminAnalyticsService } from "../admin.service/analytics.service.js";
import {
  deleteAdminAnswerService,
  deleteAdminQuestionService,
  getAdminOverviewService,
  listAdminUsersService,
  updateAdminUserRoleService,
  listAdminQuestionsService,
  listAdminAnswersService,
  listAdminDocumentsService,
  listAdminReportsService,
  getPrivateReportEvidenceService,
  resolveAdminReportService,
  moderateAnswerService,
  moderateQuestionService,
  updateAdminUserAccountStateService,
  listModerationAuditLogsService,
  getAdminUserDetailService,
} from "../admin.service/admin.service.js";

export const getAdminOverviewController = async (req, res, next) => {
  try {
    const data = await getAdminOverviewService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getAdminAnalyticsController = async (req, res, next) => {
  try {
    const data = await getAdminAnalyticsService(req.query);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminUsersController = async (req, res, next) => {
  try {
    const data = await listAdminUsersService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateAdminUserRoleController = async (req, res, next) => {
  try {
    const data = await updateAdminUserRoleService({
      userId: req.params.userId,
      role: req.body.role,
      actingAdminId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateAdminUserAccountStateController = async (req, res, next) => {
  try {
    const data = await updateAdminUserAccountStateService({
      userId: req.params.userId,
      actingAdminId: req.user.id,
      state: req.body.state,
      reason: req.body.reason,
      suspensionDays: req.body.suspensionDays,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteAdminQuestionController = async (req, res, next) => {
  try {
    const data = await deleteAdminQuestionService(req.params.questionId);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteAdminAnswerController = async (req, res, next) => {
  try {
    const data = await deleteAdminAnswerService(req.params.answerId);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminQuestionsController = async (req, res, next) => {
  try {
    const data = await listAdminQuestionsService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminAnswersController = async (req, res, next) => {
  try {
    const data = await listAdminAnswersService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminDocumentsController = async (req, res, next) => {
  try {
    const data = await listAdminDocumentsService();
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listAdminReportsController = async (req, res, next) => {
  try {
    const data = await listAdminReportsService({
      status: req.query.status,
      targetType: req.query.targetType,
      reason: req.query.reason,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getPrivateReportEvidenceController = async (req, res, next) => {
  try {
    const data = await getPrivateReportEvidenceService({
      reportId: req.params.reportId,
      actorId: req.user.id,
    });
    res
      .set("Cache-Control", "no-store")
      .status(StatusCodes.OK)
      .json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const resolveAdminReportController = async (req, res, next) => {
  try {
    const data = await resolveAdminReportService({
      reportId: req.params.reportId,
      status: req.body.status,
      action: req.body.action,
      note: req.body.note,
      suspensionDays: req.body.suspensionDays,
      actorId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const moderateQuestionController = async (req, res, next) => {
  try {
    const data = await moderateQuestionService({
      questionId: req.params.questionId,
      action: req.body.action,
      actorId: req.user.id,
      note: req.body.note,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const moderateAnswerController = async (req, res, next) => {
  try {
    const data = await moderateAnswerService({
      answerId: req.params.answerId,
      action: req.body.action,
      actorId: req.user.id,
      note: req.body.note,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listModerationAuditLogsController = async (req, res, next) => {
  try {
    const data = await listModerationAuditLogsService({
      limit: req.query.limit,
      targetType: req.query.targetType,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getAdminUserDetailController = async (req, res, next) => {
  try {
    const data = await getAdminUserDetailService({
      userId: req.params.userId,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
