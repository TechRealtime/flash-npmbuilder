import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Sliders,
  HardDrive,
  AlertOctagon,
  Check,
  Globe,
  SlidersHorizontal,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Zap,
  Trash2,
  Smartphone,
  Battery,
  Flame,
  Cpu,
  Download,
} from "lucide-react";
import { api } from "../services/api";

export default function SettingsDrawer({
  isOpen,
  onClose,
  settings = {},
  onSaveSettings,
  onEmergencyKill,
  enableAnimations = true,
  onToggleAnimations,
  onExternalIpChange,
}) {
  const [useExternalIp, setUseExternalIp] = useState(false);
  const [externalIp, setExternalIp] = useState("");
  const [animationsActive, setAnimationsActive] = useState(true);
  const [smartCaching, setSmartCaching] = useState(false);
  const [cacheStats, setCacheStats] = useState(null);
  const [mobileTelemetry, setMobileTelemetry] = useState(null);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [killStatus, setKillStatus] = useState("idle"); // 'idle' | 'killing' | 'killed'
  const [killedCount, setKilledCount] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState("");

  // Node.js Version & Updates State
  const [nodeInfo, setNodeInfo] = useState(null);
  const [isCheckingNode, setIsCheckingNode] = useState(false);
  const [isInstallingNode, setIsInstallingNode] = useState(false);
  const [nodeInstallMessage, setNodeInstallMessage] = useState("");
  const nodePollRef = useRef(null);

  const fetchMobileTelemetry = async () => {
    try {
      const data = await api.getMobileTelemetry();
      if (data) {
        setMobileTelemetry(data);
      }
    } catch {
      setMobileTelemetry(null);
    }
  };

  const fetchNodeStatus = async () => {
    setIsCheckingNode(true);
    try {
      const info = await api.getNodejsStatus();
      setNodeInfo(info);
    } catch {
      // Fallback
    } finally {
      setIsCheckingNode(false);
    }
  };

  const fetchCacheStats = async () => {
    try {
      const stats = await api.getCacheStats();
      setCacheStats(stats);
      if (stats && typeof stats.smart_caching === "boolean") {
        setSmartCaching(stats.smart_caching);
        localStorage.setItem("flashx_smart_caching", stats.smart_caching ? "true" : "false");
      }
    } catch {
      // Fallback
    }
  };

  const handleClearCache = async () => {
    setIsClearingCache(true);
    try {
      await api.clearCache();
      await fetchCacheStats();
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleCheckNodeUpdates = async () => {
    setIsCheckingNode(true);
    setNodeInstallMessage("");
    try {
      const info = await api.checkNodejsUpdate();
      setNodeInfo(info);
    } catch {
      // Fallback
    } finally {
      setIsCheckingNode(false);
    }
  };

  const handleInstallNodeUpdate = async () => {
    setIsInstallingNode(true);
    setNodeInstallMessage("");
    try {
      const res = await api.installNodejsUpdate();
      setNodeInfo((prev) => ({
        ...(prev || {}),
        is_downloading: true,
        download_progress: res?.download_progress || 0,
        download_error: res?.download_error || null,
      }));
      if (nodePollRef.current) clearInterval(nodePollRef.current);
      nodePollRef.current = setInterval(async () => {
        try {
          const status = await api.getNodejsStatus();
          setNodeInfo(status);
          if (!status.is_downloading) {
            clearInterval(nodePollRef.current);
            nodePollRef.current = null;
            setIsInstallingNode(false);
            if (status.download_error) {
              setNodeInstallMessage(`Download failed: ${status.download_error}`);
            } else {
              setNodeInstallMessage(
                "Installer launched! Complete setup, then click Check Updates."
              );
            }
          }
        } catch {
          clearInterval(nodePollRef.current);
          nodePollRef.current = null;
          setIsInstallingNode(false);
        }
      }, 900);
    } catch (err) {
      setIsInstallingNode(false);
      setNodeInstallMessage(err?.message || "Failed to start Node.js installer.");
    }
  };

  useEffect(() => {
    const storedExt = (localStorage.getItem("flashx_use_external_ip") || localStorage.getItem("skynode_use_external_ip")) === "true";
    const storedIp = localStorage.getItem("flashx_external_ip") || localStorage.getItem("skynode_external_ip") || "";
    const storedAnim = (localStorage.getItem("flashx_enable_animations") || localStorage.getItem("skynode_enable_animations")) !== "false";
    const storedCaching = localStorage.getItem("flashx_smart_caching");

    setUseExternalIp(storedExt);
    setExternalIp(storedIp);
    setAnimationsActive(storedAnim);
    if (storedCaching !== null) {
      setSmartCaching(storedCaching === "true");
    } else if (typeof settings.smart_caching === "boolean") {
      setSmartCaching(settings.smart_caching);
    }

    if (isOpen) {
      // Proactively fetch fresh settings & cache stats from backend
      api.getSettings().then((s) => {
        if (s && typeof s.smart_caching === "boolean") {
          setSmartCaching(s.smart_caching);
          localStorage.setItem("flashx_smart_caching", s.smart_caching ? "true" : "false");
        }
      }).catch(() => {});
      fetchNodeStatus();
      fetchCacheStats();
      if (storedExt) {
        fetchMobileTelemetry();
      }
    }
    return () => {
      if (nodePollRef.current) {
        clearInterval(nodePollRef.current);
        nodePollRef.current = null;
      }
    };
  }, [isOpen, settings]);

  const handleSave = async () => {
    setIsSaving(true);
    setConnectionMessage("");
    try {
      // Save local preferences
      localStorage.setItem("flashx_use_external_ip", useExternalIp ? "true" : "false");
      localStorage.setItem("flashx_external_ip", externalIp.trim());
      localStorage.setItem("flashx_enable_animations", animationsActive ? "true" : "false");
      localStorage.setItem("flashx_smart_caching", smartCaching ? "true" : "false");
      localStorage.setItem("skynode_use_external_ip", useExternalIp ? "true" : "false");
      localStorage.setItem("skynode_external_ip", externalIp.trim());
      localStorage.setItem("skynode_enable_animations", animationsActive ? "true" : "false");

      if (onToggleAnimations) {
        onToggleAnimations(animationsActive);
      }

      // Save backend preferences
      await onSaveSettings({
        ...settings,
        smart_caching: smartCaching,
      });

      // Update API target host
      api.setTargetHost(useExternalIp, externalIp.trim());

      // Probe target
      const discovered = await api.autoDiscover();
      if (discovered) {
        setConnectionMessage(useExternalIp ? `Connected to ${externalIp.trim()}!` : "Connected to Localhost!");
        if (useExternalIp) {
          await fetchMobileTelemetry();
        }
      } else {
        setConnectionMessage(useExternalIp ? `No service found on ${externalIp.trim()}. Verify IP & ports.` : "Service offline on localhost.");
        setMobileTelemetry(null);
      }

      if (onExternalIpChange) {
        onExternalIpChange();
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleKill = async () => {
    if (killStatus === "killing") return;
    setKillStatus("killing");
    try {
      const res = await onEmergencyKill();
      const count = res?.killed_processes || 0;
      setKilledCount(count);
      setKillStatus("killed");
      setTimeout(() => {
        setKillStatus("idle");
        setKilledCount(null);
      }, 3000);
    } catch {
      setKillStatus("idle");
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end select-none pointer-events-none ${
        isOpen ? "pointer-events-auto" : ""
      }`}
    >
      {/* Smooth Backdrop */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity z-10 ${
          animationsActive ? "duration-300 ease-in-out" : "duration-0"
        } ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Drawer Panel with smooth slide */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 pointer-events-auto w-full max-w-md bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col h-full max-h-screen min-h-0 overflow-hidden transform transition-transform ${
          animationsActive ? "duration-300 ease-out" : "duration-0"
        } ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Sliders className="w-5 h-5 text-blue-500 shrink-0" />
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              FlashX Preferences
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body (min-h-0 enables smooth scrolling) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 select-text">
          {/* Network & Backend Server Location */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center space-x-1.5">
              <Globe className="w-3.5 h-3.5 text-blue-500" />
              <span>Backend Service Connection</span>
            </h4>

            {/* External IP Switch */}
            <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Use Service From External IP
                  </span>
                  <p className="text-[11px] text-zinc-500">
                    Connect this dashboard to a FlashX engine on another device or PC.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={useExternalIp}
                  onChange={(e) => setUseExternalIp(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer"
                />
              </label>

              {useExternalIp && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                  <label className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                    External Device IP or Hostname:
                  </label>
                  <input
                    type="text"
                    value={externalIp}
                    onChange={(e) => setExternalIp(e.target.value)}
                    placeholder="e.g. 192.168.100.160 or 10.0.0.5"
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                  />
                  <p className="text-[10px] text-zinc-500">
                    When saved, FlashX will probe ports on this address to establish connection.
                  </p>

                  {/* Connected Device Telemetry (Visible only when connected) */}
                  {mobileTelemetry && (
                    <div className="mt-2.5 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                            {mobileTelemetry.device_model || "Remote Android Node"}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                          Connected
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                        {/* Battery */}
                        <div className="flex items-center space-x-1 text-zinc-600 dark:text-zinc-400">
                          <Battery className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Battery: <b className="text-zinc-900 dark:text-zinc-100">{mobileTelemetry.battery_pct}%</b> {mobileTelemetry.is_charging ? "(Charging)" : ""}</span>
                        </div>

                        {/* Temp */}
                        <div className="flex items-center space-x-1 text-zinc-600 dark:text-zinc-400">
                          <Flame className={`w-3.5 h-3.5 shrink-0 ${mobileTelemetry.battery_temp_c > 40 ? "text-amber-500" : "text-emerald-500"}`} />
                          <span>Temp: <b className="text-zinc-900 dark:text-zinc-100">{mobileTelemetry.battery_temp_c}°C</b></span>
                        </div>

                        {/* RAM */}
                        <div className="flex items-center space-x-1 text-zinc-600 dark:text-zinc-400">
                          <Cpu className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          <span>RAM: <b className="text-zinc-900 dark:text-zinc-100">{(mobileTelemetry.used_ram_mb / 1024).toFixed(1)} / {(mobileTelemetry.total_ram_mb / 1024).toFixed(1)} GB</b></span>
                        </div>

                        {/* Node Heap */}
                        <div className="flex items-center space-x-1 text-zinc-600 dark:text-zinc-400">
                          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Heap Cap: <b className="text-zinc-900 dark:text-zinc-100">{mobileTelemetry.node_max_heap_mb} MB</b></span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* User Interface & Animations */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center space-x-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
              <span>Interface &amp; Animations</span>
            </h4>

            {/* Enable UI Animations */}
            <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 cursor-pointer">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Enable UI Animations
                </span>
                <p className="text-[11px] text-zinc-500">
                  Smooth slide transitions for drawers and panels. Disable for instant opening.
                </p>
              </div>
              <input
                type="checkbox"
                checked={animationsActive}
                onChange={(e) => setAnimationsActive(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer"
              />
            </label>
          </div>

          {/* Smart Project Caching (Turbo Build Speed) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center space-x-1.5">
                <Zap className="w-3.5 h-3.5 text-blue-500" />
                <span>Smart Project Caching</span>
              </h4>
              {cacheStats && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-300">
                  {cacheStats.cache_size_readable || "0 KB"}
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-3">
              <label className="flex items-start justify-between cursor-pointer space-x-3">
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Enable Smart Caching
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Stores and reuses project dependency trees across identical or similar projects, boosting build speed by up to 10x. Ideal for machines with abundant disk space.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={smartCaching}
                  onChange={(e) => setSmartCaching(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded text-blue-600 focus:ring-0 cursor-pointer shrink-0"
                />
              </label>

              {/* Cache Management Actions */}
              <div className="pt-2.5 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
                <span className="text-[10px] text-zinc-500">
                  {cacheStats?.cached_projects_count || 0} project cache footprint(s)
                </span>
                <button
                  type="button"
                  onClick={handleClearCache}
                  disabled={isClearingCache || !cacheStats?.cache_size_bytes}
                  className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 flex items-center space-x-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isClearingCache ? "Clearing..." : "Clear Cache"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Node.js Runtime & Updates Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center space-x-1.5">
                <HardDrive className="w-3.5 h-3.5 text-blue-500" />
                <span>Node.js Runtime &amp; Updates</span>
              </h4>
              <button
                onClick={handleCheckNodeUpdates}
                disabled={isCheckingNode}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 flex items-center space-x-1 cursor-pointer disabled:opacity-60"
              >
                <RotateCw className={`w-3 h-3 ${isCheckingNode ? "animate-spin" : ""}`} />
                <span>{isCheckingNode ? "Checking..." : "Check Updates"}</span>
              </button>
            </div>

            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-2.5">
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Installed Engine:
                    </span>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-700/60 text-zinc-800 dark:text-zinc-200">
                      {nodeInfo?.local_version || "Checking..."}
                    </span>
                  </div>

                  {/* Status Indicator */}
                  {nodeInfo && (
                    <div className="pt-1 space-y-2.5">
                      {!nodeInfo.installed ? (
                        <p className="text-xs font-semibold text-rose-500 flex items-center space-x-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Node.js is not installed on this system</span>
                        </p>
                      ) : nodeInfo.update_available ? (
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-amber-500 dark:text-amber-400 flex items-center space-x-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Update available: {nodeInfo.local_version} → {nodeInfo.latest_version}
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Download and launch the official {nodeInfo.latest_version} Windows installer directly below.
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center space-x-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Node.js is up to date ({nodeInfo.local_version})</span>
                        </p>
                      )}

                      {(!nodeInfo.installed || nodeInfo.update_available) && (
                        <div className="space-y-2 pt-0.5">
                          <button
                            type="button"
                            onClick={handleInstallNodeUpdate}
                            disabled={isInstallingNode || nodeInfo.is_downloading}
                            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-75 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            {isInstallingNode || nodeInfo.is_downloading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>
                                  Downloading {nodeInfo.latest_version || ""} ({nodeInfo.download_progress || 0}%)...
                                </span>
                              </>
                            ) : (
                              <>
                                <Download className="w-3.5 h-3.5" />
                                <span>
                                  {nodeInfo.installed
                                    ? `Update & Install (${nodeInfo.latest_version})`
                                    : `Download & Install (${nodeInfo.latest_version || "LTS"})`}
                                </span>
                              </>
                            )}
                          </button>

                          {(isInstallingNode || nodeInfo.is_downloading) && (
                            <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 transition-all duration-300"
                                style={{ width: `${nodeInfo.download_progress || 0}%` }}
                              />
                            </div>
                          )}

                          {nodeInstallMessage && (
                            <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                              {nodeInstallMessage}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* AppData Roadmap */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center space-x-1">
              <HardDrive className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>Storage Roadmap (%LOCALAPPDATA%\FlashNodeWeb\)</span>
            </h4>
            <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 font-mono text-[11px] space-y-1.5 text-zinc-600 dark:text-zinc-400">
              {[
                { name: "Builds/", desc: "Persistent production builds" },
                { name: "Temp/", desc: "Session workspaces (Auto-cleared on restart)" },
                { name: "Caches/", desc: "Global npm cache storage" },
                { name: "Configurations/", desc: "DPAPI encrypted credentials" },
                { name: "Logs/", desc: "Realtime daemon logs" },
              ].map((dir) => (
                <div key={dir.name} className="flex items-center space-x-2">
                  {/* Windows 11 Style Layered Folder SVG */}
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M2 6C2 4.89543 2.89543 4 4 4H9.17157C9.70201 4 10.2107 4.21071 10.5858 4.58579L12 6H20C21.1046 6 22 6.89543 22 8V10H2V6Z" fill="#D99B26" />
                    <rect x="2" y="8" width="20" height="12" rx="2" fill="#F6C344" />
                    <path d="M2 10H22V18C22 19.1046 21.1046 20 20 20H4C2.89543 20 2 19.1046 2 18V10Z" fill="#FAD46B" />
                  </svg>
                  <span className="truncate">
                    <b className="text-zinc-800 dark:text-zinc-200">{dir.name}</b> - {dir.desc}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* End All Tasks Switch */}
          <div className="p-3.5 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15 flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center space-x-1.5">
                <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                <span>Process Control</span>
              </span>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug">
                Terminate active Node.js &amp; background build jobs.
              </p>
            </div>
            <button
              onClick={handleKill}
              disabled={killStatus === "killing"}
              className={`px-3 py-1.5 rounded-lg text-white text-xs font-bold transition-all whitespace-nowrap ml-2 cursor-pointer flex items-center space-x-1.5 ${
                killStatus === "killing"
                  ? "bg-rose-500/80 cursor-not-allowed opacity-80"
                  : killStatus === "killed"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {killStatus === "killing" ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Ending Tasks...</span>
                </>
              ) : killStatus === "killed" ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Tasks Ended ({killedCount || 0})</span>
                </>
              ) : (
                <span>End All Tasks</span>
              )}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
          <div className="space-y-0.5">
            {savedSuccess && (
              <span className="text-xs text-emerald-500 flex items-center space-x-1">
                <Check className="w-3.5 h-3.5" />
                <span>Preferences Saved</span>
              </span>
            )}
            {connectionMessage && (
              <p className="text-[11px] text-blue-500 font-medium">
                {connectionMessage}
              </p>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="py-1.5 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="py-1.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              {isSaving ? "Saving..." : "Save Preferences"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
