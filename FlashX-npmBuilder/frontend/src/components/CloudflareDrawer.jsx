import React, { useState } from "react";
import {
  X,
  Cloud,
  ExternalLink,
  RefreshCw,
  CheckCircle,
  AlertTriangle,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  Eye,
  EyeOff,
  Key,
  ShieldCheck,
  Search,
  Copy,
  Check,
} from "lucide-react";
import api from "../services/api";

export default function CloudflareDrawer({
  isOpen,
  onClose,
  cfStatus,
  cfProjects = [],
  isLoggingIn,
  isLoggingOut = false,
  loginMode = "device",
  loginMessage,
  onRefreshStatus,
  onLogin,
  onCancelLogin,
  onLogout,
  enableAnimations = true,
}) {
  const isLoggedIn = Boolean(cfStatus?.logged_in);

  const [hideCredentials, setHideCredentials] = useState(() => {
    return (localStorage.getItem("flashx_cf_hide_creds") || localStorage.getItem("skynode_cf_hide_creds")) === "true";
  });

  // 3-Option Auth Mode Selector ("device" | "token" | "oauth_link")
  const [authOption, setAuthOption] = useState("device");
  const [copiedAuthField, setCopiedAuthField] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [accountIdInput, setAccountIdInput] = useState("");
  const [isSavingToken, setIsSavingToken] = useState(false);
  const [tokenMsg, setTokenMsg] = useState("");
  const [cfSearch, setCfSearch] = useState("");
  const [copiedProject, setCopiedProject] = useState(null);

  const handleCopyAuthField = (key, value) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedAuthField(key);
    setTimeout(() => setCopiedAuthField(""), 1800);
  };

  const filteredCfProjects = cfProjects.filter((p) => {
    const q = cfSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name || "").toLowerCase().includes(q) ||
      (p.domains || "").toLowerCase().includes(q)
    );
  });

  const handleCopyCfUrl = (name, domainStr) => {
    const rawUrl = domainStr
      ? `https://${domainStr.split(",")[0].trim()}`
      : `https://${name}.pages.dev`;
    navigator.clipboard.writeText(rawUrl);
    setCopiedProject(name);
    setTimeout(() => setCopiedProject(null), 1800);
  };

  const handleSaveToken = async (e) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setIsSavingToken(true);
    setTokenMsg("");
    try {
      const res = await api.setCFToken(tokenInput.trim(), accountIdInput.trim());
      if (res.logged_in) {
        setTokenMsg("Connected successfully!");
        setTokenInput("");
        setAccountIdInput("");
        if (onRefreshStatus) onRefreshStatus();
      } else {
        setTokenMsg("Failed to verify token. Please verify permissions.");
      }
    } catch (err) {
      setTokenMsg(err.message || "Failed to save API token.");
    } finally {
      setIsSavingToken(false);
    }
  };

  const toggleHideCredentials = () => {
    setHideCredentials((prev) => {
      const next = !prev;
      localStorage.setItem("flashx_cf_hide_creds", next ? "true" : "false");
      localStorage.setItem("skynode_cf_hide_creds", next ? "true" : "false");
      return next;
    });
  };

  const maskEmail = (email) => {
    if (!email) return "Cloudflare Developer";
    if (!hideCredentials) return email;
    const atIdx = email.indexOf("@");
    if (atIdx > 2) {
      return email.slice(0, 2) + "••••••@" + email.slice(atIdx + 1);
    }
    return "••••••••••••••";
  };

  const maskAccountId = (id) => {
    if (!id) return "";
    if (!hideCredentials) return id;
    if (id.length > 8) {
      return id.slice(0, 4) + "••••••••••••••••••••••••" + id.slice(-4);
    }
    return "••••••••••••••••";
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end select-none pointer-events-none ${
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

      {/* Drawer Panel with smooth slide-in */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 pointer-events-auto w-full max-w-md bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col h-full max-h-screen min-h-0 overflow-hidden transform transition-transform ${
          enableAnimations ? "duration-300 ease-out" : "duration-0"
        } ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Cloud className="w-5 h-5 text-orange-500 shrink-0" />
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Cloudflare Pages
            </h2>
          </div>
          <div className="flex items-center space-x-1">
            <button
              onClick={onRefreshStatus}
              title="Refresh CF Status"
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 select-text">
          {/* Status Card */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Connection Status
              </span>
              {isLoggedIn ? (
                <span className="flex items-center space-x-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Authenticated</span>
                </span>
              ) : (
                <span className="flex items-center space-x-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Not Logged In</span>
                </span>
              )}
            </div>

            {isLoggedIn ? (
              <div className="space-y-2">
                <div className="flex items-start justify-between">
                  <div className="space-y-0.5 flex-1 min-w-0 pr-2">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                      Account: <span className="font-mono">{maskEmail(cfStatus?.email)}</span>
                    </p>
                    {cfStatus?.account_id && (
                      <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                        Account ID: {maskAccountId(cfStatus.account_id)}
                      </p>
                    )}
                    {cfStatus?.permission_warning && (
                      <div className="mt-2 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                        {cfStatus.permission_warning}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={toggleHideCredentials}
                    title={hideCredentials ? "Reveal Email & Account ID" : "Hide Email & Account ID"}
                    className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 transition-colors cursor-pointer shrink-0"
                  >
                    {hideCredentials ? (
                      <EyeOff className="w-4 h-4 text-zinc-400" />
                    ) : (
                      <Eye className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                    )}
                  </button>
                </div>

                <div className="pt-2 flex items-center justify-between gap-2">
                  <a
                    href="https://dash.cloudflare.com/pages"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium transition-colors"
                  >
                    <span>Open Dashboard</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    onClick={onLogout}
                    disabled={isLoggingOut}
                    title="Logout from Cloudflare"
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isLoggingOut ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Logging out...</span>
                      </>
                    ) : (
                      <>
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Logout</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Choose any Cloudflare login method below. FlashX never forces an unexpected external window.
                </p>

                {/* 3-Option Mode Selector */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  {[
                    { id: "device", label: "Device Code" },
                    { id: "token", label: "API Token" },
                    { id: "oauth_link", label: "OAuth Link" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAuthOption(opt.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        authOption === opt.id
                          ? "bg-orange-600 text-white shadow-xs"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Option 1: Device Code + Link in New Tab */}
                {authOption === "device" && (
                  <div className="space-y-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Generates a verification link and 8-character code. Open the link in a new tab and paste the code there.
                    </p>

                    <button
                      type="button"
                      onClick={() => onLogin("device")}
                      disabled={isLoggingIn && loginMode === "device" && Boolean(cfStatus?.login_url)}
                      className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {isLoggingIn && loginMode === "device" ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {cfStatus?.device_code ? "Waiting for verification..." : "Generating code & link..."}
                          </span>
                        </>
                      ) : (
                        <>
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Generate Device Code & Link</span>
                        </>
                      )}
                    </button>

                    {(isLoggingIn || cfStatus?.device_code || cfStatus?.login_url) && loginMode === "device" && (
                      <div className="space-y-2 pt-1">
                        {cfStatus?.device_code && (
                          <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-orange-500/40 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-wider text-zinc-400 block">
                                Verification Code
                              </span>
                              <span className="font-mono text-base font-bold tracking-widest text-orange-500 select-all">
                                {cfStatus.device_code}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyAuthField("code", cfStatus.device_code)}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center space-x-1 cursor-pointer shrink-0"
                            >
                              {copiedAuthField === "code" ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  <span className="text-emerald-500">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy Code</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {cfStatus?.login_url && (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={cfStatus.login_url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors border border-zinc-700"
                            >
                              <span>Open Link in New Tab</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyAuthField("url", cfStatus.login_url)}
                              title="Copy verification link"
                              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                            >
                              {copiedAuthField === "url" ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}

                        {isLoggingIn && onCancelLogin && (
                          <button
                            type="button"
                            onClick={onCancelLogin}
                            className="w-full py-1 text-[11px] text-zinc-400 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            Cancel Login Request
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Option 2: Direct Cloudflare API Token */}
                {authOption === "token" && (
                  <form onSubmit={handleSaveToken} className="space-y-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5 text-orange-500" />
                        Cloudflare API Token
                      </span>
                    </div>

                    <input
                      type="password"
                      placeholder="Cloudflare API Token (Edit Cloudflare Pages)"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      required
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />

                    <input
                      type="text"
                      placeholder="Account ID (Optional, 32-char hex)"
                      value={accountIdInput}
                      onChange={(e) => setAccountIdInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-orange-500 font-mono text-[11px]"
                    />

                    {tokenMsg && (
                      <p className={`text-[10px] ${tokenMsg.includes("success") ? "text-emerald-500" : "text-rose-500"}`}>
                        {tokenMsg}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingToken || !tokenInput.trim()}
                      className="w-full flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {isSavingToken ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Verifying Token...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Save & Connect API Token</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Option 3: OAuth Link (Opens in New Tab on Click) */}
                {authOption === "oauth_link" && (
                  <div className="space-y-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Generates a direct Cloudflare OAuth login link below so you can open it yourself in a new browser tab.
                    </p>

                    <button
                      type="button"
                      onClick={() => onLogin("oauth_link")}
                      disabled={isLoggingIn && loginMode === "oauth_link" && Boolean(cfStatus?.login_url)}
                      className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {isLoggingIn && loginMode === "oauth_link" ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {cfStatus?.login_url ? "Waiting for browser approval..." : "Generating OAuth link..."}
                          </span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Generate OAuth Login Link</span>
                        </>
                      )}
                    </button>

                    {(isLoggingIn || cfStatus?.login_url) && loginMode === "oauth_link" && cfStatus?.login_url && (
                      <div className="space-y-2 pt-1">
                        <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-500 truncate">
                          {cfStatus.login_url}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={cfStatus.login_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors border border-zinc-700"
                          >
                            <span>Open Link in New Tab</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyAuthField("oauth_url", cfStatus.login_url)}
                            title="Copy OAuth link"
                            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                          >
                            {copiedAuthField === "oauth_url" ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {isLoggingIn && onCancelLogin && (
                          <button
                            type="button"
                            onClick={onCancelLogin}
                            className="w-full py-1 text-[11px] text-zinc-400 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            Cancel Login Request
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {loginMessage && (
                  <p className="text-[11px] text-amber-500 font-medium text-center">
                    {loginMessage}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Active Cloudflare Pages List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Deployed Pages Projects
              </h3>
              <span className="text-[11px] text-zinc-500 font-mono">
                {cfProjects.length} projects
              </span>
            </div>

            {!isLoggedIn ? (
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                Login with Cloudflare above to view deployed projects.
              </div>
            ) : cfProjects.length === 0 ? (
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                No Cloudflare Pages projects found under this account.
              </div>
            ) : (
              <div className="space-y-2">
                {/* Search bar for deployed projects */}
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 pointer-events-none shrink-0" />
                  <input
                    type="text"
                    value={cfSearch}
                    onChange={(e) => setCfSearch(e.target.value)}
                    placeholder="Search deployed projects..."
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-orange-500"
                  />
                </div>

                {filteredCfProjects.length === 0 ? (
                  <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                    No matching Cloudflare Pages projects.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredCfProjects.map((p, idx) => {
                      const primaryUrl = p.domains
                        ? `https://${p.domains.split(",")[0].trim()}`
                        : `https://${p.name}.pages.dev`;
                      return (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50/90 dark:hover:bg-zinc-800/40 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                            <Globe className="w-4 h-4 text-orange-500 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {p.name}
                              </h4>
                              <span className="text-[10px] text-zinc-500 font-mono block truncate">
                                {p.domains || `${p.name}.pages.dev`}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyCfUrl(p.name, p.domains)}
                              title="Copy Cloudflare URL"
                              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                            >
                              {copiedProject === p.name ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={primaryUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Open Live Site"
                              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 text-center shrink-0">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Cloudflare operations run persistently in the background
          </span>
        </div>
      </div>
    </div>
  );
}
