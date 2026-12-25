import React from "react";
import { AlertCircle, RefreshCw, PlusCircle, X } from "lucide-react";

export default function DuplicateModal({
  isOpen,
  onClose,
  projectName,
  onConfirmOverwrite,
  onConfirmCreateNew,
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in select-none">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
      />

      <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 z-10 space-y-4">
        {/* Header */}
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-500 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Existing Project Detected
            </h3>
            <p className="text-xs text-zinc-500 truncate">
              "{projectName}" was previously built in FlashX npmBuilder.
            </p>
          </div>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Would you like to overwrite and update the existing build files, or deploy this upload as a new separate workspace?
        </p>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            onClick={onConfirmOverwrite}
            className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Overwrite / Update</span>
          </button>
          <button
            onClick={onConfirmCreateNew}
            className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold text-xs transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Create as New</span>
          </button>
        </div>

        <div className="text-center pt-1">
          <button
            onClick={onClose}
            className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
