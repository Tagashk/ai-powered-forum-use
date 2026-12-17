import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { db } from "../db/config.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { ServiceUnavailableError } from "../src/utils/errors/index.js";
import { consumeToken } from "../src/api/auth/authToken.service.js";

// Fixed limits for this file; set before the RAG service reads them.
process.env.RAG_CHUNK_CHARS = "100";
process.env.RAG_CHUNK_OVERLAP = "20";
process.env.RAG_MAX_CHUNKS_PER_DOC = "5";
process.env.RAG_MAX_PDFS_PER_USER = "2";
const { splitChunksWithPages, createDocumentFromUploadService } = await import(
  "../src/api/rag/service/rag.service.js"
);

const originalExecute = db.execute;
let dir;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "forum-rag-upload-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});
afterEach(() => {
  db.execute = originalExecute;
});

const exists = (path) =>
  access(path).then(
    () => true,
    () => false,
  );

const upload = async (name, bytes) => {
  const path = join(dir, name);
  await writeFile(path, bytes);
  return { path, originalname: name, size: bytes.length };
};

test("long paragraphs are cut to the chunk size with overlap", () => {
  const chunks = splitChunksWithPages("x".repeat(250));
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.content.length <= 100));
});

test("chunking stops at the per-document chunk limit", () => {
  const text = Array.from({ length: 50 }, (_, i) => `para ${i} `.repeat(15)).join(
    "\n\n",
  );
  assert.equal(splitChunksWithPages(text).length, 5);
});

test("upload is refused once the user holds the maximum number of PDFs", async () => {
  const queries = [];
  db.execute = async (sql) => {
    queries.push(sql);
    return [[{ count: 2 }]];
  };
  const file = await upload("limit.pdf", Buffer.from("%PDF-1.4 test"));

  await assert.rejects(
    createDocumentFromUploadService({ userId: 1, file }),
    (error) => error.statusCode === 400 && /up to 2 PDFs/.test(error.message),
  );
  assert.equal(queries.length, 1);
  assert.equal(await exists(file.path), false);
});

test("a duplicate is found through the stored hash without reading files", async () => {
  const bytes = Buffer.from("%PDF-1.4 duplicate");
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(bytes).digest("hex");
  db.execute = async (sql) => {
    if (/COUNT\(\*\)/.test(sql)) return [[{ count: 0 }]];
    if (/content_sha256 = \?/.test(sql))
      return [
        [
          {
            document_id: 4,
            storage_path: "/nonexistent.pdf",
            content_sha256: hash,
          },
        ],
      ];
    throw new Error(`unexpected query: ${sql}`);
  };
  const file = await upload("dup.pdf", bytes);

  await assert.rejects(
    createDocumentFromUploadService({ userId: 1, file }),
    (error) => error.statusCode === 400 && /already been uploaded/.test(error.message),
  );
  assert.equal(await exists(file.path), false);
});

test("a non-PDF file is rejected as a bad request, not a server error", async () => {
  db.execute = async (sql) =>
    /COUNT\(\*\)/.test(sql) ? [[{ count: 0 }]] : [[]];
  const file = await upload("fake.pdf", Buffer.from("not a pdf"));

  await assert.rejects(
    createDocumentFromUploadService({ userId: 1, file }),
    (error) => error.statusCode === 400 && /not a valid PDF/.test(error.message),
  );
  assert.equal(await exists(file.path), false);
});

const respond = (error) => {
  const res = {
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(error, { method: "GET", originalUrl: "/x" }, res, () => {});
  } finally {
    console.error = originalError;
  }
  return res;
};

test("unexpected server errors do not reveal their message", () => {
  const res = respond(new Error("ENOENT: /srv/secret/path.pdf"));
  assert.equal(res.code, 500);
  assert.doesNotMatch(res.body.msg, /secret/);
});

test("the app's own errors and client errors keep their message", () => {
  assert.equal(
    respond(new ServiceUnavailableError("Assistant is busy")).body.msg,
    "Assistant is busy",
  );
  const clientError = Object.assign(new Error("Bad JSON body"), {
    statusCode: 400,
  });
  assert.equal(respond(clientError).body.msg, "Bad JSON body");
});

test("a token can only be consumed by the request that claims it", async () => {
  let used = false;
  const execute = async (sql) => {
    if (sql.startsWith("UPDATE")) {
      if (used) return { affectedRows: 0 };
      used = true;
      return { affectedRows: 1 };
    }
    return [{ token_id: 3, user_id: 7 }];
  };

  const [first, second] = await Promise.all([
    consumeToken({ token: "t", purpose: "reset_password" }, execute),
    consumeToken({ token: "t", purpose: "reset_password" }, execute),
  ]);
  assert.deepEqual(
    [first, second].filter(Boolean),
    [{ userId: 7, tokenId: 3 }],
  );
});
