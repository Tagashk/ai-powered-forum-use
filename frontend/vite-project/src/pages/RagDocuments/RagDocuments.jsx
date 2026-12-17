import { useCallback, useEffect, useRef, useState } from "react";
import {
  FileText,
  Search,
  Upload,
  Trash2,
  MessageSquare,
  Eye,
} from "lucide-react";

import {
  deleteRagDocument,
  getRagDocumentFileBlob,
  listRagDocuments,
  queryRagDocument,
  queryRagDocumentStream,
  searchRagDocument,
  uploadRagDocument,
} from "../../services/rag/rag.service.js";
import useActionDialog from "../../components/ActionDialog/useActionDialog.jsx";
import styles from "./RagDocuments.module.css";

const TABS = [
  { id: "ask", label: "Ask AI", icon: MessageSquare },
  { id: "search", label: "Semantic Search", icon: Search },
  { id: "preview", label: "PDF Preview", icon: Eye },
];

export default function RagDocuments() {
  const inputRef = useRef(null);
  const [dialog, ask] = useActionDialog();
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeTab, setActiveTab] = useState("ask");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState(null);
  const [searchResults, setSearchResults] = useState([]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadProgress, setUploadProgress] = useState({
    current: 0,
    total: 0,
  });
  const [pendingFiles, setPendingFiles] = useState([]);

  const loadDocuments = useCallback(async () => {
    try {
      setError("");
      const rows = await listRagDocuments();
      setDocuments(rows);
      if (!selectedId && rows.length > 0) setSelectedId(rows[0].document_id);
    } catch (err) {
      setError(err.message);
    }
  }, [selectedId]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      loadDocuments();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadDocuments]);

  const handleUploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const pdfFiles = files.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf"),
    );

    if (!pdfFiles.length) {
      setError("Please select PDF file(s).");
      return;
    }

    const uniqueFiles = [];
    const duplicateNames = [];

    for (const file of pdfFiles) {
      const normalizedName = file.name.trim().toLowerCase();
      const stem = normalizedName.replace(/\.pdf$/i, "");
      const alreadySelected = uniqueFiles.some(
        (item) =>
          item.name.trim().toLowerCase() === normalizedName &&
          item.size === file.size,
      );
      const alreadyUploaded = documents.some(
        (document) =>
          String(document.title || "")
            .trim()
            .toLowerCase() === stem && Number(document.byte_size) === file.size,
      );

      if (alreadySelected || alreadyUploaded) {
        duplicateNames.push(file.name);
      } else {
        uniqueFiles.push(file);
      }
    }

    setPendingFiles((current) => {
      const combined = [...current];
      for (const file of uniqueFiles) {
        const duplicate = combined.some(
          (item) =>
            item.name.trim().toLowerCase() === file.name.trim().toLowerCase() &&
            item.size === file.size,
        );
        if (!duplicate) combined.push(file);
        else duplicateNames.push(file.name);
      }
      return combined;
    });

    const messages = [];
    if (pdfFiles.length !== files.length) {
      messages.push("Non-PDF files were skipped.");
    }
    if (duplicateNames.length) {
      messages.push(
        `Duplicate PDF${duplicateNames.length === 1 ? "" : "s"} skipped: ${[...new Set(duplicateNames)].join(", ")}`,
      );
    }
    setError(messages.join(" "));
  };

  const handleUploadSelected = async () => {
    if (!pendingFiles.length || uploading) return;

    setUploading(true);
    setUploadProgress({ current: 0, total: pendingFiles.length });
    const createdDocuments = [];
    const uploadErrors = [];

    for (let index = 0; index < pendingFiles.length; index += 1) {
      const file = pendingFiles[index];
      setUploadProgress({ current: index + 1, total: pendingFiles.length });
      try {
        const created = await uploadRagDocument(file);
        if (created?.document_id) createdDocuments.push(created);
      } catch (requestError) {
        uploadErrors.push(`${file.name}: ${requestError.message}`);
      }
    }

    setPendingFiles([]);
    await loadDocuments();
    if (createdDocuments.length) {
      setSelectedId(createdDocuments[0].document_id);
    }
    setError(uploadErrors.join(" • "));
    setUploading(false);
    setUploadProgress({ current: 0, total: 0 });
  };

  const handleDelete = async (documentId) => {
    const confirmed = await ask({
      title: "Delete this PDF?",
      message: "This permanently removes the PDF and its indexed text.",
      confirmLabel: "Delete PDF",
      tone: "danger",
      action: async () => {},
    });
    if (!confirmed) return;

    try {
      setBusy(true);
      await deleteRagDocument(documentId);
      const next = documents.filter((item) => item.document_id !== documentId);
      setDocuments(next);
      setSelectedId(next[0]?.document_id ?? null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleClearFailed = async () => {
    const failed = documents.filter(
      (document) => String(document.status || "").toLowerCase() === "failed",
    );
    if (!failed.length) return;

    const confirmed = await ask({
      title: `Delete ${failed.length} failed PDF${failed.length === 1 ? "" : "s"}?`,
      message: "This removes the failed uploads and any partial indexed data.",
      confirmLabel: "Clear failed uploads",
      tone: "danger",
      action: async () => {},
    });
    if (!confirmed) return;

    try {
      setBusy(true);
      setError("");
      for (const document of failed) {
        await deleteRagDocument(document.document_id);
      }
      const failedIds = new Set(failed.map((document) => document.document_id));
      const next = documents.filter(
        (document) => !failedIds.has(document.document_id),
      );
      setDocuments(next);
      setSelectedId((current) =>
        next.some((document) => document.document_id === current)
          ? current
          : (next[0]?.document_id ?? null),
      );
    } catch (requestError) {
      setError(requestError.message);
      await loadDocuments();
    } finally {
      setBusy(false);
    }
  };

  const runSearch = async (event) => {
    event?.preventDefault();
    if (!selectedId || !query.trim()) return;
    try {
      setBusy(true);
      setError("");
      const rows = await searchRagDocument(selectedId, query.trim(), 5);
      setSearchResults(rows);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const runQuery = async (event) => {
    event?.preventDefault();
    if (!selectedId || !query.trim()) return;
    try {
      setBusy(true);
      setError("");
      setAnswer({ answer: "", sources: [] });
      const result = await queryRagDocumentStream(
        selectedId,
        query.trim(),
        [],
        {
          onChunk: (chunk) => {
            setAnswer((previous) => ({
              ...(previous || { sources: [] }),
              answer: `${previous?.answer || ""}${chunk}`,
            }));
          },
        },
      );

      if (!result) {
        const fallback = await queryRagDocument(selectedId, query.trim(), []);
        setAnswer(fallback);
        return;
      }

      setAnswer(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedDocument = documents.find(
    (item) => item.document_id === selectedId,
  );

  useEffect(() => {
    if (activeTab !== "preview" || !selectedId) return;

    let cancelled = false;

    getRagDocumentFileBlob(selectedId)
      .then((blob) => {
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(blob);
        setPreviewUrl((previousUrl) => {
          if (previousUrl) URL.revokeObjectURL(previousUrl);
          return nextUrl;
        });
      })
      .catch((err) => setError(err.message));

    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedId]);

  return (
    <main className={styles.page}>
      {dialog}

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <aside className={styles.sidebarPanel}>
        <div
          className={styles.dropzone}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            handleUploadFiles(event.dataTransfer.files);
          }}
        >
          <Upload size={22} />
          <strong>Select PDF files</strong>
          <span>Drag & drop or choose multiple PDFs, then click Upload</span>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            Choose PDFs
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(event) => {
              handleUploadFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </div>

        {pendingFiles.length > 0 && (
          <div className={styles.pendingPanel}>
            <div className={styles.pendingHeader}>
              <strong>Ready to upload</strong>
              <span>
                {pendingFiles.length} PDF{pendingFiles.length === 1 ? "" : "s"}
              </span>
            </div>
            {pendingFiles.map((file) => (
              <div
                className={styles.pendingFile}
                key={`${file.name}-${file.size}`}
              >
                <FileText size={15} />
                <span>{file.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    setPendingFiles((current) =>
                      current.filter((item) => item !== file),
                    )
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className={styles.uploadButton}
              onClick={handleUploadSelected}
              disabled={uploading}
            >
              {uploading
                ? `Uploading ${uploadProgress.current} of ${uploadProgress.total}...`
                : `Upload ${pendingFiles.length} PDF${pendingFiles.length === 1 ? "" : "s"}`}
            </button>
          </div>
        )}

        <div className={styles.documentList}>
          <div className={styles.documentListHeader}>
            <span>Documents</span>
            {documents.some(
              (document) =>
                String(document.status || "").toLowerCase() === "failed",
            ) && (
              <button
                type="button"
                className={styles.clearFailedButton}
                disabled={busy}
                onClick={handleClearFailed}
              >
                <Trash2 size={14} /> Clear failed
              </button>
            )}
          </div>

          {documents.map((document) => (
            <div
              className={`${styles.documentCard} ${selectedId === document.document_id ? styles.selected : ""}`}
              key={document.document_id}
            >
              <button
                type="button"
                className={styles.documentItem}
                onClick={() => {
                  setSelectedId(document.document_id);
                  setAnswer(null);
                  setSearchResults([]);
                }}
              >
                <FileText size={18} />
                <span>
                  <strong>{document.title}</strong>
                  <small>{document.status}</small>
                </span>
              </button>
              <button
                type="button"
                className={styles.documentDeleteButton}
                disabled={busy}
                onClick={() => handleDelete(document.document_id)}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          ))}
        </div>
      </aside>

      <section className={styles.workspace}>
        {selectedDocument ? (
          <>
            <header className={styles.header}>
              <div>
                <p>Selected PDF</p>
                <h1>{selectedDocument.title}</h1>
              </div>
              <button
                type="button"
                className={styles.deleteButton}
                disabled={busy}
                onClick={() => handleDelete(selectedDocument.document_id)}
              >
                <Trash2 size={16} /> Delete
              </button>
            </header>

            <nav className={styles.tabs}>
              {TABS.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  className={activeTab === tab.id ? styles.activeTab : ""}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <tab.icon size={16} /> {tab.label}
                </button>
              ))}
            </nav>

            {activeTab !== "preview" && (
              <form
                className={styles.queryForm}
                onSubmit={activeTab === "ask" ? runQuery : runSearch}
              >
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={
                    activeTab === "ask"
                      ? "Ask from this PDF..."
                      : "Search this PDF..."
                  }
                />
                <button type="submit" disabled={busy || !query.trim()}>
                  {busy
                    ? "Working..."
                    : activeTab === "ask"
                      ? "Ask AI"
                      : "Search"}
                </button>
              </form>
            )}

            {activeTab === "ask" && (
              <div className={styles.resultPanel}>
                {answer ? (
                  <>
                    <h2>AI Answer</h2>
                    <p>{answer.answer}</p>
                    {(answer.sources || []).length > 0 && (
                      <div className={styles.sources}>
                        <h3>Sources</h3>
                        {answer.sources.map((source, index) => (
                          <details key={source.chunkId || index}>
                            <summary>
                              Source {index + 1} ·{" "}
                              {Number(source.similarity).toFixed(2)}
                            </summary>
                            <p>{source.content}</p>
                          </details>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className={styles.empty}>
                    Ask a question grounded in this PDF.
                  </p>
                )}
              </div>
            )}

            {activeTab === "search" && (
              <div className={styles.resultPanel}>
                {searchResults.length === 0 ? (
                  <p className={styles.empty}>
                    Relevant PDF excerpts will appear here.
                  </p>
                ) : (
                  searchResults.map((result) => (
                    <article key={result.chunkId} className={styles.resultCard}>
                      <span>Similarity {result.similarity}</span>
                      <p>{result.content}</p>
                    </article>
                  ))
                )}
              </div>
            )}

            {activeTab === "preview" && (
              <iframe
                className={styles.pdfPreview}
                title="PDF preview"
                src={previewUrl}
              />
            )}
          </>
        ) : (
          <div className={styles.emptyWorkspace}>
            <FileText size={38} />
            <h1>No PDF selected</h1>
            <p>Upload a PDF to start Ask AI, Semantic Search, or Preview.</p>
          </div>
        )}
      </section>
    </main>
  );
}
