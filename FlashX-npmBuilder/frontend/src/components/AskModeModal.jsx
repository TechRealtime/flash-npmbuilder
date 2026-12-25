import React from "react";
import { Layers, FolderCheck, Clock, ArrowRight, X, Globe } from "lucide-react";

export default function AskModeModal({
  uploadData,
  onSelectKeep,
  onSelectTemp,
  onCancel,
}) {
  if (!uploadData) return null;

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs select-none animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-zinc-100 dark:border-zinc-800/80 flex items-start justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              {uploadData.isStatic ? (
                <Globe className="w-4 h-4" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
                Choose Workspace Storage
              </h3>
              <div className="flex items-center space-x-1.5 mt-1 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700/80 text-[11px] font-mono font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[230px]">
                  {uploadData.projectName || "Project"}
                </span>
                {uploadData.isStatic && (
                  <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-[10px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                    Static
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onCancel}
            aria-label="Close storage prompt"
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Options */}
        <div className="p-5 space-y-2.5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400 pb-0.5">
            Select how FlashX should keep this build after compilation:
          </p>

          {/* Option 1: Keep in Builds */}
          <button
            onClick={onSelectKeep}
            className="w-full group p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 hover:border-blue-500/70 dark:hover:border-blue-500/60 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-all text-left flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-start space-x-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                <FolderCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs sm:text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                    Save to Builds
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                    Persistent
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Keep permanently in Builds list for LAN preview &amp; Cloudflare deploy.
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          {/* Option 2: Run Temporary */}
          <button
            onClick={onSelectTemp}
            className="w-full group p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 hover:border-amber-500/70 dark:hover:border-amber-500/60 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 transition-all text-left flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-start space-x-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 dark:bg-amber-500/20 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs sm:text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                    Temporary Session
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    Auto-Clean
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Preview live now and automatically remove workspace on restart.
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-zinc-50/80 dark:bg-zinc-950/40 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
            Switch default anytime via Keep / Temp / Ask
          </span>
          <button
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
