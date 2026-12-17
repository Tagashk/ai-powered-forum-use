import { StatusCodes } from "http-status-codes";
import {
  addCollectionItemService,
  createCollectionService,
  deleteCollectionService,
  getSavedStatusService,
  listCollectionItemsService,
  listCollectionsService,
  listSavedItemsService,
  removeCollectionItemService,
  saveItemService,
  unsaveItemService,
  updateCollectionService,
} from "./saved.service.js";

const respond = (res, data, status = StatusCodes.OK) =>
  res.status(status).json({ success: true, data });

export const listSavedItemsController = async (req, res, next) => {
  try {
    respond(
      res,
      await listSavedItemsService({ userId: req.user.id, ...req.query }),
    );
  } catch (error) {
    next(error);
  }
};

export const saveItemController = async (req, res, next) => {
  try {
    respond(
      res,
      await saveItemService({ userId: req.user.id, ...req.params }),
      StatusCodes.CREATED,
    );
  } catch (error) {
    next(error);
  }
};

export const unsaveItemController = async (req, res, next) => {
  try {
    respond(
      res,
      await unsaveItemService({ userId: req.user.id, ...req.params }),
    );
  } catch (error) {
    next(error);
  }
};

export const getSavedStatusController = async (req, res, next) => {
  try {
    respond(res, await getSavedStatusService(req.user.id, req.body.items));
  } catch (error) {
    next(error);
  }
};

export const listCollectionsController = async (req, res, next) => {
  try {
    respond(res, await listCollectionsService(req.user.id));
  } catch (error) {
    next(error);
  }
};

export const createCollectionController = async (req, res, next) => {
  try {
    respond(
      res,
      await createCollectionService(req.user.id, req.body),
      StatusCodes.CREATED,
    );
  } catch (error) {
    next(error);
  }
};

export const updateCollectionController = async (req, res, next) => {
  try {
    respond(
      res,
      await updateCollectionService(
        req.user.id,
        req.params.collectionId,
        req.body,
      ),
    );
  } catch (error) {
    next(error);
  }
};

export const deleteCollectionController = async (req, res, next) => {
  try {
    respond(
      res,
      await deleteCollectionService(req.user.id, req.params.collectionId),
    );
  } catch (error) {
    next(error);
  }
};

export const listCollectionItemsController = async (req, res, next) => {
  try {
    respond(
      res,
      await listCollectionItemsService(req.user.id, req.params.collectionId),
    );
  } catch (error) {
    next(error);
  }
};

export const addCollectionItemController = async (req, res, next) => {
  try {
    respond(
      res,
      await addCollectionItemService({
        userId: req.user.id,
        collectionId: req.params.collectionId,
        targetType: req.body.targetType,
        targetId: req.body.targetId,
      }),
      StatusCodes.CREATED,
    );
  } catch (error) {
    next(error);
  }
};

export const removeCollectionItemController = async (req, res, next) => {
  try {
    respond(
      res,
      await removeCollectionItemService({ userId: req.user.id, ...req.params }),
    );
  } catch (error) {
    next(error);
  }
};
