// The translator's storage and wording rules, kept free of React and the
// browser so they can be unit-tested.

export const SIGN_IN_MESSAGE = "Please sign in to use the translator.";
const GENERIC_MESSAGE =
  "Could not translate this page. Select Retry to try again.";
const NETWORK_MESSAGE =
  "Could not reach the translation service. Check your connection and select Retry.";

export const POSITION_KEY = "siteTranslatorPosition.v2";
export const LEGACY_POSITION_KEYS = ["siteTranslatorPosition"];

export function dropLegacyPositions(storage) {
  try {
    LEGACY_POSITION_KEYS.forEach((key) => storage.removeItem(key));
  } catch {
    // Storage may be blocked; the panel then starts at its default spot.
  }
}

export function readSavedPosition(storage) {
  try {
    const saved = JSON.parse(storage.getItem(POSITION_KEY));
    return Number.isFinite(saved?.x) && Number.isFinite(saved?.y)
      ? { x: saved.x, y: saved.y }
      : null;
  } catch {
    return null;
  }
}

export const needsTranslation = (text) => /\p{L}/u.test(text);
export const CHANGE_DEBOUNCE_MS = 500;

// Text nodes use their parent; elements can themselves be the private root.
export function isPrivateContent(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return Boolean(element?.closest("[data-private-content]"));
}

// A queued item may have changed or moved into a private subtree since collection.
export function isCurrentTranslationItem(item) {
  return Boolean(
    item.node.isConnected &&
    !isPrivateContent(item.node) &&
    item.read() === item.original &&
    item.source() === item.sourceText,
  );
}

export function createDebouncer(run, delayMs, timers = globalThis) {
  let timer = null;
  const cancel = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };
  return {
    cancel,
    schedule() {
      cancel();
      timer = timers.setTimeout(() => {
        timer = null;
        run();
      }, delayMs);
    },
  };
}

export const ANCHOR_SELECTOR = "[data-translator-anchor]";
const GAP_PX = 12;

export function defaultTop(anchorBottom) {
  return Number.isFinite(anchorBottom) && anchorBottom > 0
    ? Math.round(anchorBottom) + GAP_PX
    : null;
}

const retryAfterSeconds = (error) => {
  const headers = error?.response?.headers;
  const raw =
    typeof headers?.get === "function"
      ? headers.get("retry-after")
      : headers?.["retry-after"];
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
};

export function translationErrorMessage(error) {
  const status = error?.response?.status;
  if (status === 401) return SIGN_IN_MESSAGE;
  if (status === 429) {
    const seconds = retryAfterSeconds(error);
    return seconds
      ? `You are translating too quickly. Please wait ${seconds} seconds, then select Retry.`
      : "You are translating too quickly. Please wait a moment, then select Retry.";
  }
  if (!error?.response)
    return error?.request ? NETWORK_MESSAGE : GENERIC_MESSAGE;
  const message = error.response.data?.msg;
  return status >= 500 && typeof message === "string" && message
    ? message
    : GENERIC_MESSAGE;
}
