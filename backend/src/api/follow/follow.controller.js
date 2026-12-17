import { StatusCodes } from "http-status-codes";
import {
  getFollowSettingsService,
  setDeveloperFollowService,
  setTagFollowService,
} from "./follow.service.js";

export const getFollowSettingsController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({
        success: true,
        data: await getFollowSettingsService(req.user.id),
      });
  } catch (error) {
    next(error);
  }
};

export const followTagController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({
        success: true,
        data: await setTagFollowService(req.user.id, req.params.tagId, true),
      });
  } catch (error) {
    next(error);
  }
};

export const unfollowTagController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({
        success: true,
        data: await setTagFollowService(req.user.id, req.params.tagId, false),
      });
  } catch (error) {
    next(error);
  }
};

export const followDeveloperController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({
        success: true,
        data: await setDeveloperFollowService(
          req.user.id,
          req.params.userId,
          true,
        ),
      });
  } catch (error) {
    next(error);
  }
};

export const unfollowDeveloperController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({
        success: true,
        data: await setDeveloperFollowService(
          req.user.id,
          req.params.userId,
          false,
        ),
      });
  } catch (error) {
    next(error);
  }
};
