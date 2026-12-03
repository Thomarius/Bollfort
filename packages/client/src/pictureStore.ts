/**
 * The looks' pictures kept between visits (`stylePreview.ts`), in IndexedDB: the saves'
 * `localStorage` holds about 5 MB for the whole game, and the 48 pictures, the looks' and the
 * corners', are 0.6 MB as data URLs at a screen's density of 1 and 1.5 MB at 2 (2026-12-03),
 * which a campaign's save must never be crowded out by. Each picture is kept under a key that begins with everything it was drawn by — the build,
 * the graphics, the density, the motion (`pictureKeyPrefix` in `stylePreview.ts`) — and every
 * picture under another beginning is deleted as the store is opened, so it holds one set.
 *
 * Nothing here may stop the game: a store that fails to open, read or write (a private window,
 * a full disk) is a store with nothing in it, and the pictures are drawn as before.
 */

const DATABASE = 'bollfort-pictures';
const STORE = 'pictures';

function opened(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

let database: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  database ??= opened();
  return database;
}

/**
 * Every picture kept under `prefix`, by key, the others deleted. Read once, by a cursor over
 * the whole store: a few dozen entries, faster together than asked for one by one.
 */
export async function loadPictures(prefix: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const base = await db();
  if (base === null) return found;
  return new Promise((resolve) => {
    try {
      const transaction = base.transaction(STORE, 'readwrite');
      const request = transaction.objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor === null) return;
        const key = String(cursor.key);
        if (key.startsWith(prefix) && typeof cursor.value === 'string') {
          found.set(key, cursor.value);
        } else {
          cursor.delete();
        }
        cursor.continue();
      };
      transaction.oncomplete = () => resolve(found);
      // What was read before the failure is still good.
      transaction.onerror = () => resolve(found);
      transaction.onabort = () => resolve(found);
    } catch {
      resolve(found);
    }
  });
}

/** Kept for next time; a failure only means it is drawn again then. */
export async function savePicture(key: string, picture: string): Promise<void> {
  const base = await db();
  if (base === null) return;
  try {
    base.transaction(STORE, 'readwrite').objectStore(STORE).put(picture, key);
  } catch {
    // Not kept.
  }
}
