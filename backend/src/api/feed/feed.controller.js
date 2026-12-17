import { StatusCodes } from "http-status-codes";
import { getPersonalizedFeedService } from "../follow/follow.service.js";

export const getPersonalizedFeedController = async (req, res, next) => {
  try {
    const result = await getPersonalizedFeedService({
      userId: req.user.id,
      ...req.query,
    });
    res.status(StatusCodes.OK).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};
