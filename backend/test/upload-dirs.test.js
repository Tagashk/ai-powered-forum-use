import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test } from "node:test";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const originalEnv = { ...process.env };
let importCount = 0;

// A unique query string loads a fresh copy of the module with the current env.
const loadRagConfig = () =>
  import(`../src/api/rag/rag.uplode.config.js?case=${importCount++}`);

afterEach(() => {
  process.env = { ...originalEnv };
});

test("RAG_UPLOAD_DIR moves RAG uploads outside the app folder and creates it", async () => {
  const base = await mkdtemp(path.join(tmpdir(), "rag-uploads-"));
  const target = path.join(base, "persistent", "rag");
  try {
    process.env.RAG_UPLOAD_DIR = target;
    const { uploadRoot } = await loadRagConfig();
    assert.equal(uploadRoot, target);
    assert.ok(existsSync(target), "upload directory is created on startup");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("RAG uploads default to backend/uploads/rag", async () => {
  delete process.env.RAG_UPLOAD_DIR;
  const { uploadRoot } = await loadRagConfig();
  assert.equal(uploadRoot, path.join(backendRoot, "uploads", "rag"));
});

test("AVATAR_UPLOAD_DIR accepts an absolute path", async () => {
  process.env.AVATAR_UPLOAD_DIR = "/srv/forum-uploads/avatars";
  const { avatarUploadRoot } = await import(
    "../src/api/profile/avatar.upload.config.js"
  );
  assert.equal(avatarUploadRoot(), "/srv/forum-uploads/avatars");
});
