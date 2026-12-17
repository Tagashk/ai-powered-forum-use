import { StatusCodes } from "http-status-codes";
import {
  getReputationLeaderboardService,
  getUserReputationService,
} from "./reputation.service.js";

export const getMyReputationController = async (req, res, next) => {
  try {
    const data = await getUserReputationService(req.user.id);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getReputationLeaderboardController = async (req, res, next) => {
  try {
    const data = await getReputationLeaderboardService(req.query);
    res.status(StatusCodes.OK).json({ success: true, ...data });
  } catch (error) {
    next(error);
  }
};
