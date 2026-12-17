import express from "express";
import { authenticateUser } from "../../middleware/authentication.js";
import {
  listNotificationsController,
  getUnreadNotificationCountController,
  markNotificationReadController,
  markAllNotificationsReadController,
} from "./notification.controller.js";

const router = express.Router();
router.use(authenticateUser);

router.get("/", listNotificationsController);
router.get("/unread-count", getUnreadNotificationCountController);
router.patch("/read-all", markAllNotificationsReadController);
router.patch("/:notificationId/read", markNotificationReadController);

export default router;
