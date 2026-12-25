import React, { useState } from "react";
import {
  X,
  Sliders,
  Folder,
  Shield,
  Zap,
  Check,
  AlertOctagon,
  HardDrive,
  Cpu,
} from "lucide-react";

export default function SettingsModal({
  isOpen,
  onClose,
  settings = {},
  onSaveSettings,
  onEmergencyKill,
}) {
  const [hideToTray, setHideToTray] = useState(
    settings.hide_to_tray !== undefined ? settings.hide_to_tray : true
  );
  const [startWithWindows, setStartWithWindows] = useState(
    settings.start_with_windows || false
  );
  const [smartCaching, setSmartCaching] = useState(
    settings.smart_caching || false
  );
  const [killedCount, setKilledCount] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveSettings({
        ...settings,
        hide_to_tray: hideToTray,
        start_with_windows: startWithWindows,
        smart_caching: smartCaching,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleKill = async () => {
    const res = await onEmergencyKill();
    setKilledCount(res?.killed_processes || 0);
    setTimeout(() => setKilledCount(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in select-none">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
      />

      <div className="relative w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 z-10 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center space-x-2">
            <Sliders className="w-5 h-5 text-blue-500" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              FlashX npmBuilder Preferences
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-4">
          {/* Windows Persistence Options */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
              System Integration
            </h4>

            {/* Start With Windows */}
            <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 cursor-pointer">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Start with Windows
                </span>
                <p className="text-[11px] text-zinc-500">
                  Launches FlashX background daemon on system login (Registry HKCU).
                </p>
              </div>
              <input
                type="checkbox"
                checked={startWithWindows}
                onChange={(e) => setStartWithWindows(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer"
              />
            </label>

            {/* Hide to Tray */}
            <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 cursor-pointer">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Hide to System Tray on Close
                </span>
                <p className="text-[11px] text-zinc-500">
                  Keeps the preview server and interactive shell running in background.
                </p>
              </div>
              <input
                type="checkbox"
                checked={hideToTray}
                onChange={(e) => setHideToTray(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer"
              />
            </label>

            {/* Smart Caching */}
            <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 cursor-pointer">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Smart Project Caching (Turbo)
                </span>
                <p className="text-[11px] text-zinc-500">
                  Stores and reuses dependencies for similar projects to boost build speed.
                </p>
              </div>
              <input
                type="checkbox"
                checked={smartCaching}
                onChange={(e) => setSmartCaching(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 cursor-pointer"
              />
            </label>
          </div>

          {/* AppData Roadmap */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center space-x-1">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Storage Roadmap (%LOCALAPPDATA%\FlashNodeWeb\)</span>
            </h4>
            <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 font-mono text-[11px] space-y-1 text-zinc-600 dark:text-zinc-400">
              <div>📁 <b>Builds/</b> - Persistent production builds</div>
              <div>📁 <b>Temp/</b> - Session workspaces (Auto-cleared on restart)</div>
              <div>📁 <b>Caches/</b> - Global npm cache storage</div>
              <div>📁 <b>Configurations/</b> - DPAPI encrypted credentials</div>
              <div>📁 <b>Logs/</b> - Realtime daemon logs</div>
            </div>
          </div>

          {/* Emergency Kill Node Switch */}
          <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-950/60 bg-rose-50/50 dark:bg-rose-950/20 flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-400 flex items-center space-x-1">
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>Emergency Process Termination</span>
              </span>
              <p className="text-[11px] text-rose-600/80 dark:text-rose-400/70">
                Immediately terminates any running node.exe or orphan sub-processes.
              </p>
            </div>
            <button
              onClick={handleKill}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              Kill All Node
            </button>
          </div>
          {killedCount !== null && (
            <p className="text-xs text-emerald-500 font-semibold text-center">
              Processes cleaned up: {killedCount}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <button
            onClick={onClose}
            className="py-1.5 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="py-1.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            {isSaving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
