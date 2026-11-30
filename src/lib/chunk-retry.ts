/**
 * Loading a code chunk that may have gone stale after a deploy ("Failed to fetch dynamically
 * imported module"). One retry first; if that fails too, one full reload per tab, guarded by a
 * sessionStorage flag so it can never loop. Generic and real: trial files import it, never the
 * other way round.
 */
export const CHUNK_RELOAD_KEY = "chunk-reload-once";

const CHUNK_ERROR =
  /dynamically imported module|Importing a module script failed|Loading chunk|Unable to preload/i;

const isChunkError = (e: unknown) => e instanceof Error && CHUNK_ERROR.test(e.message);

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
    storage = null;
  }
  return { storage, reload: () => window.location.reload() };
}

/** Reload once per tab; false when the flag is already set or storage cannot hold it. */
function reloadOnce(env: ChunkEnv): boolean {
  try {
    if (!env.storage || env.storage.getItem(CHUNK_RELOAD_KEY)) return false;
    env.storage.setItem(CHUNK_RELOAD_KEY, "1");
  } catch {
    return false;
  }
  env.reload?.();
  return true;
}

/** `load()` once more on failure; a chunk error that persists reloads the page once per tab. */
export async function importWithRetry<T>(
  load: () => Promise<T>,
  env: ChunkEnv = defaultEnv(),
): Promise<T> {
  let m: T;
  try {
    m = await load();
  } catch {
    try {
      m = await load();
    } catch (e) {
      if (isChunkError(e) && env.reload) reloadOnce(env);
      throw e;
    }
  }
  try {
    env.storage?.removeItem(CHUNK_RELOAD_KEY);
  } catch {
    /* storage blocked: nothing to clear */
  }
  return m;
}
