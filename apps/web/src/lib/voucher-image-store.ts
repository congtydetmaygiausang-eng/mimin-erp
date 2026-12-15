import type { UploadedFile } from "@/components/ui/ImageUploader";

const DB_NAME = "mimin_voucher_images_db";
const STORE_NAME = "vouchers";
const DB_VERSION = 1;

const memoryCache = new Map<string, UploadedFile[]>();

function keyOf(lenhId: string): string {
  return `mimin_phieu_xuat_moc_${lenhId}`;
}

function openVoucherDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageFallback(key: string): UploadedFile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UploadedFile[]) : [];
  } catch {
    return [];
  }
}

/** Đọc đồng bộ (từ RAM cache hoặc localStorage) cho hàm in HTML */
export function getVoucherFilesSync(lenhId: string): UploadedFile[] {
  const key = keyOf(lenhId);
  const cached = memoryCache.get(key);
  if (cached) return cached;
  const ls = readLocalStorageFallback(key);
  if (ls.length > 0) memoryCache.set(key, ls);
  return ls;
}

/** Đọc bất đồng bộ từ IndexedDB (dung lượng lớn, không bị giới hạn 5MB của localStorage) */
export async function loadVoucherFiles(lenhId: string): Promise<UploadedFile[]> {
  const key = keyOf(lenhId);
  const db = await openVoucherDb();
  if (db) {
    const fromIdb = await new Promise<UploadedFile[] | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result;
          resolve(Array.isArray(val) ? (val as UploadedFile[]) : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) {
      memoryCache.set(key, fromIdb);
      return fromIdb;
    }
  }
  const ls = readLocalStorageFallback(key);
  memoryCache.set(key, ls);
  return ls;
}

/** Lưu ảnh chứng từ vào IndexedDB + RAM cache (+ localStorage nếu còn chỗ) */
export async function saveVoucherFiles(lenhId: string, files: UploadedFile[]): Promise<boolean> {
  const key = keyOf(lenhId);
  const cleanFiles = Array.isArray(files) ? files : [];
  memoryCache.set(key, cleanFiles);

  let savedIdb = false;
  const db = await openVoucherDb();
  if (db) {
    savedIdb = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        if (cleanFiles.length > 0) {
          store.put(cleanFiles, key);
        } else {
          store.delete(key);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  let savedLs = false;
  if (typeof window !== "undefined") {
    try {
      if (cleanFiles.length > 0) {
        localStorage.setItem(key, JSON.stringify(cleanFiles));
      } else {
        localStorage.removeItem(key);
      }
      savedLs = true;
    } catch {
      // localStorage đầy 5MB -> không sao vì đã lưu vào IndexedDB
    }
  }

  return savedIdb || savedLs;
}
