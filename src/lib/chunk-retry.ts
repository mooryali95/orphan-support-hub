/**
 * Loading a code chunk that may have gone stale after a deploy ("Failed to fetch dynamically
 * imported module"). One retry first; if that fails too, one full reload per tab, guarded by a
 * sessionStorage flag so it can never loop. Generic and real: trial files import it, never the
 * other way round. Kept small: it ships in the shell every page loads.
 */
export const CHUNK_RELOAD_KEY = "chunk-reload-once";

type ChunkEnv = {
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  reload?: () => void;
};

function defaultEnv(): ChunkEnv {
  if (typeof window === "undefined") return {};
  let storage: ChunkEnv["storage"] = null;
  try {
    storage = window.sessionStorage;
  } catch {
    /* storage blocked: never reload */
  }
  return { storage, reload: () => window.location.reload() };
}

/** `load()` once more on failure; a chunk error that persists reloads the page once per tab. */
export async function importWithRetry<T>(
  load: () => Promise<T>,
  env: ChunkEnv = defaultEnv(),
): Promise<T> {
  const s = env.storage;
  try {
    const m = await load().catch(load);
    try {
      s?.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      /* storage blocked: nothing to clear */
    }
    return m;
  } catch (e) {
    try {
      if (
        /dynamically imported|module script|Loading chunk|preload/i.test(String(e)) &&
        s &&
        env.reload &&
        !s.getItem(CHUNK_RELOAD_KEY)
      ) {
        s.setItem(CHUNK_RELOAD_KEY, "1");
        env.reload();
      }
    } catch {
      /* storage threw: no reload, so no loop */
    }
    throw e;
  }
}
