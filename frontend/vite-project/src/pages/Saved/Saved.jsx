import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, FolderPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { savedService } from "../../services/saved/saved.service.js";
import styles from "./Saved.module.css";

export default function Saved() {
  const [bookmarks, setBookmarks] = useState([]);
  const [bookmarkPage, setBookmarkPage] = useState(1);
  const [bookmarkMeta, setBookmarkMeta] = useState(null);
  const [collections, setCollections] = useState([]);
  const [selectedCollection, setSelectedCollection] = useState(null);
  const [collectionItems, setCollectionItems] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState("");
  const [collectionChoice, setCollectionChoice] = useState({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    const [saved, savedCollections] = await Promise.all([
      savedService.listBookmarks({ page: bookmarkPage }),
      savedService.listCollections(),
    ]);
    setBookmarks(saved.items || []);
    setBookmarkMeta(saved.meta || null);
    setCollections(savedCollections || []);
    if (selectedCollection) {
      const current = (savedCollections || []).find(
        (item) => item.id === selectedCollection,
      );
      if (!current) {
        setSelectedCollection(null);
        setCollectionItems([]);
      }
    }
  }, [bookmarkPage, selectedCollection]);

  useEffect(() => {
    let active = true;
    Promise.all([
      savedService.listBookmarks({ page: bookmarkPage }),
      savedService.listCollections(),
    ])
      .then(([saved, savedCollections]) => {
        if (!active) return;
        setBookmarks(saved.items || []);
        setBookmarkMeta(saved.meta || null);
        setCollections(savedCollections || []);
      })
      .catch((requestError) => active && setError(requestError.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [bookmarkPage]);

  const openCollection = async (id) => {
    setSelectedCollection(id);
    setError("");
    try {
      const result = await savedService.getCollectionItems(id);
      setCollectionItems(result.items || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const createCollection = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await savedService.createCollection({ name, description });
      setName("");
      setDescription("");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const renameCollection = async (collection) => {
    const nextName = editName.trim();
    if (!nextName) return;
    setBusy(true);
    try {
      await savedService.updateCollection(collection.id, {
        name: nextName,
        description: collection.description || "",
      });
      setEditId(null);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteCollection = async (collection) => {
    if (
      !window.confirm(`Delete “${collection.name}” and its saved organization?`)
    )
      return;
    setBusy(true);
    try {
      await savedService.deleteCollection(collection.id);
      if (selectedCollection === collection.id) {
        setSelectedCollection(null);
        setCollectionItems([]);
      }
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const addToCollection = async (item) => {
    const collectionId =
      collectionChoice[`${item.targetType}:${item.targetId}`];
    if (!collectionId) return;
    setBusy(true);
    try {
      await savedService.addCollectionItem(
        collectionId,
        item.targetType,
        item.targetId,
      );
      setCollectionChoice((previous) => ({
        ...previous,
        [`${item.targetType}:${item.targetId}`]: "",
      }));
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const removeFromCollection = async (item) => {
    if (!selectedCollection) return;
    setBusy(true);
    try {
      await savedService.removeCollectionItem(
        selectedCollection,
        item.targetType,
        item.targetId,
      );
      setCollectionItems((previous) =>
        previous.filter(
          (entry) =>
            !(
              entry.targetType === item.targetType &&
              entry.targetId === item.targetId
            ),
        ),
      );
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const removeBookmark = async (item) => {
    setBusy(true);
    setError("");
    try {
      await savedService.setBookmark(item.targetType, item.targetId, false);
      if (bookmarks.length === 1 && bookmarkPage > 1) {
        setBookmarkPage((page) => page - 1);
      } else {
        await refresh();
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading)
    return (
      <main className={styles.page} role="status">
        Loading saved content…
      </main>
    );

  const collection = collections.find((item) => item.id === selectedCollection);
  const visibleItems = collection ? collectionItems : bookmarks;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.icon}>
          <Bookmark size={22} />
        </div>
        <div>
          <p className={styles.eyebrow}>Your library</p>
          <h1>Saved content</h1>
          <p>Keep useful questions and answers close at hand.</p>
        </div>
      </header>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <section
        className={styles.collections}
        aria-labelledby="collections-title"
      >
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="collections-title">Collections</h2>
            <p>Private folders to organize your references.</p>
          </div>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => {
              setSelectedCollection(null);
              setCollectionItems([]);
            }}
          >
            All bookmarks
          </button>
        </div>
        <div className={styles.collectionGrid}>
          {collections.map((item) => (
            <article
              key={item.id}
              className={`${styles.collectionCard} ${item.id === selectedCollection ? styles.collectionActive : ""}`}
            >
              {editId === item.id ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    renameCollection(item);
                  }}
                >
                  <input
                    aria-label="Collection name"
                    maxLength={100}
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                  />
                  <button disabled={busy} type="submit">
                    Save
                  </button>
                  <button type="button" onClick={() => setEditId(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  className={styles.collectionOpen}
                  type="button"
                  onClick={() => openCollection(item.id)}
                >
                  <FolderPlus size={18} />
                  <strong>{item.name}</strong>
                  <span>{item.itemCount} items</span>
                </button>
              )}
              <div className={styles.collectionActions}>
                <button
                  type="button"
                  aria-label={`Rename ${item.name}`}
                  onClick={() => {
                    setEditId(item.id);
                    setEditName(item.name);
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.name}`}
                  disabled={busy}
                  onClick={() => deleteCollection(item)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          ))}
          <form className={styles.createForm} onSubmit={createCollection}>
            <label htmlFor="collection-name">New collection</label>
            <input
              id="collection-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              placeholder="e.g. React patterns"
              required
            />
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              placeholder="Description (optional)"
              aria-label="Collection description"
            />
            <button type="submit" disabled={busy}>
              <Plus size={16} /> Create
            </button>
          </form>
        </div>
      </section>

      <section className={styles.content}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>{collection ? collection.name : "Bookmarks"}</h2>
            <p>
              {collection
                ? visibleItems.length
                : (bookmarkMeta?.total ?? visibleItems.length)}{" "}
              saved{" "}
              {(collection
                ? visibleItems.length
                : (bookmarkMeta?.total ?? visibleItems.length)) === 1
                ? "item"
                : "items"}
            </p>
          </div>
        </div>
        {!collection && bookmarkMeta && (
          <div className={styles.itemActions} aria-label="Bookmark pages">
            <button
              type="button"
              className={styles.backButton}
              disabled={!bookmarkMeta.hasPreviousPage || busy}
              onClick={() => setBookmarkPage((page) => page - 1)}
            >
              Previous
            </button>
            <span>
              Page {bookmarkMeta.page} of {Math.max(bookmarkMeta.totalPages, 1)}
            </span>
            <button
              type="button"
              className={styles.backButton}
              disabled={!bookmarkMeta.hasNextPage || busy}
              onClick={() => setBookmarkPage((page) => page + 1)}
            >
              Next
            </button>
          </div>
        )}
        {visibleItems.length === 0 ? (
          <div className={styles.empty}>
            <Bookmark size={24} />
            <strong>No saved content yet</strong>
            <span>
              Use the Save action on a question or answer to add it here.
            </span>
          </div>
        ) : (
          <ul className={styles.itemList}>
            {visibleItems.map((item) => {
              const key = `${item.targetType}:${item.targetId}`;
              return (
                <li className={styles.item} key={key}>
                  <div className={styles.itemType}>{item.targetType}</div>
                  <div className={styles.itemBody}>
                    <Link to={`/questions/${item.questionHash}`}>
                      <strong>{item.title}</strong>
                    </Link>
                    <p>{item.excerpt}</p>
                    <small>
                      {item.authorFirstName
                        ? `By ${item.authorFirstName} ${item.authorLastName || ""}`
                        : "Saved item"}
                    </small>
                  </div>
                  {collection ? (
                    <button
                      className={styles.iconButton}
                      type="button"
                      disabled={busy}
                      onClick={() => removeFromCollection(item)}
                      aria-label="Remove from collection"
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <div className={styles.itemActions}>
                      <select
                        value={collectionChoice[key] || ""}
                        onChange={(event) =>
                          setCollectionChoice((previous) => ({
                            ...previous,
                            [key]: event.target.value,
                          }))
                        }
                        aria-label="Choose collection"
                      >
                        <option value="">Add to collection</option>
                        {collections.map((folder) => (
                          <option value={folder.id} key={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                      <button
                        className={styles.iconButton}
                        type="button"
                        disabled={busy || !collectionChoice[key]}
                        onClick={() => addToCollection(item)}
                        aria-label="Add to collection"
                      >
                        <FolderPlus size={16} />
                      </button>
                      <button
                        className={styles.iconButton}
                        type="button"
                        disabled={busy}
                        onClick={() => removeBookmark(item)}
                        aria-label="Remove bookmark"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
