import React, { useRef, useState, useEffect } from "react";
import QRCode from "qrcode";
import { api } from "../services/api";
import {
  FileArchive,
  FolderUp,
  ExternalLink,
  Copy,
  Check,
  Cloud,
  PlusCircle,
  Layers,
  RefreshCw,
  Upload,
  Loader2,
  QrCode,
  X,
  HelpCircle,
  CheckCircle2,
} from "lucide-react";

const NPM_PIPELINE_STEPS = [
  {
    key: "detect",
    label: "Analyze & unpack workspace",
    mobileLabel: "Analyze project",
    min: 0,
    fallbackDetail: "Inspecting package.json & project structure...",
  },
  {
    key: "install",
    label: "Install project dependencies",
    mobileLabel: "Install packages",
    min: 15,
    fallbackDetail: "Installing dependencies & resolving conflicts...",
  },
  {
    key: "compile",
    label: "Compile production bundle",
    mobileLabel: "Compile bundle",
    min: 50,
    fallbackDetail: "Building optimized output & normalizing routes...",
  },
  {
    key: "preview",
    label: "Start local & LAN preview",
    mobileLabel: "Start preview",
    min: 85,
    fallbackDetail: "Binding local & LAN preview servers...",
  },
];

const STATIC_PIPELINE_STEPS = [
  {
    key: "prepare",
    label: "Prepare static workspace",
    mobileLabel: "Prepare files",
    min: 0,
    fallbackDetail: "Packaging HTML, CSS & JS entry files...",
  },
  {
    key: "preview",
    label: "Start local & LAN preview",
    mobileLabel: "Start preview",
    min: 50,
    fallbackDetail: "Launching instant local & LAN preview...",
  },
];

function PulseGridIcon() {
  return (
    <svg
      className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100 shrink-0"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="6"
        height="6"
        rx="1.4"
        className="flashx-grid-cell"
        style={{ animationDelay: "0ms" }}
      />
      <rect
        x="9"
        y="1"
        width="6"
        height="6"
        rx="1.4"
        className="flashx-grid-cell"
        style={{ animationDelay: "180ms" }}
      />
      <rect
        x="9"
        y="9"
        width="6"
        height="6"
        rx="1.4"
        className="flashx-grid-cell"
        style={{ animationDelay: "360ms" }}
      />
      <rect
        x="1"
        y="9"
        width="6"
        height="6"
        rx="1.4"
        className="flashx-grid-cell"
        style={{ animationDelay: "540ms" }}
      />
    </svg>
  );
}

export default function DropZoneCard({
  isBuilding,
  isStaticBuild = false,
  isTempBuildRun = false,
  progress,
  progressStatus,
  activeProject,
  lanIp = null,
  lanIps = [],
  persistenceMode = "keep",
  isDeployingCF,
  onChangePersistenceMode,
  onOpenFrameworkMatrix,
  onSelectZip,
  onSelectFolder,
  onUpdateActiveProject,
  onNewWorkspace,
  onDropNewWorkspace,
  onOpenDeployModal,
  onCancelBuild,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUpdateDragOver, setIsUpdateDragOver] = useState(false);
  const [isNewWorkspaceDragOver, setIsNewWorkspaceDragOver] = useState(false);
  const [copiedLocal, setCopiedLocal] = useState(false);
  const [copiedLan, setCopiedLan] = useState(false);
  const [copiedCF, setCopiedCF] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [inlineQrUrl, setInlineQrUrl] = useState("");
  const [selectedLanIp, setSelectedLanIp] = useState("");
  const zipInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const updateInputRef = useRef(null);

  // Live reactive LAN adapter list — adapts automatically when switching Wi-Fi / Hotspot / Ethernet
  const availableLanIps =
    Array.isArray(lanIps) && lanIps.length > 0
      ? lanIps
      : lanIp || api.lanIp
      ? [lanIp || api.lanIp]
      : [];

  useEffect(() => {
    if (selectedLanIp && !availableLanIps.includes(selectedLanIp)) {
      setSelectedLanIp("");
    }
  }, [lanIp, lanIps, selectedLanIp]);

  const effectiveLanIp =
    selectedLanIp && availableLanIps.includes(selectedLanIp)
      ? selectedLanIp
      : lanIp || api.lanIp || availableLanIps[0] || "";

  // Dynamically compute active LAN URL reflecting any live Wi-Fi / IP changes automatically
  const currentLanUrl = activeProject
    ? effectiveLanIp && activeProject.id
      ? `http://${effectiveLanIp}:${api.portA || 4466}/preview/${activeProject.id}/`
      : activeProject.lan_url
    : "";

  // Auto-generate inline QR and keep open QR modal live whenever LAN IP changes
  useEffect(() => {
    const targetUrl = currentLanUrl || activeProject?.lan_url;
    if (targetUrl) {
      QRCode.toDataURL(targetUrl, {
        margin: 1,
        width: 140,
        color: {
          dark: "#09090b",
          light: "#ffffff",
        },
      })
        .then((url) => setInlineQrUrl(url))
        .catch(() => {});

      if (showQrModal) {
        QRCode.toDataURL(targetUrl, {
          margin: 2,
          width: 260,
          color: {
            dark: "#09090b",
            light: "#ffffff",
          },
        })
          .then((url) => setQrDataUrl(url))
          .catch(() => {});
      }
    } else {
      setInlineQrUrl("");
    }
  }, [activeProject, currentLanUrl, showQrModal]);

  const handleOpenQr = async () => {
    const targetUrl = currentLanUrl || activeProject?.lan_url;
    if (!targetUrl) return;
    try {
      const url = await QRCode.toDataURL(targetUrl, {
        margin: 1,
        width: 256,
        color: {
          dark: "#09090b",
          light: "#ffffff",
        },
      });
      setQrDataUrl(url);
      setShowQrModal(true);
    } catch (err) {
      console.error("QR Code generation error:", err);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const traverseDroppedEntry = async (entry, outFiles) => {
    if (outFiles.length >= 1500) return;
    if (entry.isFile && entry.file) {
      const file = await new Promise((resolve) => {
        entry.file(
          (f) => resolve(f),
          () => resolve(null)
        );
      });
      if (!file) return;
      const relPath = (entry.fullPath || file.name).replace(/^\//, "");
      if (relPath.includes("node_modules/") || relPath.includes(".git/")) return;
      // Preserve relative path on a shallow wrapper or property
      Object.defineProperty(file, "_flashxRelPath", { value: relPath, configurable: true });
      outFiles.push(file);
      return;
    }
    if (entry.isDirectory && entry.createReader) {
      if (entry.name === "node_modules" || entry.name === ".git") return;
      const reader = entry.createReader();
      const readBatch = () =>
        new Promise((resolve) => {
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([])
          );
        });
      let batch = await readBatch();
      while (batch.length > 0 && outFiles.length < 1500) {
        for (const child of batch) {
          await traverseDroppedEntry(child, outFiles);
        }
        batch = await readBatch();
      }
    }
  };

  const extractDroppedFiles = async (dataTransfer) => {
    const items = Array.from(dataTransfer.items || []);
    const entries = items
      .map((it) => (typeof it.webkitGetAsEntry === "function" ? it.webkitGetAsEntry() : null))
      .filter(Boolean);

    if (entries.length > 0) {
      // Single ZIP file dropped
      if (entries.length === 1 && entries[0].isFile && entries[0].name.toLowerCase().endsWith(".zip")) {
        const files = Array.from(dataTransfer.files || []);
        if (files[0]) return { kind: "zip", files };
      }
      const collected = [];
      for (const entry of entries) {
        await traverseDroppedEntry(entry, collected);
      }
      if (collected.length > 0) {
        return { kind: "folder_or_files", files: collected };
      }
    }

    const rawFiles = Array.from(dataTransfer.files || []);
    if (rawFiles.length === 1 && rawFiles[0].name.toLowerCase().endsWith(".zip")) {
      return { kind: "zip", files: rawFiles };
    }
    return { kind: "folder_or_files", files: rawFiles };
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const extracted = await extractDroppedFiles(e.dataTransfer);
    if (!extracted.files || extracted.files.length === 0) return;

    if (extracted.kind === "zip") {
      onSelectZip(extracted.files[0]);
    } else if (onSelectFolder) {
      onSelectFolder(extracted.files);
    }
  };

  const handleUpdateDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsUpdateDragOver(true);
  };

  const handleUpdateDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsUpdateDragOver(false);
  };

  const handleUpdateDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsUpdateDragOver(false);

    const extracted = await extractDroppedFiles(e.dataTransfer);
    if (!extracted.files || extracted.files.length === 0) return;
    if (onUpdateActiveProject) {
      onUpdateActiveProject(extracted.kind === "zip" ? extracted.files[0] : extracted.files);
    }
  };

  const handleNewWorkspaceDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsNewWorkspaceDragOver(true);
  };

  const handleNewWorkspaceDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsNewWorkspaceDragOver(false);
  };

  const handleNewWorkspaceDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsNewWorkspaceDragOver(false);

    const extracted = await extractDroppedFiles(e.dataTransfer);
    if (!extracted.files || extracted.files.length === 0) return;
    if (onDropNewWorkspace) {
      onDropNewWorkspace(extracted.kind === "zip" ? extracted.files[0] : extracted.files);
    } else if (extracted.kind === "zip") {
      onSelectZip(extracted.files[0]);
    } else {
      onSelectFolder(extracted.files);
    }
  };

  const copyToClipboard = (text, type) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (type === "local") {
      setCopiedLocal(true);
      setTimeout(() => setCopiedLocal(false), 2000);
    } else if (type === "lan") {
      setCopiedLan(true);
      setTimeout(() => setCopiedLan(false), 2000);
    } else if (type === "cf") {
      setCopiedCF(true);
      setTimeout(() => setCopiedCF(false), 2000);
    }
  };

  // Circular progress calculation
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const isTempActive = isBuilding
    ? isTempBuildRun || persistenceMode === "temp"
    : activeProject
    ? Boolean(activeProject.is_temp)
    : persistenceMode === "temp";

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col justify-between relative overflow-hidden transition-all duration-200 h-full min-h-0">
      {/* Top Options Bar */}
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div className="flex items-center space-x-2">
          {/* Kept original Layers icon as requested */}
          <Layers
            className={`w-4 h-4 shrink-0 transition-colors ${
              isTempActive ? "text-amber-500" : "text-blue-500"
            }`}
          />
          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Workspace Source
          </span>
        </div>

        {/* Persistence Mode Selector (Keep / Temp / Ask) & Framework Matrix Help */}
        <div className="flex items-center space-x-2">
          <div className="flex items-center p-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/70 select-none">
            {[
              { id: "keep", label: "Keep", title: "Always Keep: Save builds to Persistent Storage" },
              { id: "temp", label: "Temp", title: "Auto-Clean: Ephemeral Temp Build purged on restart" },
              { id: "ask", label: "Ask", title: "Ask Each Time before building" },
            ].map((mode) => (
              <button
                key={mode.id}
                onClick={() => onChangePersistenceMode(mode.id)}
                disabled={isBuilding}
                title={mode.title}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 ${
                  persistenceMode === mode.id
                    ? mode.id === "temp"
                      ? "bg-amber-500 text-white shadow-xs"
                      : "bg-blue-600 text-white shadow-xs"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            onClick={onOpenFrameworkMatrix}
            title="Supported Framework Matrix"
            className={`p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 transition-colors cursor-pointer focus:outline-none ${
              isTempActive ? "hover:text-amber-500" : "hover:text-blue-500"
            }`}
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Interactive Stage (Scrollable on smaller screens) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col items-center justify-start py-1.5 px-1">
        {/* State 1: Active Building Spinner & Adaptive Stepper */}
        {isBuilding ? (
          <div className="flex flex-col items-center justify-center space-y-4 text-center animate-fade-in w-full my-auto py-1">
            <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 176 176" className="w-full h-full transform -rotate-90">
                <circle
                  cx="88"
                  cy="88"
                  r={radius}
                  className="text-zinc-200 dark:text-zinc-800"
                  strokeWidth="8"
                  stroke="currentColor"
                  fill="transparent"
                />
                <circle
                  cx="88"
                  cy="88"
                  r={radius}
                  className={`transition-all duration-300 ease-out ${
                    isTempActive ? "text-amber-500" : "text-blue-500"
                  }`}
                  strokeWidth="8"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="transparent"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl sm:text-3xl font-extrabold tracking-tight font-mono text-zinc-900 dark:text-zinc-100">
                  {Math.round(progress)}%
                </span>
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isStaticBuild ? "Hosting" : "Building"}
                </span>
              </div>
            </div>

            {/* Adaptive Stepper Checklist (4 steps for npm builds, 2 steps for Static sites) */}
            {(() => {
              const staticFlow =
                isStaticBuild ||
                (progressStatus || "").toLowerCase().includes("static");
              const steps = staticFlow ? STATIC_PIPELINE_STEPS : NPM_PIPELINE_STEPS;
              let activeIdx = 0;
              for (let i = 0; i < steps.length; i++) {
                if (progress >= steps[i].min) activeIdx = i;
              }
              return (
                <div className="w-full max-w-xs sm:max-w-sm rounded-2xl border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 shadow-sm dark:shadow-black/25 px-3.5 py-3 sm:px-4 sm:py-3.5 text-left space-y-2 sm:space-y-2.5">
                  {steps.map((st, idx) => {
                    const isDone = idx < activeIdx || progress >= 100;
                    const isActive = !isDone && idx === activeIdx;
                    return (
                      <div key={st.key} className="space-y-0.5">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-4 h-4 flex items-center justify-center shrink-0">
                            {isDone ? (
                              <CheckCircle2
                                className="w-4 h-4 text-zinc-500 dark:text-zinc-400"
                                strokeWidth={1.75}
                              />
                            ) : isActive ? (
                              <PulseGridIcon />
                            ) : (
                              <span className="w-3.5 h-3.5 rounded-full border-[1.5px] border-zinc-400/75 dark:border-zinc-500" />
                            )}
                          </div>
                          <span
                            className={`text-xs sm:text-[13px] leading-snug ${
                              isActive
                                ? "font-semibold silver-shine-text"
                                : isDone
                                ? "font-medium text-zinc-500 dark:text-zinc-400"
                                : "font-normal text-zinc-600 dark:text-zinc-400"
                            }`}
                          >
                            <span className="sm:hidden">{st.mobileLabel}</span>
                            <span className="hidden sm:inline">{st.label}</span>
                          </span>
                        </div>
                        {isActive && (
                          <p className="pl-6.5 text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug break-words">
                            {progressStatus || st.fallbackDetail}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <button
              onClick={onCancelBuild}
              className="px-5 py-1.5 text-xs font-medium rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-700/80 text-zinc-700 dark:text-zinc-200 border border-zinc-200/90 dark:border-zinc-700/80 shadow-xs transition-all cursor-pointer active:scale-95"
            >
              Cancel Build
            </button>
          </div>
        ) : activeProject ? (
          /* State 2: Active Build Result View with Direct QR Code */
          <div className="w-full max-w-md my-auto flex flex-col items-center space-y-3 animate-fade-in">
            {/* Direct Instant QR Code for LAN Preview */}
            <div className="flex flex-col items-center">
              <div
                onClick={handleOpenQr}
                title="Click to enlarge QR code"
                className="p-2 rounded-2xl bg-white border border-zinc-200 dark:border-zinc-800 shadow-xs cursor-pointer hover:scale-105 transition-transform"
              >
                {inlineQrUrl ? (
                  <img
                    src={inlineQrUrl}
                    alt="LAN Preview QR Code"
                    className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg"
                  />
                ) : (
                  <div className="w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center bg-zinc-50 dark:bg-zinc-800 rounded-lg">
                    <QrCode
                      className={`w-8 h-8 animate-pulse ${
                        isTempActive ? "text-amber-500" : "text-blue-500"
                      }`}
                    />
                  </div>
                )}
              </div>
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-1 font-medium">
                Scan with phone camera
              </span>
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-xs">
                {activeProject.name}
              </h3>
              <div className="flex items-center justify-center space-x-2">
                <span className="px-2.5 py-0.5 text-[11px] rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-semibold border border-blue-200 dark:border-blue-900/50">
                  {(() => {
                    const t = (activeProject.type || "").toLowerCase();
                    if (t.includes("vite") || t.includes("react")) return "React App";
                    if (t.includes("next")) return "Next.js";
                    if (t.includes("static") || t.includes("html")) return "Static Site";
                    return activeProject.type || "React App";
                  })()}
                </span>
                {activeProject.is_temp && (
                  <span className="px-2 py-0.5 text-[11px] rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 font-medium border border-amber-200 dark:border-amber-900/50">
                    Temp Build
                  </span>
                )}
                <span className="text-xs text-zinc-500 font-medium">Ready</span>
              </div>
            </div>

            {/* Links Area */}
            <div className="w-full space-y-2">
              {/* Localhost Preview Button */}
              <div className="flex items-center justify-between p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40">
                <div className="flex flex-col text-left min-w-0 mr-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Localhost Preview
                  </span>
                  <span className="text-[11px] text-zinc-500 font-mono truncate">
                    {activeProject.local_url}
                  </span>
                </div>
                <div className="flex items-center space-x-1.5 shrink-0">
                  <button
                    onClick={() =>
                      copyToClipboard(activeProject.local_url, "local")
                    }
                    title="Copy Localhost URL"
                    className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                  >
                    {copiedLocal ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={activeProject.local_url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in Browser"
                    className={`p-1.5 rounded-lg text-white transition-colors ${
                      isTempActive
                        ? "bg-amber-500 hover:bg-amber-600"
                        : "bg-blue-600 hover:bg-blue-700"
                    }`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* LAN Preview Button */}
              <div className="flex items-center justify-between p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40">
                <div className="flex flex-col text-left min-w-0 mr-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    LAN Preview (Network)
                  </span>
                  <span className="text-[11px] text-zinc-500 font-mono truncate">
                    {currentLanUrl || activeProject.lan_url}
                  </span>
                </div>
                <div className="flex items-center space-x-1.5 shrink-0">
                  <button
                    onClick={handleOpenQr}
                    title="Show Mobile QR Code"
                    className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-blue-600 dark:text-blue-400 transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => copyToClipboard(currentLanUrl || activeProject.lan_url, "lan")}
                    title="Copy LAN URL"
                    className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                  >
                    {copiedLan ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={currentLanUrl || activeProject.lan_url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in Browser"
                    className="p-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-zinc-100 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* 3rd Link: Cloudflare Pages Edge URL (Clean production URL without deployment ID) */}
              {activeProject.cf_url && (
                <div className="flex items-center justify-between p-2.5 rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30 animate-fade-in">
                  <div className="flex flex-col text-left min-w-0 mr-2">
                    <div className="flex items-center space-x-1.5">
                      <Cloud className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Cloudflare Pages URL
                      </span>
                    </div>
                    <span className="text-[11px] text-orange-600 dark:text-orange-400 font-mono truncate font-medium">
                      {activeProject.cf_url}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      onClick={() => copyToClipboard(activeProject.cf_url, "cf")}
                      title="Copy Cloudflare Pages URL"
                      className="p-1.5 rounded-lg hover:bg-orange-100 dark:hover:bg-orange-900/50 text-orange-600 dark:text-orange-300 transition-colors cursor-pointer"
                    >
                      {copiedCF ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <a
                      href={activeProject.cf_url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open Live Cloudflare Pages Site"
                      className="p-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* MINIMAL RECTANGULAR "Drag & Drop to Update!" TARGET */}
            <div
              onDragOver={handleUpdateDragOver}
              onDragLeave={handleUpdateDragLeave}
              onDrop={handleUpdateDrop}
              onClick={() => updateInputRef.current?.click()}
              className={`w-full py-3 px-4 rounded-xl border-2 border-dashed cursor-pointer transition-colors duration-200 flex items-center justify-center space-x-2.5 ${
                isUpdateDragOver
                  ? isTempActive
                    ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-500/20"
                    : "border-blue-500 bg-blue-50 dark:bg-blue-950/40 ring-2 ring-blue-500/20"
                  : isTempActive
                  ? "border-amber-300/80 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/10 hover:border-amber-400 hover:bg-amber-50/60 dark:hover:bg-amber-950/30"
                  : "border-blue-300/80 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/10 hover:border-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/30"
              }`}
            >
              <input
                ref={updateInputRef}
                type="file"
                accept=".zip"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0] && onUpdateActiveProject) {
                    onUpdateActiveProject(e.target.files[0]);
                  }
                  e.target.value = "";
                }}
              />
              <RefreshCw
                className={`w-4 h-4 shrink-0 animate-spin-hover ${
                  isTempActive ? "text-amber-500" : "text-blue-500"
                }`}
              />
              <div className="text-left">
                <span
                  className={`text-xs font-bold block ${
                    isTempActive
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-blue-600 dark:text-blue-400"
                  }`}
                >
                  Drag &amp; Drop to Update!
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">
                  Drop new ZIP or folder to overwrite &amp; rebuild this project
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center space-x-2.5 w-full pt-1">
              <button
                onClick={onOpenDeployModal}
                disabled={isDeployingCF}
                className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-75 disabled:cursor-not-allowed text-white font-medium text-xs shadow-sm transition-all cursor-pointer"
              >
                {isDeployingCF ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Deploying...</span>
                  </>
                ) : (
                  <>
                    <Cloud className="w-4 h-4" />
                    <span>Deploy to CF</span>
                  </>
                )}
              </button>
              <button
                onClick={onNewWorkspace}
                onDragOver={handleNewWorkspaceDragOver}
                onDragLeave={handleNewWorkspaceDragLeave}
                onDrop={handleNewWorkspaceDrop}
                title="Click to clear workspace or drag & drop a ZIP/folder here to start a new workspace"
                className={`flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl border text-zinc-800 dark:text-zinc-200 font-medium text-xs transition-all cursor-pointer ${
                  isNewWorkspaceDragOver
                    ? isTempActive
                      ? "border-2 border-dashed border-amber-500 ring-2 ring-amber-500/35 bg-amber-50/30 dark:bg-amber-950/20"
                      : "border-2 border-dashed border-blue-500 ring-2 ring-blue-500/35 bg-blue-50/30 dark:bg-blue-950/20"
                    : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>New Workspace</span>
              </button>
            </div>
          </div>
        ) : (
          /* State 3: Ready to Drop Project (Compact & responsive dashed box) */
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`w-full grow shrink-0 py-5 sm:py-6 px-4 sm:px-6 rounded-3xl flex flex-col items-center justify-center text-center transition-colors duration-200 border-2 border-dashed ${
              isDragOver
                ? isTempActive
                  ? "border-amber-500 bg-amber-50/60 dark:bg-amber-950/20 ring-2 ring-amber-500/20"
                  : "border-blue-500 bg-blue-50/60 dark:bg-blue-950/25 ring-2 ring-blue-500/20"
                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700"
            }`}
          >
            {/* Compact Circular Highlight */}
            <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border border-zinc-200/80 dark:border-zinc-800/80 flex flex-col items-center justify-center p-3.5 bg-white/80 dark:bg-zinc-800/50 shadow-inner">
              <div
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border flex items-center justify-center mb-2 shrink-0 shadow-xs transition-colors ${
                  isTempActive
                    ? "bg-amber-50 dark:bg-amber-950/60 border-amber-200/60 dark:border-amber-900/60 text-amber-600 dark:text-amber-400"
                    : "bg-blue-50 dark:bg-blue-950/60 border-blue-200/60 dark:border-blue-900/60 text-blue-600 dark:text-blue-400"
                }`}
              >
                <FileArchive className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Drop ZIP or folder
              </h4>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-[160px] leading-snug">
                Supports ZIPs, folders, or loose project files
              </p>
            </div>

            {/* Secondary Buttons */}
            <div className="mt-4 sm:mt-5 flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-sm">
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    onSelectZip(e.target.files[0]);
                  }
                  e.target.value = "";
                }}
              />
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory=""
                directory=""
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onSelectFolder(e.target.files);
                  }
                  e.target.value = "";
                }}
              />

              <button
                onClick={() => zipInputRef.current?.click()}
                className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-medium text-xs transition-colors cursor-pointer"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>Choose ZIP</span>
              </button>
              <button
                onClick={() => folderInputRef.current?.click()}
                className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-medium text-xs transition-colors cursor-pointer"
              >
                <FolderUp className="w-3.5 h-3.5" />
                <span>Choose Folder</span>
              </button>
            </div>

            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-2.5">
              Ensure root directory contains a valid package.json
            </span>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="text-center pt-3 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
          {persistenceMode === "temp"
            ? "⚠️ Auto-Clean mode: auto-overwrites & purges on PC restart"
            : persistenceMode === "ask"
            ? "💬 Ask Each Time: chooses Keep or Temp per project"
            : "Always Keep: Output saved to AppData/Local/FlashNodeWeb/Builds"}
        </span>
      </div>

      {/* LAN Preview QR Code Modal */}
      {showQrModal && (
        <div
          onClick={() => setShowQrModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 flex flex-col items-center text-center space-y-4"
          >
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center space-x-2">
                <QrCode className="w-5 h-5 text-blue-500" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  LAN Preview QR Code
                </h3>
              </div>
              <button
                onClick={() => setShowQrModal(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-white rounded-xl border border-zinc-200 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="LAN Preview QR Code"
                  className="w-56 h-56 rounded-lg"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
                </div>
              )}
            </div>

            <div className="space-y-2 w-full">
              <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 font-semibold block truncate px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/60 select-all">
                {currentLanUrl || activeProject?.lan_url}
              </span>

              {availableLanIps.length > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  {availableLanIps.map((ip) => (
                    <button
                      key={ip}
                      type="button"
                      onClick={() => setSelectedLanIp(ip)}
                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] border transition-colors cursor-pointer ${
                        ip === effectiveLanIp
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-blue-400"
                      }`}
                    >
                      {ip}
                    </button>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Updates automatically when your Wi-Fi or network changes.
              </p>

              <div className="text-left p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[10.5px] text-zinc-600 dark:text-zinc-300 space-y-1 leading-snug">
                <p className="font-semibold text-amber-600 dark:text-amber-400">
                  Mobile Hotspot Note
                </p>
                <p>
                  • Turn off VPN if a tunnel IP (e.g. <code>10.x</code>) overrides your Wi-Fi IP, or pick your <code>192.168.x</code> adapter above.
                </p>
                <p>
                  • If the <b>same phone hosting the hotspot</b> cannot open the QR link, your phone OS isolates hotspot client traffic from itself — open it from another device on the hotspot, or use a shared Wi-Fi router / Cloudflare URL.
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowQrModal(false)}
              className="w-full py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
