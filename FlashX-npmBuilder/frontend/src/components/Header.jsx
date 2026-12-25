import React from "react";
import {
  Sun,
  Moon,
  Cloud,
  Sliders,
  FolderGit2,
  Maximize2,
  Minimize2,
  Contrast,
} from "lucide-react";

export default function Header({
  theme,
  onToggleTheme,
  marginMode = "mini",
  onCycleMarginMode,
  onOpenProjects,
  onOpenCloudflare,
  onOpenSettings,
  projectsCount = 0,
}) {
  return (
    <header className="h-12 sm:h-14 px-3 sm:px-5 border-b flex items-center justify-between transition-colors duration-200 select-none bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 sticky top-0 z-30 shrink-0">
      {/* Top Left: Builds Option | Bolt Icon | FlashX npmBuilder | v1.1 */}
      <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
        {/* Builds Button (Opened from Left, positioned on the Top Left as requested) */}
        <button
          onClick={onOpenProjects}
          title="Project Builds History (Ctrl+B)"
          className="relative px-2.5 sm:px-3 py-1.5 rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 transition-all flex items-center space-x-1.5 cursor-pointer shadow-xs active:scale-95"
        >
          <FolderGit2 className="w-4 h-4 text-blue-500 shrink-0" />
          <span className="text-xs font-semibold font-google-sans">
            Builds
          </span>
          {projectsCount > 0 && (
            <span className="ml-1 px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">
              {projectsCount}
            </span>
          )}
        </button>

        {/* Vertical Separator */}
        <div className="w-[1px] h-5 bg-zinc-200 dark:bg-zinc-800 shrink-0" />

        {/* Brand: Lightning Bolt Vector */}
        <svg
          className="w-5 h-5 sm:w-6 sm:h-6 text-zinc-800 dark:text-white shrink-0 transition-colors"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>

        {/* Brand Typography: Google Sans Medium Font (FlashX on mobile, FlashX npmBuilder on tablet/desktop) */}
        <div className="flex items-center space-x-2">
          <span className="font-google-sans font-medium text-base sm:text-lg tracking-tight select-none">
            <span className="text-black dark:text-white font-semibold">FlashX</span>
            <span className="hidden sm:inline text-zinc-600 dark:text-zinc-400"> npmBuilder</span>
          </span>
          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
            v1.6
          </span>
        </div>
      </div>

      {/* Top Right Actions */}
      <div className="flex items-center space-x-1 sm:space-x-2 shrink-0">
        {/* Cloudflare Drawer Toggle */}
        <button
          onClick={onOpenCloudflare}
          title="Cloudflare Pages (Ctrl+Shift+C)"
          className="p-2 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <Cloud className="w-4 h-4 shrink-0" />
        </button>

        {/* Settings Toggle */}
        <button
          onClick={onOpenSettings}
          title="FlashX Preferences (Ctrl+,)"
          className="p-2 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <Sliders className="w-4 h-4 shrink-0" />
        </button>

        {/* Desktop Margin Toggle (Mini default -> Max -> Wide) */}
        {onCycleMarginMode && (
          <button
            onClick={onCycleMarginMode}
            title={
              marginMode === "mini"
                ? "Margin: Mini (Click for Max Margin)"
                : marginMode === "max"
                ? "Margin: Max (Click for Wide View)"
                : "Margin: Wide (Click for Mini Margin)"
            }
            className="hidden lg:inline-flex p-2 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {marginMode === "max" ? (
              <Maximize2 className="w-4 h-4 shrink-0" />
            ) : (
              <Minimize2 className="w-4 h-4 shrink-0" />
            )}
          </button>
        )}

        <div className="w-[1px] h-4 bg-zinc-200 dark:bg-zinc-800 mx-0.5 sm:mx-1" />

        {/* Theme Toggle (Light -> Midnight Dark -> Graphite) */}
        <button
          onClick={onToggleTheme}
          title={
            theme === "light"
              ? "Theme: Light (Click for Midnight Dark)"
              : theme === "dark"
              ? "Theme: Midnight (Click for Graphite)"
              : "Theme: Graphite (Click for Light)"
          }
          className="p-2 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
        >
          {theme === "dark" ? (
            <Moon className="w-4 h-4 text-sky-400 shrink-0" />
          ) : theme === "graphite" ? (
            <Contrast className="w-4 h-4 text-zinc-200 shrink-0" />
          ) : (
            <Sun className="w-4 h-4 text-amber-500 shrink-0" />
          )}
        </button>
      </div>
    </header>
  );
}
