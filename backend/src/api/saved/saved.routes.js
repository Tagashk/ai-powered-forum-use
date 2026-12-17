import express from "express";
import { body, param, query } from "express-validator";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import {
  addCollectionItemController,
  createCollectionController,
  deleteCollectionController,
  getSavedStatusController,
  listCollectionItemsController,
  listCollectionsController,
  listSavedItemsController,
  removeCollectionItemController,
  saveItemController,
  unsaveItemController,
  updateCollectionController,
} from "./saved.controller.js";

const router = express.Router();
const positiveId = (field) =>
  param(field)
    .isInt({ min: 1 })
    .withMessage(`${field} must be a positive integer`);
const collectionBody = [
  body("name").isString().trim().isLength({ min: 1, max: 100 }),
  body("description")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 500 }),
];
const contentBody = [
  body("targetType").isIn(["question", "answer"]),
  body("targetId").isInt({ min: 1 }),
];

router.use(authenticateUser);

router.post(
  "/bookmarks/status",
  body("items").isArray({ max: 100 }),
  body("items.*.targetType").isIn(["question", "answer"]),
  body("items.*.targetId").isInt({ min: 1 }),
  validationErrorHandler,
  getSavedStatusController,
);

router.get(
  "/bookmarks",
  query("page").optional().isInt({ min: 1 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  validationErrorHandler,
  listSavedItemsController,
);
router.put(
  "/bookmarks/:targetType/:targetId",
  param("targetType").isIn(["question", "answer"]),
  positiveId("targetId"),
  validationErrorHandler,
  saveItemController,
);
router.delete(
  "/bookmarks/:targetType/:targetId",
  param("targetType").isIn(["question", "answer"]),
  positiveId("targetId"),
  validationErrorHandler,
  unsaveItemController,
);

router.get("/collections", listCollectionsController);
router.post(
  "/collections",
  collectionBody,
  validationErrorHandler,
  createCollectionController,
);
router.get(
  "/collections/:collectionId/items",
  positiveId("collectionId"),
  validationErrorHandler,
  listCollectionItemsController,
);
router.post(
  "/collections/:collectionId/items",
  positiveId("collectionId"),
  ...contentBody,
  validationErrorHandler,
  addCollectionItemController,
);
router.delete(
  "/collections/:collectionId/items/:targetType/:targetId",
  positiveId("collectionId"),
  param("targetType").isIn(["question", "answer"]),
  positiveId("targetId"),
  validationErrorHandler,
  removeCollectionItemController,
);
router.patch(
  "/collections/:collectionId",
  positiveId("collectionId"),
  ...collectionBody,
  validationErrorHandler,
  updateCollectionController,
);
router.delete(
  "/collections/:collectionId",
  positiveId("collectionId"),
  validationErrorHandler,
  deleteCollectionController,
);

export default router;
