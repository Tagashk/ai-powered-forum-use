import { describe, expect, it } from "vitest";
import { isAuthoredByUser, timeAgo } from "./utils";

describe("timeAgo", () => {
  it("returns an empty string for missing or invalid dates", () => {
    expect(timeAgo(null)).toBe("");
    expect(timeAgo("not-a-date")).toBe("");
  });

  it("formats a future date as just now", () => {
    expect(timeAgo(new Date(Date.now() + 60_000))).toBe("just now");
  });
});

describe("isAuthoredByUser", () => {
  it("compares author and user IDs as strings", () => {
    expect(isAuthoredByUser({ author: { id: 42 } }, { id: "42" })).toBe(true);
  });

  it("returns false when either object is missing", () => {
    expect(isAuthoredByUser(null, { id: 42 })).toBe(false);
    expect(isAuthoredByUser({ author: { id: 42 } }, null)).toBe(false);
  });
});
