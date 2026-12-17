import { describe, expect, it, vi } from "vitest";

vi.mock("../core/api.client.js", () => ({ apiClient: { get: vi.fn() } }));
import { apiClient } from "../core/api.client.js";
import {
  mergeMessages,
  messageReadStatus,
  messagesService,
  pageHasMore,
} from "./messages.service.js";

describe("messaging pagination", () => {
  it("passes search and pagination to conversations and returns metadata", async () => {
    const response = { data: [], meta: { page: 2, limit: 25, hasMore: true } };
    apiClient.get.mockResolvedValueOnce({ data: response });
    expect(
      await messagesService.listConversations("Ada", { page: 2, limit: 25 }),
    ).toEqual(response);
    expect(apiClient.get).toHaveBeenLastCalledWith(
      "/api/messages/conversations",
      { params: { page: 2, limit: 25, search: "Ada" } },
    );
  });

  it("passes pagination to blocked users and returns metadata", async () => {
    const response = {
      data: [{ userId: 3 }],
      meta: { page: 2, hasMore: false },
    };
    apiClient.get.mockResolvedValueOnce({ data: response });
    expect(await messagesService.blockedUsers({ page: 2, limit: 25 })).toEqual(
      response,
    );
    expect(apiClient.get).toHaveBeenLastCalledWith(
      "/api/messages/blocked-users",
      { params: { page: 2, limit: 25 } },
    );
  });

  it("respects server metadata and falls back to page length", () => {
    expect(pageHasMore({ data: [1], meta: { hasMore: false } }, 1)).toBe(false);
    expect(pageHasMore({ data: [], meta: { hasNextPage: true } }, 25)).toBe(
      true,
    );
    expect(pageHasMore({ data: [1] }, 1)).toBe(true);
    expect(pageHasMore({ data: [] }, 1)).toBe(false);
  });
});

describe("message read status", () => {
  it("updates sent messages when polling returns a read timestamp", () => {
    const sent = { messageId: 1, createdAt: "2026-01-01", readAt: null };
    expect(messageReadStatus(sent)).toBe("Sent");
    const [updated] = mergeMessages(
      [sent],
      [{ ...sent, readAt: "2026-01-02" }],
    );
    expect(messageReadStatus(updated)).toBe("Read");
  });
});
