import dotenv from "dotenv";
dotenv.config();
import mysql from "mysql2/promise";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export const isLoopbackHost = (host) =>
  LOOPBACK_HOSTS.has(String(host ?? "").trim().toLowerCase());

export const databaseOptions = (env = process.env) => {
  const host = env.DB_HOST || "localhost";
  return {
    host,
    user: env.DB_USER || "root",
    password: env.DB_PASS || "",
    database: env.DB_NAME || "evangadi_forum",
    port: env.DB_PORT || 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    // MySQL 8's default caching_sha2_password login needs the server's RSA
    // key on unencrypted connections, which mysql2 3.26+ refuses to fetch
    // because a network attacker could swap it. On the same machine there is
    // no network path to attack, so allow it there and nowhere else.
    allowPublicKeyRetrieval: isLoopbackHost(host),
  };
};

// Database connection pool
export const db = mysql.createPool(databaseOptions());

const ensureParams = (params) => {
  if (params === undefined || params === null) {
    throw new Error("SQL parameters are required");
  }
  
  const isArray = Array.isArray(params);
  const isObject = !isArray && typeof params === "object";
  if (!isArray && !isObject) {
    throw new Error("SQL parameters must be an array or object");
  }
};

export const  safeExecute = async (sql, params) => {
  if (typeof sql !== "string" || sql.trim().length === 0) {
    throw new Error("SQL query must be a non-empty string");
  }
  ensureParams(params);
  const [result] = await db.execute(sql, params);
  return result;
};
