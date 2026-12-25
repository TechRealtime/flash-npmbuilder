import React, { useState, useEffect } from "react";
import { X, Layers, ShieldCheck, Terminal, Cpu, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

const FRAMEWORK_MATRIX = [
  {
    name: "Vite / React",
    detect: "vite, react",
    output: "dist/",
    status: "full",
    notes: "Full SPA routing, auto-removes conflicting esbuild pins."
  },
  {
    name: "Next.js",
    detect: "next",
    output: "out/ or .next/",
    status: "partial",
    notes: "Static export & _next/static auto-normalized. SSR-only API routes & DBs require a Node server."
  },
  {
    name: "Create React App",
    detect: "react-scripts",
    output: "build/",
    status: "full",
    notes: "Standard CRA production bundle with SPA fallback."
  },
  {
    name: "Astro / Vue / Svelte",
    detect: "astro, vue, svelte",
    output: "dist/",
    status: "full",
    notes: "Static production builds with multi-page & SPA routing."
  },
  {
    name: "Static HTML / CSS / JS",
    detect: "index.html (no package.json)",
    output: "Direct copy",
    status: "full",
    notes: "Zero-npm instant hosting with CORS-free local & LAN preview."
  },
  {
    name: "Backend Node / Python APIs",
    detect: "Express, FastAPI, DB servers",
    output: "N/A",
    status: "unsupported",
    notes: "Frontend bundler only — persistent backend servers & live DBs are not hosted."
  }
];

export default function AboutModal({ isOpen, onClose, initialTab = "about" }) {
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab || "about");
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in select-none">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 z-10 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-3">
            <svg
              className="w-7 h-7 text-zinc-800 dark:text-white shrink-0"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  FlashX npmBuilder
                </h3>
                <span className="px-1.5 py-0.2 text-[10px] font-semibold rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  v1.6
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                High-Performance Bundler &amp; Multi-App Reverse Proxy
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center space-x-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-800">
          <button
            onClick={() => setTab("about")}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              tab === "about"
                ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-700 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent"
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setTab("matrix")}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              tab === "matrix"
                ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-700 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent"
            }`}
          >
            Supported Framework Matrix
          </button>
        </div>

        {tab === "about" ? (
          <div className="space-y-2.5 pt-1 text-xs text-zinc-600 dark:text-zinc-300">
            <div className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <Cpu className="w-4 h-4 text-indigo-500 shrink-0" />
              <span>Parallel Multi-Service Architecture &amp; Subpath Proxy</span>
            </div>

            <div className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Windows Job Objects (Clean sub-process kill &amp; zero orphans)</span>
            </div>

            <div className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <Layers className="w-4 h-4 text-blue-500 shrink-0" />
              <span>Multi-App Dynamic Reverse Proxy with dynamic base href</span>
            </div>

            <div className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <Terminal className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Global CLI (`flashx` / `skynode`) &amp; Claude Desktop MCP</span>
            </div>
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
            {FRAMEWORK_MATRIX.map((fw) => (
              <div
                key={fw.name}
                className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                    {fw.status === "full" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                    {fw.status === "partial" && <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    {fw.status === "unsupported" && <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                    <span>{fw.name}</span>
                  </div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-700/60 text-zinc-600 dark:text-zinc-300">
                    {fw.output}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono text-zinc-600 dark:text-zinc-300">{fw.detect}</span> — {fw.notes}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Close Button */}
        <div className="pt-2">
          <button
            onClick={onClose}
            className="w-full py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
