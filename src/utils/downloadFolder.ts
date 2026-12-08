export type DownloadFolderMode =
  | "browser_default"
  | "native_folder"
  | "workspace_folder";

export interface DownloadFolderPrefs {
  mode: DownloadFolderMode;
  nativeFolderName: string | null;
  workspaceFolderName: string;
  alsoBrowserDownload: boolean;
}

export interface SaveDownloadResult {
  filename: string;
  savedToNativeFolder: string | null;
  savedToWorkspaceFolder: string | null;
  triggeredBrowserDownload: boolean;
  fallbackReason?: string;
}

export interface WorkspaceFolderEntry {
  name: string;
  fileCount: number;
  totalBytes: number;
  updatedAt: string;
}

export interface WorkspaceSavedFileEntry {
  name: string;
  sizeBytes: number;
  updatedAt: string;
  downloadUrl: string;
}

interface FsWritableStream {
  write(data: Blob | BufferSource | string): Promise<void>;
  close(): Promise<void>;
}

interface FsFileHandle {
  createWritable(): Promise<FsWritableStream>;
}

export interface FsDirectoryHandle {
  name: string;
  kind: "directory";
  queryPermission?: (desc?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
}

const PREFS_STORAGE_KEY = "apsara_download_folder_prefs_v1";
const IDB_NAME = "apsaradub_download_folder_db";
const IDB_STORE = "handles";
const IDB_KEY = "primary_dir_handle";
const DEFAULT_WORKSPACE_FOLDER = "ApsaraDub-Exports";

let cachedDirHandle: FsDirectoryHandle | null = null;
let cachedNativePermission: PermissionState | "unsupported" = "prompt";

const listeners = new Set<() => void>();
const saveToastListeners = new Set<(res: SaveDownloadResult) => void>();

export function subscribeDownloadFolderPrefs(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function subscribeDownloadSaveResults(
  cb: (res: SaveDownloadResult) => void
): () => void {
  saveToastListeners.add(cb);
  return () => {
    saveToastListeners.delete(cb);
  };
}

function notifyPrefsListeners() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

function notifySaveResult(res: SaveDownloadResult) {
  for (const cb of saveToastListeners) {
    try {
      cb(res);
    } catch {
      // ignore listener errors
    }
  }
}

export function getDownloadFolderPrefs(): DownloadFolderPrefs {
  const defaults: DownloadFolderPrefs = {
    mode: "browser_default",
    nativeFolderName: null,
    workspaceFolderName: DEFAULT_WORKSPACE_FOLDER,
    alsoBrowserDownload: true,
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DownloadFolderPrefs>;
    const mode: DownloadFolderMode =
      parsed.mode === "native_folder" ||
      parsed.mode === "workspace_folder" ||
      parsed.mode === "browser_default"
        ? parsed.mode
        : "browser_default";
    return {
      mode,
      nativeFolderName:
        typeof parsed.nativeFolderName === "string" && parsed.nativeFolderName.trim()
          ? parsed.nativeFolderName.trim()
          : null,
      workspaceFolderName:
        typeof parsed.workspaceFolderName === "string" &&
        parsed.workspaceFolderName.trim()
          ? parsed.workspaceFolderName.trim()
          : DEFAULT_WORKSPACE_FOLDER,
      alsoBrowserDownload:
        typeof parsed.alsoBrowserDownload === "boolean"
          ? parsed.alsoBrowserDownload
          : mode !== "native_folder",
    };
  } catch {
    return defaults;
  }
}

export function saveDownloadFolderPrefs(
  patch: Partial<DownloadFolderPrefs>
): DownloadFolderPrefs {
  const current = getDownloadFolderPrefs();
  const next: DownloadFolderPrefs = { ...current, ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
  }
  notifyPrefsListeners();
  return next;
}

export function isNativeDirectoryPickerSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    typeof (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker === "function"
  );
}

export function isLikelyInIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getCachedNativeHandleState(): {
  handle: FsDirectoryHandle | null;
  permission: PermissionState | "unsupported";
} {
  return {
    handle: cachedDirHandle,
    permission: isNativeDirectoryPickerSupported()
      ? cachedNativePermission
      : "unsupported",
  };
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed opening handle DB"));
  });
}

async function storeDirHandleInIdb(handle: FsDirectoryHandle | null): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, IDB_KEY);
      } else {
        store.delete(IDB_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IDB errors
  }
}

async function loadDirHandleFromIdb(): Promise<FsDirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FsDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FsDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function restoreSavedNativeFolderHandle(): Promise<{
  name: string | null;
  permission: PermissionState | "unsupported";
}> {
  if (!isNativeDirectoryPickerSupported()) {
    cachedNativePermission = "unsupported";
    return { name: null, permission: "unsupported" };
  }
  const handle = await loadDirHandleFromIdb();
  if (!handle) {
    cachedDirHandle = null;
    cachedNativePermission = "prompt";
    return { name: null, permission: "prompt" };
  }
  cachedDirHandle = handle;
  let perm: PermissionState = "prompt";
  try {
    if (typeof handle.queryPermission === "function") {
      perm = await handle.queryPermission({ mode: "readwrite" });
    } else {
      perm = "granted";
    }
  } catch {
    perm = "prompt";
  }
  cachedNativePermission = perm;
  saveDownloadFolderPrefs({ nativeFolderName: handle.name });
  return { name: handle.name, permission: perm };
}

export async function requestNativeFolderPermission(): Promise<boolean> {
  if (!cachedDirHandle) {
    const restored = await restoreSavedNativeFolderHandle();
    if (!restored.name || !cachedDirHandle) return false;
  }
  try {
    if (typeof cachedDirHandle.requestPermission === "function") {
      const perm = await cachedDirHandle.requestPermission({ mode: "readwrite" });
      cachedNativePermission = perm;
      notifyPrefsListeners();
      return perm === "granted";
    }
    cachedNativePermission = "granted";
    notifyPrefsListeners();
    return true;
  } catch {
    return false;
  }
}

export async function pickNativeDownloadFolder(): Promise<{
  ok: boolean;
  folderName?: string;
  cancelled?: boolean;
  reason?: "unsupported" | "iframe_blocked" | "error";
  errorMessage?: string;
}> {
  if (!isNativeDirectoryPickerSupported()) {
    return {
      ok: false,
      reason: "unsupported",
      errorMessage:
        "កម្មវិធីរុករក (Browser) នេះមិនទាន់គាំទ្រការជ្រើស Folder កុំព្យូទ័រផ្ទាល់ទេ (សូមប្រើ Chrome ឬ Edge ឬប្រើ Folder កម្មវិធីខាងក្រោម)។",
    };
  }
  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: {
          id?: string;
          mode?: "read" | "readwrite";
        }) => Promise<FsDirectoryHandle>;
      }
    ).showDirectoryPicker;
    const handle = await picker({
      id: "apsaradub-downloads",
      mode: "readwrite",
    });
    cachedDirHandle = handle;
    cachedNativePermission = "granted";
    await storeDirHandleInIdb(handle);
    saveDownloadFolderPrefs({
      mode: "native_folder",
      nativeFolderName: handle.name,
      alsoBrowserDownload: false,
    });
    return { ok: true, folderName: handle.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, cancelled: true };
    }
    const msg = err instanceof Error ? err.message : String(err);
    const isIframeSec =
      (err instanceof DOMException && err.name === "SecurityError") ||
      /cross origin|sub frame|user gesture/i.test(msg);
    if (isIframeSec) {
      return {
        ok: false,
        reason: "iframe_blocked",
        errorMessage:
          "Browser មិនអនុញ្ញាតឱ្យបើកផ្ទាំងជ្រើស Folder លើកុំព្យូទ័រនៅក្នុង iFrame Preview ទេ — សូមបើកក្នុង Tab ថ្មី ឬជ្រើស Folder កម្មវិធីខាងក្រោម!",
      };
    }
    return {
      ok: false,
      reason: "error",
      errorMessage: msg || "មិនអាចជ្រើសរើស Folder បានទេ។",
    };
  }
}

export async function clearNativeDownloadFolder(): Promise<void> {
  cachedDirHandle = null;
  cachedNativePermission = "prompt";
  await storeDirHandleInIdb(null);
  const current = getDownloadFolderPrefs();
  saveDownloadFolderPrefs({
    mode: current.mode === "native_folder" ? "browser_default" : current.mode,
    nativeFolderName: null,
    alsoBrowserDownload: true,
  });
}

export function triggerDirectBrowserDownload(
  source: Blob | string,
  filename: string
): void {
  const isBlob = source instanceof Blob;
  const url = isBlob ? URL.createObjectURL(source) : source;
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (isBlob) {
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

async function resolveSourceToBlob(source: Blob | string): Promise<Blob> {
  if (source instanceof Blob) return source;
  const res = await fetch(source);
  if (!res.ok) {
    throw new Error(`Failed reading download source (${res.status})`);
  }
  return res.blob();
}

function sanitizeLocalFilename(filename: string): string {
  const cleaned = filename.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").trim();
  return cleaned || `apsaradub-${Date.now()}.bin`;
}

async function writeBlobToNativeFolder(
  handle: FsDirectoryHandle,
  filename: string,
  blob: Blob
): Promise<boolean> {
  let perm: PermissionState = "granted";
  if (typeof handle.queryPermission === "function") {
    perm = await handle.queryPermission({ mode: "readwrite" });
    if (perm === "prompt" && typeof handle.requestPermission === "function") {
      try {
        perm = await handle.requestPermission({ mode: "readwrite" });
      } catch {
        perm = "denied";
      }
    }
  }
  cachedNativePermission = perm;
  if (perm !== "granted") {
    return false;
  }
  const safeName = sanitizeLocalFilename(filename);
  const fileHandle = await handle.getFileHandle(safeName, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blob);
  } finally {
    await writable.close();
  }
  return true;
}

async function uploadBlobToWorkspaceFolder(
  folderName: string,
  filename: string,
  blob: Blob
): Promise<boolean> {
  const res = await fetch(
    `/api/downloads/save?folder=${encodeURIComponent(
      folderName
    )}&filename=${encodeURIComponent(sanitizeLocalFilename(filename))}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: blob,
    }
  );
  return res.ok;
}

export async function saveDownloadedFile(
  source: Blob | string,
  filename: string,
  opts?: { silent?: boolean }
): Promise<SaveDownloadResult> {
  const prefs = getDownloadFolderPrefs();
  const safeName = sanitizeLocalFilename(filename);
  const result: SaveDownloadResult = {
    filename: safeName,
    savedToNativeFolder: null,
    savedToWorkspaceFolder: null,
    triggeredBrowserDownload: false,
  };

  let resolvedBlob: Blob | null = null;
  const getBlob = async () => {
    if (!resolvedBlob) resolvedBlob = await resolveSourceToBlob(source);
    return resolvedBlob;
  };

  if (prefs.mode === "native_folder") {
    if (!cachedDirHandle) {
      await restoreSavedNativeFolderHandle();
    }
    if (cachedDirHandle) {
      try {
        const blob = await getBlob();
        const wrote = await writeBlobToNativeFolder(cachedDirHandle, safeName, blob);
        if (wrote) {
          result.savedToNativeFolder = cachedDirHandle.name;
        } else {
          result.fallbackReason = "permission_needed";
        }
      } catch (err) {
        result.fallbackReason =
          err instanceof Error ? err.message : "native_write_failed";
      }
    } else {
      result.fallbackReason = "handle_missing";
    }
  } else if (prefs.mode === "workspace_folder") {
    try {
      const blob = await getBlob();
      const uploaded = await uploadBlobToWorkspaceFolder(
        prefs.workspaceFolderName,
        safeName,
        blob
      );
      if (uploaded) {
        result.savedToWorkspaceFolder = prefs.workspaceFolderName;
      }
    } catch (err) {
      result.fallbackReason =
        err instanceof Error ? err.message : "workspace_write_failed";
    }
  }

  const savedDirectlyToPc = Boolean(result.savedToNativeFolder);
  const shouldBrowserDownload =
    !savedDirectlyToPc || prefs.alsoBrowserDownload;

  if (shouldBrowserDownload) {
    triggerDirectBrowserDownload(resolvedBlob ?? source, safeName);
    result.triggeredBrowserDownload = true;
  }

  if (!opts?.silent) {
    notifySaveResult(result);
  }
  return result;
}

export function getActiveFolderDisplayLabel(prefs: DownloadFolderPrefs): string {
  if (prefs.mode === "native_folder" && prefs.nativeFolderName) {
    return `PC: ${prefs.nativeFolderName}`;
  }
  if (prefs.mode === "workspace_folder") {
    return `Folder: ${prefs.workspaceFolderName}`;
  }
  return "Downloads លំនាំដើម";
}
