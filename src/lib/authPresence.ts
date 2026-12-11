const DB_NAME = "firebaseLocalStorageDb";
const STORE = "firebaseLocalStorage";

/**
 * Is somebody probably signed in, without loading the Firebase SDK?
 *
 * Firebase Auth persists its session to IndexedDB, so we can peek at it for a
 * few hundred bytes instead of pulling ~470kB of SDK into the landing page.
 * This only decides whether to lazy-load the account chip — it is a hint, not
 * an authorisation check, and the chip re-confirms with real auth state.
 */
export async function hasPersistedSession(): Promise<boolean> {
  try {
    if (typeof indexedDB === "undefined") return false;

    // Don't create the database just by asking. If Firebase has never run in
    // this browser, the database won't exist and opening it would make one.
    if (typeof indexedDB.databases === "function") {
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d.name === DB_NAME)) return false;
    }

    return await new Promise<boolean>((resolve) => {
      const req = indexedDB.open(DB_NAME);
      req.onerror = () => resolve(false);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.close();
          return resolve(false);
        }
        const keys = db.transaction(STORE, "readonly").objectStore(STORE).getAllKeys();
        keys.onsuccess = () => {
          db.close();
          resolve(keys.result.some((k) => String(k).startsWith("firebase:authUser:")));
        };
        keys.onerror = () => {
          db.close();
          resolve(false);
        };
      };
    });
  } catch {
    // Private mode, blocked storage, or no IndexedDB at all.
    return false;
  }
}

/**
 * Tell anyone watching that the session may have changed.
 *
 * The header decides whether to load the account chip from a one-off peek at
 * IndexedDB. Signing in never reloads the page, so without a nudge that peek
 * is permanently stale and a signed-in member keeps seeing "Sign in" until
 * they refresh by hand.
 */
export const AUTH_CHANGED = "bo:auth-changed";

export const announceAuthChange = () => {
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED));
  } catch {
    /* no window: nothing is listening anyway */
  }
};
