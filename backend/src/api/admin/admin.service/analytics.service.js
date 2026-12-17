import { db } from "../../../../db/config.js";
import { BadRequestError } from "../../../utils/errors/index.js";

const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 365;

export function validateAnalyticsRange({ startDate, endDate }) {
  const parse = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      return null;
    const time = Date.parse(`${value}T00:00:00.000Z`);
    if (
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== value
    )
      return null;
    return time;
  };
  const start = parse(startDate);
  const end = parse(endDate);
  if (
    start === null ||
    end === null ||
    startDate < "1000-01-01" ||
    endDate > "9999-12-30"
  ) {
    throw new BadRequestError(
      "startDate and endDate must be valid YYYY-MM-DD UTC dates",
    );
  }
  if (end < start || (end - start) / DAY + 1 > MAX_DAYS) {
    throw new BadRequestError(
      `Date range must be ordered and no longer than ${MAX_DAYS} days`,
    );
  }
  return { startDate, endDate, start, endExclusive: end + DAY };
}

export async function getAdminAnalyticsService(query) {
  const range = validateAnalyticsRange(query);
  const start = `${range.startDate} 00:00:00`;
  const end = `${new Date(range.endExclusive).toISOString().slice(0, 10)} 00:00:00`;
  const params = [start, end];
  const connection = await db.getConnection();
  let originalZone;
  let zoneChanged = false;
  try {
    const [[zone]] = await connection.query(
      "SELECT @@session.time_zone AS time_zone",
    );
    originalZone = zone.time_zone;
    // TIMESTAMP values are interpreted in the MySQL session timezone.
    zoneChanged = true;
    await connection.query("SET time_zone = '+00:00'");
    const execute = async (sql, values = params) =>
      (await connection.execute(sql, values))[0];
    const signups =
      await execute(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count
      FROM users WHERE created_at >= ? AND created_at < ? GROUP BY day`);
    const questions =
      await execute(`SELECT DATE_FORMAT(q.created_at, '%Y-%m-%d') AS day, COUNT(*) AS count,
      SUM(NOT EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.question_id AND a.moderation_status = 'visible')) AS unanswered
      FROM questions q WHERE q.moderation_status = 'visible' AND q.created_at >= ? AND q.created_at < ? GROUP BY day`);
    const answers = await execute(
      `SELECT a_day AS day, COUNT(*) AS count FROM (SELECT DATE_FORMAT(a.created_at, '%Y-%m-%d') AS a_day
      FROM answers a JOIN questions q ON q.question_id = a.question_id AND q.moderation_status = 'visible'
      WHERE a.moderation_status = 'visible' AND a.created_at >= ? AND a.created_at < ?) answer_days GROUP BY a_day`,
    );
    const activitySource = `SELECT q.user_id, DATE_FORMAT(q.created_at, '%Y-%m-%d') AS day FROM questions q
      WHERE q.moderation_status = 'visible' AND q.created_at >= ? AND q.created_at < ?
      UNION SELECT a.user_id, DATE_FORMAT(a.created_at, '%Y-%m-%d') AS day FROM answers a
      JOIN questions q ON q.question_id = a.question_id AND q.moderation_status = 'visible'
      WHERE a.moderation_status = 'visible' AND a.created_at >= ? AND a.created_at < ?`;
    const activityParams = [...params, ...params];
    const active = await execute(
      `SELECT day, COUNT(*) AS count FROM (${activitySource}) activity GROUP BY day`,
      activityParams,
    );
    const [{ count: activeUsers }] = await execute(
      `SELECT COUNT(DISTINCT user_id) AS count FROM (${activitySource}) activity`,
      activityParams,
    );
    const topics =
      await execute(`SELECT t.name, COUNT(*) AS count FROM questions q
      JOIN question_tags qt ON qt.question_id = q.question_id JOIN tags t ON t.tag_id = qt.tag_id
      WHERE q.moderation_status = 'visible' AND q.created_at >= ? AND q.created_at < ?
      GROUP BY t.tag_id, t.name ORDER BY count DESC, t.name ASC LIMIT 10`);

    const daily = [];
    const byDay = new Map();
    for (let time = range.start; time < range.endExclusive; time += DAY) {
      const row = {
        date: new Date(time).toISOString().slice(0, 10),
        signups: 0,
        activeUsers: 0,
        questions: 0,
        answers: 0,
        unanswered: 0,
      };
      daily.push(row);
      byDay.set(row.date, row);
    }
    for (const [rows, key] of [
      [signups, "signups"],
      [questions, "questions"],
      [answers, "answers"],
      [active, "activeUsers"],
    ]) {
      for (const row of rows) {
        const target = byDay.get(row.day);
        if (target) {
          target[key] = Number(row.count);
          if (key === "questions") target.unanswered = Number(row.unanswered);
        }
      }
    }
    const totals = daily.reduce(
      (sum, row) => ({
        signups: sum.signups + row.signups,
        questions: sum.questions + row.questions,
        answers: sum.answers + row.answers,
        unanswered: sum.unanswered + row.unanswered,
      }),
      { signups: 0, questions: 0, answers: 0, unanswered: 0 },
    );
    return {
      startDate: range.startDate,
      endDate: range.endDate,
      totals: { ...totals, activeUsers: Number(activeUsers) },
      daily,
      topics: topics.map((topic) => ({
        name: topic.name,
        count: Number(topic.count),
      })),
    };
  } finally {
    if (zoneChanged) {
      try {
        await connection.query("SET time_zone = ?", [originalZone]);
      } catch (error) {
        connection.destroy();
        throw error;
      }
    }
    connection.release();
  }
}
