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

// Number of reverse proxies in front of the app (Hostinger: 1). Express then
// takes req.ip from X-Forwarded-For, so per-IP rate limits see real clients
// instead of the proxy. Unset means no proxy is trusted.
export const trustProxyHops = (env = process.env) => {
  const raw = env.TRUST_PROXY?.trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) {
    throw new Error(
      "TRUST_PROXY must be the number of proxy hops in front of the app, e.g. 1",
    );
  }
  return Number(raw);
};

export const configureHttpMiddleware = (app, env = process.env) => {
  const origins = clientOrigins(env);
  const development = !env.NODE_ENV || env.NODE_ENV === "development";

  const hops = trustProxyHops(env);
  if (hops !== null) app.set("trust proxy", hops);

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
