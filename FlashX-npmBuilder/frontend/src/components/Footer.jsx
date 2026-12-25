import React from "react";
import { Info } from "lucide-react";

export default function Footer({
  isOnline,
  isExternal = false,
  onOpenSettings,
  onShowAbout,
}) {
  return (
    <footer className="h-9 px-3 sm:px-5 border-t flex items-center justify-between text-[11px] select-none bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 transition-colors shrink-0">
      {/* Left: Service Status */}
      <div className="flex items-center space-x-2 min-w-0">
        <span
          className={`w-2 h-2 shrink-0 rounded-full ${
            isOnline ? "bg-emerald-500 shadow-xs shadow-emerald-500/50" : "bg-rose-500"
          }`}
        />
        <span
          className={`truncate ${
            isOnline
              ? isExternal
                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                : "font-medium text-zinc-700 dark:text-zinc-300"
              : "font-medium text-rose-500 dark:text-rose-400"
          }`}
        >
          {isOnline
            ? isExternal
              ? "Service: External"
              : "Service Online"
            : "Service Offline"}
        </span>
      </div>

      {/* Right: Quick Links */}
      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        <button
          onClick={onOpenSettings}
          className="hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
        >
          Settings
        </button>
        <button
          onClick={onShowAbout}
          className="hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors flex items-center space-x-1 cursor-pointer"
        >
          <Info className="w-3 h-3 shrink-0" />
          <span>About</span>
        </button>
      </div>
    </footer>
  );
}
