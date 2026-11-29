// Free mode: a switch in the header. On, every agent request asks the server for the free Gemini models, so testing never
// spends the LiteLLM (Claude) quota. Off, the server uses its main provider. The choice is kept in this browser.
export const MODE_KEY = "crew.mode";
const EVENT = "crew-mode";

const store = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};

// "free" or "main" (the server's own provider).
export const getMode = () => (store()?.getItem(MODE_KEY) === "free" ? "free" : "main");

export function setMode(mode) {
  try {
    store()?.setItem(MODE_KEY, mode === "free" ? "free" : "main");
  } catch {
    /* the switch then simply does not stick */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

// useSyncExternalStore pieces for the header switch.
export function subscribeMode(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
