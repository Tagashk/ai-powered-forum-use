import { StatusCodes } from "http-status-codes";
import fs from "fs/promises";
import {
  getProfileService,
  updateProfileService,
  uploadAvatarService,
  removeAvatarService,
  getPublicProfileService,
} from "./profile.service.js";
import {
  hasSupportedImageSignature,
  INVALID_IMAGE_MESSAGE,
} from "./avatar.upload.config.js";
import { BadRequestError } from "../../utils/errors/index.js";

export const getPublicProfileController = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await getPublicProfileService(req.params.userId),
    });
  } catch (error) {
    next(error);
  }
};

export const getProfileController = async (req, res, next) => {
  try {
    res
      .status(StatusCodes.OK)
      .json({ success: true, ...(await getProfileService(req.user.id)) });
  } catch (error) {
    next(error);
  }
};

export const updateProfileController = async (req, res, next) => {
  try {
    res.status(StatusCodes.OK).json({
      success: true,
      message: "Profile updated successfully.",
      ...(await updateProfileService(req.user.id, req.body)),
    });
  } catch (error) {
    next(error);
  }
};

export const uploadAvatarController = async (req, res, next) => {
  try {
    if (!req.file) throw new BadRequestError("An image file is required");
    if (!(await hasSupportedImageSignature(req.file.path))) {
      await fs.unlink(req.file.path).catch(() => {});
      throw new BadRequestError(INVALID_IMAGE_MESSAGE);
    }
    res.status(StatusCodes.OK).json({
      success: true,
      message: "Profile picture uploaded successfully.",
      ...(await uploadAvatarService(req.user.id, req.file)),
    });
  } catch (error) {
    if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
    next(error);
  }
};

export const removeAvatarController = async (req, res, next) => {
  try {
    res.status(StatusCodes.OK).json({
      success: true,
      message: "Profile picture removed.",
      ...(await removeAvatarService(req.user.id)),
    });
  } catch (error) {
    next(error);
  }
};
