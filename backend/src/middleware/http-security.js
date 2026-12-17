import cors from "cors";
import express from "express";
import helmet from "helmet";
import { avatarStatic } from "../api/profile/avatar.upload.config.js";

const LOCAL_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173"];

export const clientOrigins = (env = process.env) => {
  const development = !env.NODE_ENV || env.NODE_ENV === "development";
  const configured = env.CLIENT_URL?.trim();
  if (!configured) {
    if (development) return LOCAL_ORIGINS;
    throw new Error(
      "CLIENT_URL must specify at least one origin outside development",
    );
  }

  return configured.split(",").map((entry) => {
    const origin = entry.trim();
    let url;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CLIENT_URL origin: ${origin}`);
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      origin.includes("*") ||
      origin !== url.origin
    ) {
      throw new Error(`Invalid CLIENT_URL origin: ${origin}`);
    }
    return origin;
  });
};

export const configureHttpMiddleware = (app, env = process.env) => {
  const origins = clientOrigins(env);
  const development = !env.NODE_ENV || env.NODE_ENV === "development";

  app.use(
    helmet({
      // Avoid HTTPS upgrades breaking local HTTP development, including Safari.
      strictTransportSecurity: development ? false : undefined,
      contentSecurityPolicy: development
        ? { directives: { "upgrade-insecure-requests": null } }
        : undefined,
    }),
  );
  app.use(cors({ origin: origins }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use("/avatars", avatarStatic());
  app.use("/uploads/avatars", avatarStatic());
};
