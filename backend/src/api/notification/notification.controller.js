import { StatusCodes } from "http-status-codes";
import {
  listNotificationsService,
  getUnreadNotificationCountService,
  markNotificationReadService,
  markAllNotificationsReadService,
} from "./notification.service.js";

export const listNotificationsController = async (req, res, next) => {
  try {
    const notifications = await listNotificationsService(req.user.id);
    const unread = await getUnreadNotificationCountService(req.user.id);
    res
      .status(StatusCodes.OK)
      .json({ success: true, data: notifications, ...unread });
  } catch (error) {
    next(error);
  }
};

export const getUnreadNotificationCountController = async (req, res, next) => {
  try {
    const data = await getUnreadNotificationCountService(req.user.id);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const markNotificationReadController = async (req, res, next) => {
  try {
    const data = await markNotificationReadService(
      req.params.notificationId,
      req.user.id,
    );
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsReadController = async (req, res, next) => {
  try {
    const data = await markAllNotificationsReadService(req.user.id);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
