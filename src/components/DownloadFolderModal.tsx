import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Folder,
  FolderCheck,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  clearNativeDownloadFolder,
  getCachedNativeHandleState,
  getDownloadFolderPrefs,
  isLikelyInIframe,
  isNativeDirectoryPickerSupported,
  pickNativeDownloadFolder,
  requestNativeFolderPermission,
  restoreSavedNativeFolderHandle,
  saveDownloadFolderPrefs,
  subscribeDownloadFolderPrefs,
  type DownloadFolderPrefs,
  type WorkspaceFolderEntry,
  type WorkspaceSavedFileEntry,
} from "../utils/downloadFolder";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface DownloadFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const DownloadFolderModal: React.FC<DownloadFolderModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [prefs, setPrefs] = useState<DownloadFolderPrefs>(() =>
    getDownloadFolderPrefs()
  );
  const [nativePermission, setNativePermission] = useState<
    PermissionState | "unsupported"
  >(() => getCachedNativeHandleState().permission);
  const [folders, setFolders] = useState<WorkspaceFolderEntry[]>([]);
  const [files, setFiles] = useState<WorkspaceSavedFileEntry[]>([]);
  const [rootPath, setRootPath] = useState<string>("");
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "info" | "success" | "error";
    text: string;
    showOpenTabHint?: boolean;
  } | null>(null);

  const syncPrefsFromStore = useCallback(() => {
    setPrefs(getDownloadFolderPrefs());
    setNativePermission(getCachedNativeHandleState().permission);
  }, []);

  const loadWorkspaceFolders = useCallback(async (targetFolder?: string) => {
    setIsLoadingFolders(true);
    try {
      const folderQuery =
        targetFolder || getDownloadFolderPrefs().workspaceFolderName || "ApsaraDub-Exports";
      const data = await fetchJsonSafe<{
        rootPath?: string;
        activeFolder?: string;
        folders?: WorkspaceFolderEntry[];
        files?: WorkspaceSavedFileEntry[];
      }>(
        `/api/downloads/folders?folder=${encodeURIComponent(folderQuery)}`,
        {},
        { fallbackError: "មិនអាចផ្ទុកបញ្ជី Folder បានទេ" }
      );
      setRootPath(data.rootPath || "");
      setFolders(Array.isArray(data.folders) ? data.folders : []);
      setFiles(Array.isArray(data.files) ? data.files : []);
      if (data.activeFolder && data.activeFolder !== getDownloadFolderPrefs().workspaceFolderName) {
        saveDownloadFolderPrefs({ workspaceFolderName: data.activeFolder });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "មិនអាចផ្ទុកបញ្ជី Folder បានទេ",
      });
    } finally {
      setIsLoadingFolders(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDownloadFolderPrefs(syncPrefsFromStore);
    return unsub;
  }, [syncPrefsFromStore]);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    void restoreSavedNativeFolderHandle().then(() => {
      syncPrefsFromStore();
    });
    void loadWorkspaceFolders();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, loadWorkspaceFolders, onClose, syncPrefsFromStore]);

  if (!isOpen) return null;

  const nativeSupported = isNativeDirectoryPickerSupported();
  const inIframe = isLikelyInIframe();

  const handlePickNativeFolder = async () => {
    setFeedback(null);
    const res = await pickNativeDownloadFolder();
    syncPrefsFromStore();
    if (res.ok && res.folderName) {
      setFeedback({
        type: "success",
        text: `បានភ្ជាប់ Folder កុំព្យូទ័រ «${res.folderName}» រួចរាល់ — រាល់ឯកសារទាញយកនឹងរក្សាទុកចូលទីនេះដោយស្វ័យប្រវត្តិ។`,
      });
      return;
    }
    if (res.cancelled) return;
    setFeedback({
      type: "error",
      text: res.errorMessage || "មិនអាចជ្រើស Folder កុំព្យូទ័របានទេ។",
      showOpenTabHint: res.reason === "iframe_blocked",
    });
  };

  const handleRegrantPermission = async () => {
    const granted = await requestNativeFolderPermission();
    syncPrefsFromStore();
    setFeedback({
      type: granted ? "success" : "error",
      text: granted
        ? "បានអនុញ្ញាតសិទ្ធិសរសេរចូល Folder កុំព្យូទ័រឡើងវិញរួចរាល់!"
        : "មិនទាន់ទទួលបានសិទ្ធិសរសេរចូល Folder ទេ — សូមជ្រើស Folder ម្តងទៀត។",
    });
  };

  const handleDisconnectNativeFolder = async () => {
    await clearNativeDownloadFolder();
    syncPrefsFromStore();
    setFeedback({
      type: "info",
      text: "បានផ្តាច់ Folder កុំព្យូទ័រ ហើយត្រឡប់ទៅទីតាំងទាញយកលំនាំដើម។",
    });
  };

  const handleSelectWorkspaceFolder = async (folderName: string) => {
    saveDownloadFolderPrefs({
      mode: "workspace_folder",
      workspaceFolderName: folderName,
    });
    syncPrefsFromStore();
    await loadWorkspaceFolders(folderName);
    setFeedback({
      type: "success",
      text: `បានជ្រើស Folder កម្មវិធី «${folderName}» សម្រាប់រក្សាទុកឯកសារទាញយក។`,
    });
  };

  const handleCreateWorkspaceFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setIsCreatingFolder(true);
    setFeedback(null);
    try {
      const created = await fetchJsonSafe<{ ok: boolean; name: string }>(
        "/api/downloads/folders",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: clean }),
        },
        { fallbackError: "មិនអាចបង្កើត Folder ថ្មីបានទេ" }
      );
      setNewFolderName("");
      saveDownloadFolderPrefs({
        mode: "workspace_folder",
        workspaceFolderName: created.name,
      });
      syncPrefsFromStore();
      await loadWorkspaceFolders(created.name);
      setFeedback({
        type: "success",
        text: `បានបង្កើត និងជ្រើស Folder «${created.name}» រួចរាល់!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "បង្កើត Folder មិនបានសម្រេច",
      });
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleDeleteWorkspaceFolder = async (folderName: string) => {
    try {
      await fetchJsonSafe(
        `/api/downloads/folders/${encodeURIComponent(folderName)}`,
        { method: "DELETE" },
        { fallbackError: "មិនអាចលុប Folder បានទេ" }
      );
      if (prefs.workspaceFolderName === folderName) {
        saveDownloadFolderPrefs({ workspaceFolderName: "ApsaraDub-Exports" });
      }
      await loadWorkspaceFolders("ApsaraDub-Exports");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "មិនអាចលុប Folder បានទេ",
      });
    }
  };

  const handleDeleteSavedFile = async (filename: string) => {
    try {
      await fetchJsonSafe(
        `/api/downloads/file?folder=${encodeURIComponent(
          prefs.workspaceFolderName
        )}&filename=${encodeURIComponent(filename)}`,
        { method: "DELETE" },
        { fallbackError: "មិនអាចលុបឯកសារបានទេ" }
      );
      await loadWorkspaceFolders(prefs.workspaceFolderName);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "មិនអាចលុបឯកសារបានទេ",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ជ្រើសរើស Folder រក្សាទុកឯកសារទាញយក"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-[#101520] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                ជ្រើសរើស Folder រក្សាទុកឯកសារទាញយក
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                កំណត់ទីតាំងរក្សាទុកវីដេអូ MP4 សំឡេង WAV ភ្លេងសុទ្ធ និងអក្សររត់ SRT
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="p-2 rounded-md border border-white/10 bg-[#0B0E14] hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-lg border text-xs flex flex-col gap-2 ${
                feedback.type === "error"
                  ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                  : feedback.type === "success"
                  ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-200"
                  : "bg-sky-500/10 border-sky-500/35 text-sky-200"
              }`}
            >
              <span>{feedback.text}</span>
              {feedback.showOpenTabHint && typeof window !== "undefined" && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 underline underline-offset-2 font-medium w-fit"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>បើកកម្មវិធីក្នុង Tab ថ្មី (ដើម្បីជ្រើស Folder លើកុំព្យូទ័រផ្ទាល់)</span>
                </a>
              )}
            </div>
          )}

          {/* Mode 1: Native Local Computer Folder */}
          <div
            className={`p-4 rounded-lg border transition-colors space-y-3 ${
              prefs.mode === "native_folder"
                ? "bg-amber-500/10 border-amber-400/50"
                : "bg-[#0B0E14] border-white/10"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <HardDrive className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    ១. Folder លើកុំព្យូទ័រផ្ទាល់ (PC / Mac Local Folder)
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    រក្សាទុកឯកសារទាញយកចូលទៅ Folder លើកុំព្យូទ័ររបស់អ្នកដោយផ្ទាល់ (ដំណើរការលើ Chrome / Edge ក្នុង Tab ធម្មតា)។
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handlePickNativeFolder()}
                  disabled={!nativeSupported}
                  className="px-3.5 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>
                    {prefs.nativeFolderName ? "ប្តូរ Folder PC" : "ជ្រើស Folder PC"}
                  </span>
                </button>
              </div>
            </div>

            {prefs.nativeFolderName && (
              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 text-amber-200">
                  <FolderCheck className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="font-semibold truncate">{prefs.nativeFolderName}</span>
                  <span className="text-[11px] text-slate-400">
                    ·{" "}
                    {nativePermission === "granted"
                      ? "មានសិទ្ធិរក្សាទុកផ្ទាល់"
                      : "ត្រូវការអនុញ្ញាតសិទ្ធិ"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {nativePermission !== "granted" && (
                    <button
                      type="button"
                      onClick={() => void handleRegrantPermission()}
                      className="px-2.5 py-1 rounded border border-amber-400/50 bg-amber-500/20 text-amber-200 text-[11px] font-medium whitespace-nowrap"
                    >
                      អនុញ្ញាតសិទ្ធិ
                    </button>
                  )}
                  {prefs.mode !== "native_folder" && (
                    <button
                      type="button"
                      onClick={() => {
                        saveDownloadFolderPrefs({
                          mode: "native_folder",
                          alsoBrowserDownload: false,
                        });
                        syncPrefsFromStore();
                      }}
                      className="px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 text-[11px] font-medium whitespace-nowrap"
                    >
                      ប្រើ Folder នេះ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDisconnectNativeFolder()}
                    className="px-2.5 py-1 rounded border border-white/10 bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 text-[11px] whitespace-nowrap"
                  >
                    ផ្តាច់
                  </button>
                </div>
              </div>
            )}

            {inIframe && nativeSupported && !prefs.nativeFolderName && typeof window !== "undefined" && (
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                <span>
                  បើមិនអាចបើកផ្ទាំងជ្រើស Folder ក្នុង Preview iFrame បានទេ សូមបើកក្នុង Tab ថ្មី ឬប្រើ Folder កម្មវិធីខាងក្រោម។
                </span>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>បើក Tab ថ្មី</span>
                </a>
              </div>
            )}
          </div>

          {/* Mode 2: Workspace / Server Save Folder */}
          <div
            className={`p-4 rounded-lg border transition-colors space-y-3 ${
              prefs.mode === "workspace_folder"
                ? "bg-sky-500/10 border-sky-400/50"
                : "bg-[#0B0E14] border-white/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Folder className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    ២. Folder រក្សាទុកក្នុងកម្មវិធី (Project Save Folders)
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                    {rootPath
                      ? `ទីតាំង៖ ${rootPath}/${prefs.workspaceFolderName}`
                      : "បង្កើត និងរៀបចំ Folder តាមឈ្មោះរឿងភាគ ដើម្បីរក្សាទុក និងទាញយកពេលក្រោយ"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadWorkspaceFolders()}
                  className="p-1.5 rounded-md border border-white/10 bg-[#121722] hover:bg-white/10 text-slate-300 hover:text-white"
                  title="ផ្ទុកបញ្ជី Folder ឡើងវិញ"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingFolders ? "animate-spin" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => void handleSelectWorkspaceFolder(prefs.workspaceFolderName)}
                  className={`px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                    prefs.mode === "workspace_folder"
                      ? "bg-sky-500/25 border-sky-400/70 text-sky-200"
                      : "bg-[#121722] border-white/15 text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {prefs.mode === "workspace_folder" ? "កំពុងប្រើប្រាស់" : "ប្រើ Folder នេះ"}
                </button>
              </div>
            </div>

            {/* Create new folder */}
            <form onSubmit={handleCreateWorkspaceFolder} className="flex items-center gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="ឈ្មោះ Folder ថ្មី (ឧ. រឿងភាគចិន-ភាគ១)..."
                className="flex-1 min-w-0 px-3 py-1.5 rounded-md bg-[#121722] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={isCreatingFolder || !newFolderName.trim()}
                className="px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {isCreatingFolder ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderPlus className="w-3.5 h-3.5" />
                )}
                <span>បង្កើត Folder</span>
              </button>
            </form>

            {/* Folder list */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {folders.map((folder) => {
                const isSelected =
                  prefs.workspaceFolderName === folder.name &&
                  prefs.mode === "workspace_folder";
                const isFocused = prefs.workspaceFolderName === folder.name;
                return (
                  <div
                    key={folder.name}
                    className={`px-3 py-2 rounded-md border flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? "bg-sky-500/20 border-sky-400/60 text-sky-100"
                        : isFocused
                        ? "bg-white/5 border-white/25 text-white"
                        : "bg-[#121722] border-white/10 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectWorkspaceFolder(folder.name)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <Folder
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? "text-sky-300" : "text-amber-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{folder.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono-tabular">
                          {folder.fileCount} ឯកសារ · {formatBytes(folder.totalBytes)}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {isSelected && <Check className="w-3.5 h-3.5 text-sky-300" />}
                      {folder.name !== "ApsaraDub-Exports" && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteWorkspaceFolder(folder.name)}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                          title="លុប Folder នេះ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Files inside selected workspace folder */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>
                  ឯកសារក្នុង Folder «{prefs.workspaceFolderName}» ({files.length})
                </span>
              </div>
              {files.length === 0 ? (
                <div className="text-[11px] text-slate-500 py-2">
                  មិនទាន់មានឯកសាររក្សាទុកក្នុង Folder នេះនៅឡើយទេ។
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto divide-y divide-white/5 rounded-md border border-white/10 bg-[#121722]">
                  {files.map((file) => (
                    <div
                      key={file.name}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-100 truncate">{file.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono-tabular">
                          {formatBytes(file.sizeBytes)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={file.downloadUrl}
                          download={file.name}
                          className="px-2.5 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-[11px] flex items-center gap-1 whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" />
                          <span>ទាញយក</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedFile(file.name)}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                          title="លុបឯកសារ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Mode 3: Browser Default */}
          <div
            className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
              prefs.mode === "browser_default"
                ? "bg-emerald-500/10 border-emerald-400/50"
                : "bg-[#0B0E14] border-white/10"
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white">
                ៣. ទីតាំង Browser Downloads លំនាំដើម
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                ទាញយកឯកសារតាមការកំណត់លំនាំដើមរបស់ Browser របស់អ្នក។
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                saveDownloadFolderPrefs({
                  mode: "browser_default",
                  alsoBrowserDownload: true,
                });
                syncPrefsFromStore();
              }}
              className={`px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${
                prefs.mode === "browser_default"
                  ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                  : "bg-[#121722] border-white/15 text-slate-300 hover:text-white"
              }`}
            >
              {prefs.mode === "browser_default" ? "កំពុងប្រើប្រាស់" : "ប្រើលំនាំដើម"}
            </button>
          </div>

          {/* Extra option: Also trigger browser download */}
          {prefs.mode !== "browser_default" && (
            <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0E14] border border-white/10 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-100">
                  ទាញយកតាម Browser (Downloads) បន្ថែមផងដែរ
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  បើបិទនៅពេលប្រើ Folder កុំព្យូទ័រ ឯកសារនឹងរក្សាទុកចូល Folder ដែលបានជ្រើសតែម្តង (មិនស្ទួនទេ)។
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.alsoBrowserDownload}
                onChange={(e) => {
                  saveDownloadFolderPrefs({ alsoBrowserDownload: e.target.checked });
                  syncPrefsFromStore();
                }}
                className="accent-amber-500 rounded shrink-0"
              />
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#0B0E14]/80 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-400 truncate">
            ទីតាំងបច្ចុប្បន្ន៖{" "}
            <strong className="text-slate-200">
              {prefs.mode === "native_folder" && prefs.nativeFolderName
                ? `កុំព្យូទ័រ / ${prefs.nativeFolderName}`
                : prefs.mode === "workspace_folder"
                ? `កម្មវិធី / ${prefs.workspaceFolderName}`
                : "Browser Downloads លំនាំដើម"}
            </strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap transition-colors"
          >
            រួចរាល់
          </button>
        </div>
      </div>
    </div>
  );
};
