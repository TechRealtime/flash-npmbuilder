import React, { useState, useRef, useEffect } from "react";
import {
  Terminal,
  Search,
  Copy,
  Eraser,
  Check,
  CornerDownLeft,
  Wrench,
  FileText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export default function TerminalConsole({
  buildLogs = [],
  shellLogs = [],
  diagnostics = [],
  activeTab,
  isBuilding = false,
  isTempAccent = false,
  isDeployingCF = false,
  onTabChange,
  onSendShellCommand,
  onClearLogs,
}) {
  const [filterCategory, setFilterCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [detailedLog, setDetailedLog] = useState(false);
  const [showTroubleshoot, setShowTroubleshoot] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [commandInput, setCommandInput] = useState("");
  const [copied, setCopied] = useState(false);
  const terminalEndRef = useRef(null);

  useEffect(() => {
    if (diagnostics.length > 0) {
      setShowTroubleshoot(true);
    }
  }, [diagnostics]);

  // Auto-scroll logic
  useEffect(() => {
    if (autoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [buildLogs, shellLogs, activeTab, autoScroll]);

  const handleCommandSubmit = (e) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    onSendShellCommand(commandInput.trim());
    setCommandInput("");
  };

  const copyTerminalContent = () => {
    const logs = activeTab === "build" ? buildLogs : shellLogs;
    const text = logs.map((l) => l.message || l.text || "").join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Filter logs for Tab 1 (Build Logs)
  const filteredBuildLogs = buildLogs.filter((log) => {
    if (!detailedLog && log.detail === true) return false;
    const msg = (log.message || "").toLowerCase();
    const matchesSearch = !searchQuery || msg.includes(searchQuery.toLowerCase());
    const matchesCategory =
      filterCategory === "all" ||
      log.category?.toLowerCase() === filterCategory.toLowerCase();
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="bg-[#0b0c10] border border-zinc-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl h-full min-h-0 select-text">
      {/* Terminal Window Header & Tabs */}
      <div className="bg-[#121318] px-3 sm:px-4 py-2 border-b border-zinc-800 flex items-center justify-between select-none shrink-0 gap-2 overflow-x-auto">
        {/* Terminal Tabs */}
        <div className="flex items-center space-x-1 shrink-0 overflow-x-auto">
          <button
            onClick={() => onTabChange("build")}
            className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-mono font-medium whitespace-nowrap transition-all cursor-pointer ${
              activeTab === "build"
                ? "bg-zinc-800 text-zinc-100 shadow-sm"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <span className="sm:hidden">Build</span>
            <span className="hidden sm:inline">Build Logs</span>
          </button>
          <button
            onClick={() => onTabChange("shell")}
            className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-mono font-medium whitespace-nowrap transition-all cursor-pointer ${
              activeTab === "shell"
                ? "bg-zinc-800 text-zinc-100 shadow-sm"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <span>Terminal</span>
          </button>
        </div>

        {/* Quick Actions (Copy / Clear) */}
        <div className="flex items-center space-x-1 shrink-0 ml-auto">
          <button
            onClick={copyTerminalContent}
            title="Copy Logs"
            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            onClick={onClearLogs}
            title="Clear Logs"
            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Professional Smooth Animated Activity Bar when building or deploying */}
      {(isBuilding || isDeployingCF) && (
        <div className="h-[2px] w-full bg-zinc-800/90 overflow-hidden relative shrink-0">
          <div
            className={`absolute inset-y-0 w-1/3 bg-gradient-to-r animate-smooth-sweep rounded-full ${
              isTempAccent && !isDeployingCF
                ? "from-amber-600 via-yellow-400 to-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.55)]"
                : "from-blue-600 via-sky-400 to-blue-500 shadow-[0_0_8px_rgba(56,189,248,0.5)]"
            }`}
          ></div>
        </div>
      )}

      {/* Filter / Search Bar (Only shown on Build Logs tab) */}
      {activeTab === "build" && (
        <div className="bg-[#0f1015] px-3 sm:px-4 py-2 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 select-none shrink-0">
          {/* Category Filter Pills & Detailed Log Toggle */}
          <div className="flex items-center space-x-1 flex-wrap gap-y-1">
            {["all", "install", "build", "error"].map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono capitalize transition-colors cursor-pointer ${
                  filterCategory === cat
                    ? isTempAccent
                      ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 font-semibold"
                      : "bg-blue-600/20 text-blue-400 border border-blue-500/40 font-semibold"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {cat}
              </button>
            ))}

            <button
              onClick={() => setDetailedLog((prev) => !prev)}
              title="Toggle between concise stage summary and full raw npm/compiler logs"
              className={`ml-2 hidden sm:flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer border ${
                detailedLog
                  ? "bg-indigo-600/20 text-indigo-300 border-indigo-500/40 font-semibold"
                  : "bg-zinc-900 text-zinc-500 border-zinc-800 hover:text-zinc-300"
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>Detailed Log</span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter logs..."
              className="bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-3 py-1 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-zinc-700 w-36 sm:w-56 font-mono"
            />
          </div>
        </div>
      )}

      {/* Guided Troubleshooting Mode Panel (shown when AI code build errors are diagnosed) */}
      {activeTab === "build" && diagnostics && diagnostics.length > 0 && (
        <div className="bg-rose-950/30 border-b border-rose-500/30 px-4 py-2.5 shrink-0 select-text">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-rose-300 text-xs font-semibold">
              <Wrench className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>Troubleshooting Mode: {diagnostics.length} Issue{diagnostics.length > 1 ? "s" : ""} Detected</span>
            </div>
            <button
              onClick={() => setShowTroubleshoot((p) => !p)}
              className="text-[11px] text-rose-300/80 hover:text-rose-200 flex items-center space-x-1 cursor-pointer"
            >
              <span>{showTroubleshoot ? "Hide" : "Show Fixes"}</span>
              {showTroubleshoot ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
          {showTroubleshoot && (
            <div className="mt-2 space-y-2 max-h-36 overflow-y-auto pr-1">
              {diagnostics.map((d, i) => (
                <div key={i} className="p-2 rounded-lg bg-zinc-900/80 border border-rose-500/20 text-[11px] space-y-1">
                  <div className="font-semibold text-rose-300">{d.title}</div>
                  <div className="text-zinc-400"><span className="text-zinc-300 font-medium">Cause:</span> {d.cause}</div>
                  <div className="text-emerald-300/90"><span className="text-emerald-400 font-medium">Suggested Fix:</span> {d.fix}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Terminal Output Area (VS Code Styled, min-h-0 prevents card stretching!) */}
      <div className="flex-1 min-h-0 p-4 overflow-y-auto font-mono text-xs leading-relaxed space-y-1">
        {activeTab === "build" ? (
          filteredBuildLogs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-600 space-y-2 select-none py-12">
              <Terminal className="w-8 h-8 opacity-40 shrink-0" />
              <span className="text-center text-xs">
                Drop a project ZIP or folder to start building...
              </span>
              <span className="text-[10px] text-zinc-700">
                Windows Job Objects Ready
              </span>
            </div>
          ) : (
            filteredBuildLogs.map((log, idx) => {
              let colorClass = "text-zinc-300";
              if (log.category === "error") colorClass = "text-rose-400 font-semibold";
              else if (log.category === "success") colorClass = "text-emerald-400 font-semibold";
              else if (log.category === "install") colorClass = "text-cyan-400";
              else if (log.category === "build") colorClass = "text-indigo-400";

              return (
                <div key={idx} className="flex items-start space-x-2 animate-fade-in">
                  <span className="text-zinc-600 select-none">&gt;</span>
                  <span className={`break-all whitespace-pre-wrap ${colorClass}`}>
                    {log.message}
                  </span>
                </div>
              );
            })
          )
        ) : (
          /* Interactive Terminal Logs */
          shellLogs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-600 space-y-2 select-none py-12">
              <Terminal className="w-8 h-8 opacity-40 shrink-0" />
              <span className="text-center text-xs">
                Interactive Terminal Ready. Type commands below.
              </span>
            </div>
          ) : (
            shellLogs.map((item, idx) => {
              let color = "text-zinc-300";
              if (item.type === "stderr") color = "text-rose-400";
              if (item.type === "system") color = "text-emerald-400";
              if (item.type === "input_echo") color = "text-blue-400 font-bold";

              return (
                <div key={idx} className="break-all whitespace-pre-wrap font-mono">
                  <span className={color}>{item.text || item.message}</span>
                </div>
              );
            })
          )
        )}
        <div ref={terminalEndRef} />
      </div>

      {/* Interactive Command Prompt (Active in Tab 2) */}
      {activeTab === "shell" && (
        <form
          onSubmit={handleCommandSubmit}
          className="bg-[#121318] px-3 sm:px-4 py-2 border-t border-zinc-800 flex items-center space-x-2 shrink-0"
        >
          <span className="text-blue-400 font-mono text-xs select-none">&gt;_</span>
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="enter command (e.g. dir, node -v, git status)..."
            className="flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-600 font-mono focus:outline-none"
          />
          <button
            type="submit"
            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Terminal Status Footer */}
      <div className="bg-[#121318] px-3 sm:px-4 py-1.5 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono select-none shrink-0">
        <label className="flex items-center space-x-1.5 cursor-pointer hover:text-zinc-400">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
            className={`rounded border-zinc-700 bg-zinc-900 focus:ring-0 ${
              isTempAccent ? "accent-amber-500" : "accent-blue-600"
            }`}
          />
          <span>Lock Auto-scroll</span>
        </label>

        <span>
          Total Logs: {activeTab === "build" ? filteredBuildLogs.length : shellLogs.length}
        </span>
      </div>
    </div>
  );
}
