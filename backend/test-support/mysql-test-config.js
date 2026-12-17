import mysql from "mysql2/promise";

export const mysqlTestOptions = (env = process.env) => {
  const {
    TEST_DB_HOST: host,
    TEST_DB_PORT: port,
    TEST_DB_USER: user,
    TEST_DB_PASS: password,
    TEST_DB_NAME: database,
  } = env;
  if (!host || !port || !user || !password || !database) {
    throw new Error(
      "All TEST_DB_HOST, TEST_DB_PORT, TEST_DB_USER, TEST_DB_PASS and TEST_DB_NAME values are required",
    );
  }
  if (
    !["localhost", "127.0.0.1", "::1"].includes(host) ||
    !Number.isInteger(Number(port)) ||
    Number(port) < 1 ||
    Number(port) > 65535 ||
    !/^[a-zA-Z0-9_]+_test$/.test(database) ||
    user.toLowerCase() === "root" ||
    user === env.DB_USER ||
    database === env.DB_NAME
  ) {
    throw new Error(
      "Unsafe MySQL test configuration: use a local dedicated *_test database and a separate non-root account",
    );
  }
  // The host is validated as loopback above, so fetching MySQL 8's login key
  // cannot be intercepted on a network (see databaseOptions in db/config.js).
  return {
    host,
    port: Number(port),
    user,
    password,
    database,
    allowPublicKeyRetrieval: true,
  };
};

export const createTestConnection = () =>
  mysql.createConnection(mysqlTestOptions());
