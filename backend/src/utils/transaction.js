import { db } from "../../db/config.js";

const RETRYABLE_LOCK_ERRORS = new Set([
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
]);
const MAX_ATTEMPTS = 3;

// Never replay a transaction if commit may have succeeded or rollback failed.
export const runTransaction = async (operation) => {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const connection = await db.getConnection();
    let committing = false;
    let discard = false;
    try {
      await connection.beginTransaction();
      const result = await operation(connection);
      committing = true;
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        discard = true;
        throw new AggregateError(
          [error, rollbackError],
          "Transaction rollback failed",
        );
      }
      if (
        committing ||
        !RETRYABLE_LOCK_ERRORS.has(error?.code) ||
        attempt === MAX_ATTEMPTS
      ) {
        throw error;
      }
    } finally {
      if (discard && typeof connection.destroy === "function")
        connection.destroy();
      else connection.release();
    }
  }
};
