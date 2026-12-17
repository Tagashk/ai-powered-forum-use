import express from "express";
import { authenticateUser } from "../../middleware/authentication.js";
import { translationRateLimit } from "./translation.rateLimit.js";
import { createTranslation } from "./translation.controller.js";

const router = express.Router();

router.post("/", authenticateUser, translationRateLimit, createTranslation);

export default router;
