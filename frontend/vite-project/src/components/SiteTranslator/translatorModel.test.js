import { describe, expect, it } from "vitest";
import {
  isCurrentTranslationItem,
  isPrivateContent,
} from "./translatorModel.js";

function element(parent = null, privateContent = false) {
  return {
    nodeType: 1,
    parentElement: parent,
    isConnected: true,
    privateContent,
    closest(selector) {
      if (selector !== "[data-private-content]")
        throw new Error("Unexpected selector");
      return this.privateContent
        ? this
        : this.parentElement?.closest(selector) || null;
    },
  };
}

describe("translation privacy", () => {
  it("detects a private root and descendants, including text nodes", () => {
    const root = element(null, true);
    const child = element(root);
    expect(isPrivateContent(root)).toBe(true);
    expect(isPrivateContent(child)).toBe(true);
    expect(isPrivateContent({ nodeType: 3, parentElement: child })).toBe(true);
    expect(isPrivateContent(element())).toBe(false);
    expect(isPrivateContent(null)).toBe(false);
  });

  it("rejects stale, disconnected, or newly private queued text, attributes, and names", () => {
    for (const kind of ["text", "attribute", "name"]) {
      const node = element();
      let value = "original";
      let source = kind === "name" ? "Full Name" : value;
      const item = {
        node,
        original: value,
        sourceText: source,
        read: () => value,
        source: () => source,
      };
      expect(isCurrentTranslationItem(item)).toBe(true);
      value = "new content";
      expect(isCurrentTranslationItem(item)).toBe(false);
      value = "original";
      source = "changed source";
      expect(isCurrentTranslationItem(item)).toBe(false);
      source = item.sourceText;
      node.parentElement = element(null, true);
      expect(isCurrentTranslationItem(item)).toBe(false);
      node.parentElement = null;
      node.isConnected = false;
      expect(isCurrentTranslationItem(item)).toBe(false);
    }
  });
});
