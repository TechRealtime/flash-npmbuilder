import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Search,
  ExternalLink,
  Download,
  Trash2,
  Edit2,
  Check,
  Copy,
  Layers,
  FolderOpen,
  ScanSearch,
  Undo2,
  Redo2,
  Loader2,
  Info,
  FolderSearch,
} from "lucide-react";
import { api } from "../services/api";

export default function ProjectsDrawer({
  isOpen,
  onClose,
  projects = [],
  isExternal = false,
  onDeleteProject,
  onDeleteBatch,
  onRenameProject,
  onTogglePersistence,
  onSelectProject,
  onOpenLocation,
  getDownloadUrl,
  enableAnimations = true,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onRefreshBuilds,
}) {
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [editingId, setEditingId] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [deletingIds, setDeletingIds] = useState(new Set());
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);

  // Context Menu & Build Details State
  const [contextMenu, setContextMenu] = useState(null); // { x, y, project }
  const [detailsProject, setDetailsProject] = useState(null);
  const [detailsCopied, setDetailsCopied] = useState("");
  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    if (contextMenu) {
      window.addEventListener("click", closeMenu);
      return () => window.removeEventListener("click", closeMenu);
    }
  }, [contextMenu]);

  useEffect(() => {
    if (!isOpen) {
      setContextMenu(null);
    }
  }, [isOpen]);

  // Scan & Restore State
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState([]);
  const [showScanModal, setShowScanModal] = useState(false);
  const [selectedScanFolders, setSelectedScanFolders] = useState(new Set());
  const [scanMessage, setScanMessage] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);

  const filtered = projects.filter((p) =>
    (p.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (p.type || "").toLowerCase().includes(search.toLowerCase())
  );

  const toggleSelect = (id) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const selectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  };

  const handleStartRename = (project) => {
    setEditingId(project.id);
    setRenameValue(project.name);
  };

  const handleSaveRename = (id) => {
    if (renameValue.trim()) {
      onRenameProject(id, renameValue.trim());
    }
    setEditingId(null);
  };

  const copyLan = (id, url) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleScan = async () => {
    setIsScanning(true);
    setScanMessage("");
    try {
      const data = await api.scanUnindexed();
      const list = data?.unindexed || [];
      setScanResults(list);
      if (list.length > 0) {
        setSelectedScanFolders(new Set(list.map((item) => item.folder_name)));
        setShowScanModal(true);
      } else {
        setScanMessage("No unindexed builds found in storage directory.");
        setTimeout(() => setScanMessage(""), 3500);
      }
    } catch (err) {
      setScanMessage("Scan failed. Backend may be offline.");
      setTimeout(() => setScanMessage(""), 3500);
    } finally {
      setIsScanning(false);
    }
  };

  const toggleScanFolder = (folderName) => {
    const next = new Set(selectedScanFolders);
    if (next.has(folderName)) next.delete(folderName);
    else next.add(folderName);
    setSelectedScanFolders(next);
  };

  const handleRestoreSelected = async () => {
    if (selectedScanFolders.size === 0) return;
    setIsRestoring(true);
    try {
      await api.restoreUnindexed(Array.from(selectedScanFolders));
      setShowScanModal(false);
      setScanResults([]);
      if (onRefreshBuilds) {
        await onRefreshBuilds();
      }
    } catch (err) {
      alert("Failed to restore builds: " + err.message);
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex select-none pointer-events-none ${
        isOpen ? "pointer-events-auto" : ""
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity z-10 ${
          enableAnimations ? "duration-300 ease-in-out" : "duration-0"
        } ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Drawer Panel with smooth slide-in from left */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 pointer-events-auto w-full max-w-md bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col h-full max-h-screen min-h-0 overflow-hidden transform transition-transform ${
          enableAnimations ? "duration-300 ease-out" : "duration-0"
        } ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <FolderOpen className="w-5 h-5 text-blue-500 shrink-0" />
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Stored Builds
            </h2>
            <span className="px-2 py-0.5 text-xs rounded-full bg-zinc-100 dark:bg-zinc-800 font-mono text-zinc-600 dark:text-zinc-400">
              {projects.length}
            </span>
          </div>

          {/* Action icons: Undo, Redo, Scan & Restore, Close */}
          <div className="flex items-center space-x-1">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title={canUndo ? "Undo Project Deletion (Ctrl+Z)" : "No project to undo"}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title={canRedo ? "Redo Project Deletion (Ctrl+Y)" : "No project to redo"}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleScan}
              disabled={isScanning}
              title="Scan & Restore: Detects projects restored from Windows Recycle Bin or copied into the Builds directory"
              className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-600 dark:text-blue-400 transition-colors cursor-pointer"
            >
              {isScanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ScanSearch className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scan Status Toast if active */}
        {scanMessage && (
          <div className="px-4 py-2 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900/50 text-[11px] text-blue-600 dark:text-blue-400 font-medium shrink-0 animate-fade-in">
            {scanMessage}
          </div>
        )}

        {/* Search & Batch Actions Bar */}
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 space-y-2 shrink-0">
          {/* Search Input with perfectly aligned center icon */}
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects by name or framework..."
              className="w-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-between text-xs pt-0.5">
            <button
              onClick={selectAll}
              className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium cursor-pointer"
            >
              {selectedIds.size === filtered.length && filtered.length > 0
                ? "Deselect All"
                : "Select All"}
            </button>

            {selectedIds.size > 0 && (
              <button
                disabled={isDeletingBatch}
                onClick={async () => {
                  const targets = Array.from(selectedIds);
                  setIsDeletingBatch(true);
                  try {
                    await onDeleteBatch(targets);
                    setSelectedIds(new Set());
                  } finally {
                    setIsDeletingBatch(false);
                  }
                }}
                className="flex items-center space-x-1 text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer disabled:opacity-60"
              >
                {isDeletingBatch ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Selected ({selectedIds.size})</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Projects List (select-none prevents text highlighting on double-click) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 select-none">
          {filtered.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-zinc-400 dark:text-zinc-600 text-xs space-y-1 select-none">
              <Layers className="w-6 h-6 opacity-40" />
              <span>No builds stored yet</span>
            </div>
          ) : (
            filtered.map((p) => {
              const isSelected = selectedIds.has(p.id);
              const isEditing = editingId === p.id;
              const isDeleting = deletingIds.has(p.id);

              const openContextMenuAt = (clientX, clientY) => {
                const maxX = Math.max(12, window.innerWidth - 210);
                const maxY = Math.max(12, window.innerHeight - 150);
                setContextMenu({
                  x: Math.min(clientX, maxX),
                  y: Math.min(clientY, maxY),
                  project: p,
                });
              };

              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (contextMenu) {
                      setContextMenu(null);
                      return;
                    }
                    if (selectedIds.size > 0) {
                      toggleSelect(p.id);
                    } else {
                      onSelectProject(p);
                      onClose();
                    }
                  }}
                  onDoubleClick={() => {
                    onSelectProject(p);
                    onClose();
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openContextMenuAt(e.clientX, e.clientY);
                  }}
                  onTouchStart={(e) => {
                    longPressTriggeredRef.current = false;
                    const touch = e.touches && e.touches[0];
                    const cx = touch ? touch.clientX : 80;
                    const cy = touch ? touch.clientY : 160;
                    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = setTimeout(() => {
                      longPressTriggeredRef.current = true;
                      openContextMenuAt(cx, cy);
                    }, 480);
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onTouchMove={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  title={
                    selectedIds.size > 0
                      ? "Click to toggle selection • Double-click to load • Right-click for options"
                      : "Click to load into workspace • Right-click for options"
                  }
                  className={`p-3 rounded-xl border transition-all cursor-pointer select-none ${
                    isSelected
                      ? "border-blue-500 bg-blue-50/20 dark:bg-blue-950/20"
                      : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300 dark:hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start space-x-2.5 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleSelect(p.id);
                        }}
                        className="mt-1 rounded border-zinc-300 dark:border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                      />

                      <div className="flex-1 min-w-0">
                        {isEditing ? (
                          <div
                            className="flex items-center space-x-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveRename(p.id);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  setEditingId(null);
                                }
                              }}
                              className="text-xs font-semibold px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 text-zinc-900 dark:text-zinc-100 w-full select-text"
                              autoFocus
                            />
                            <button
                              onClick={() => handleSaveRename(p.id)}
                              className="p-1 text-emerald-500 hover:text-emerald-600 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center space-x-1.5">
                            <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                              {p.name}
                            </h4>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartRename(p);
                              }}
                              className="opacity-40 hover:opacity-100 text-zinc-500 cursor-pointer"
                              title="Rename Project"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <div className="flex items-center space-x-2 mt-1">
                          <span className="px-1.5 py-0.2 text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-medium">
                            {(() => {
                              const t = (p.type || "").toLowerCase();
                              if (t.includes("vite") || t.includes("react")) return "React App";
                              if (t.includes("next")) return "Next.js";
                              if (t.includes("static") || t.includes("html")) return "Static Site";
                              return p.type || "React App";
                            })()}
                          </span>
                          {onTogglePersistence && p.is_temp && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePersistence(p.id, false);
                              }}
                              title="Auto-Clean (Temp): Click to Always Keep"
                              className="px-1.5 py-0.2 text-[10px] rounded font-medium cursor-pointer transition-colors bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25"
                            >
                              Temp
                            </button>
                          )}
                          <span className="text-[10px] text-zinc-400">
                            {p.created_at_readable || "Stored"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Item Actions */}
                    <div
                      className="flex items-center space-x-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Open Preview */}
                      <a
                        href={p.local_url}
                        target="_blank"
                        rel="noreferrer"
                        title="Open in Browser"
                        className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      {/* Copy LAN URL */}
                      <button
                        onClick={() => copyLan(p.id, p.lan_url)}
                        title="Copy LAN URL"
                        className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 transition-colors cursor-pointer"
                      >
                        {copiedId === p.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {/* Download ZIP */}
                      <a
                        href={getDownloadUrl(p.id)}
                        download
                        title="Download ZIP"
                        className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>

                      {/* Move to Recycle Bin */}
                      <button
                        disabled={isDeleting}
                        onClick={async () => {
                          setDeletingIds((prev) => new Set(prev).add(p.id));
                          try {
                            await onDeleteProject(p.id);
                          } finally {
                            setDeletingIds((prev) => {
                              const next = new Set(prev);
                              next.delete(p.id);
                              return next;
                            });
                          }
                        }}
                        title={isDeleting ? "Deleting..." : "Move to Windows Recycle Bin"}
                        className="px-1.5 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 transition-colors cursor-pointer disabled:opacity-70 inline-flex items-center space-x-1"
                      >
                        {isDeleting ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span className="text-[10px] font-medium">Deleting...</span>
                          </>
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer info */}
        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 text-center shrink-0">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            {selectedIds.size > 0
              ? "Selection active: click toggles selection • double-click loads • right-click for menu"
              : "Click to load • Right-click (or hold) for Show, File Location & Details"}
          </span>
        </div>
      </div>

      {/* FLOATING CONTEXT MENU (Right-click / Mobile Hold) */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-60 w-48 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl py-1.5 text-xs select-none pointer-events-auto animate-fade-in"
        >
          <button
            onClick={() => {
              const target = contextMenu.project;
              setContextMenu(null);
              onSelectProject(target);
              onClose();
            }}
            className="w-full px-3 py-2 text-left flex items-center space-x-2 text-zinc-800 dark:text-zinc-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium">Show in Workspace</span>
          </button>

          <button
            disabled={isExternal}
            onClick={async () => {
              const target = contextMenu.project;
              setContextMenu(null);
              if (onOpenLocation) {
                await onOpenLocation(target.id);
              }
            }}
            title={isExternal ? "File location is on remote device" : "Open build folder in File Explorer"}
            className="w-full px-3 py-2 text-left flex items-center space-x-2 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium">Open File Location</span>
          </button>

          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

          <button
            onClick={() => {
              const target = contextMenu.project;
              setContextMenu(null);
              setDetailsProject(target);
            }}
            className="w-full px-3 py-2 text-left flex items-center space-x-2 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 shrink-0 text-blue-500" />
            <span className="font-medium">Details</span>
          </button>
        </div>
      )}

      {/* BUILD DETAILS MODAL (Compact & Scrollable) */}
      {detailsProject && (
        <div
          onClick={() => setDetailsProject(null)}
          className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-auto pointer-events-auto animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[82vh] flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 shrink-0">
              <div className="flex items-center space-x-2 min-w-0">
                <Info className="w-4 h-4 text-blue-500 shrink-0" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  Build Details: {detailsProject.name}
                </h3>
              </div>
              <button
                onClick={() => setDetailsProject(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-2 text-xs">
              {/* Compact 2-col metadata summary */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "Framework", value: detailsProject.type || "Web App" },
                  { label: "Runtime", value: detailsProject.runtime_mode || "static" },
                  { label: "Storage", value: detailsProject.is_temp ? "Temp (Auto-Clean)" : "Always Keep" },
                  { label: "Status", value: detailsProject.status || "Ready" },
                  { label: "Project ID", value: detailsProject.id },
                  { label: "Created", value: detailsProject.created_at_readable || "Stored" },
                ].map((cell) => (
                  <div key={cell.label} className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800 min-w-0">
                    <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400 block">
                      {cell.label}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 truncate block" title={String(cell.value)}>
                      {cell.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* URLs & Paths */}
              {[
                { label: "Local URL", value: detailsProject.local_url },
                { label: "LAN URL", value: detailsProject.lan_url },
                { label: "Cloudflare URL", value: detailsProject.cf_url || "Not deployed" },
                { label: "Build Folder", value: detailsProject.path || "N/A" },
                { label: "ZIP Archive", value: detailsProject.zip_path || "N/A" },
              ].map((row) => (
                <div key={row.label} className="flex flex-col space-y-0.5 p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {row.label}
                    </span>
                    {row.value && row.value !== "Not deployed" && row.value !== "N/A" && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(String(row.value));
                          setDetailsCopied(row.label);
                          setTimeout(() => setDetailsCopied(""), 1500);
                        }}
                        className="text-[10px] text-blue-500 hover:underline flex items-center space-x-1 cursor-pointer"
                      >
                        {detailsCopied === row.label ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-500">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 break-all leading-snug">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end space-x-2 px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 shrink-0 bg-zinc-50/50 dark:bg-zinc-900/80">
              {!isExternal && onOpenLocation && (
                <button
                  onClick={() => onOpenLocation(detailsProject.id)}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer flex items-center space-x-1.5"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  <span>Open Folder</span>
                </button>
              )}
              <button
                onClick={() => {
                  onSelectProject(detailsProject);
                  setDetailsProject(null);
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Show in Workspace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCAN & RESTORE POPUP MODAL */}
      {showScanModal && (
        <div
          onClick={() => setShowScanModal(false)}
          className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-auto pointer-events-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center space-x-2">
                <ScanSearch className="w-5 h-5 text-blue-500" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Scan &amp; Restore Unindexed Builds
                </h3>
              </div>
              <button
                onClick={() => setShowScanModal(false)}
                className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Found <b>{scanResults.length}</b> build folder(s) in your storage directory that were restored from the Windows Recycle Bin or copied manually:
            </p>

            <div className="max-h-60 overflow-y-auto space-y-2 border border-zinc-100 dark:border-zinc-800 rounded-xl p-2 bg-zinc-50/50 dark:bg-zinc-950/40 font-mono text-xs">
              {scanResults.map((item) => (
                <label
                  key={item.folder_name}
                  className="flex items-center space-x-2.5 p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedScanFolders.has(item.folder_name)}
                    onChange={() => toggleScanFolder(item.folder_name)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600 focus:ring-0"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100 block truncate">
                      {item.name}
                    </span>
                    <span className="text-[10px] text-zinc-500 block truncate">
                      {item.folder_name} • {item.date_readable}
                    </span>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setShowScanModal(false)}
                className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                onClick={handleRestoreSelected}
                disabled={isRestoring || selectedScanFolders.size === 0}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50 flex items-center space-x-1.5"
              >
                {isRestoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Restore Selected ({selectedScanFolders.size})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
