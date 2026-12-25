import React, { useState, useEffect, useRef } from "react";
import JSZip from "jszip";
import { Download, AlertTriangle, Loader2, CheckCircle2, X, Play } from "lucide-react";
import { api } from "./services/api";

import Header from "./components/Header";
import DropZoneCard from "./components/DropZoneCard";
import TerminalConsole from "./components/TerminalConsole";
import ProjectsDrawer from "./components/ProjectsDrawer";
import CloudflareDrawer from "./components/CloudflareDrawer";
import SettingsDrawer from "./components/SettingsDrawer";
import DeployModal from "./components/DeployModal";
import DuplicateModal from "./components/DuplicateModal";
import StaticSiteModal from "./components/StaticSiteModal";
import AboutModal from "./components/AboutModal";
import AskModeModal from "./components/AskModeModal";
import Footer from "./components/Footer";

export default function App() {
  // Theme State (Persisted in localStorage with separate .dark / .light classes)
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("flashx_theme") || localStorage.getItem("skynode_theme") || "dark";
  });

  // Engine Connectivity State
  const [isOnline, setIsOnline] = useState(false);
  const [isExternal, setIsExternal] = useState(() => api.isExternalTarget());
  const [settings, setSettings] = useState({});

  // Build & Projects State
  const [isBuilding, setIsBuilding] = useState(false);
  const [isStaticBuild, setIsStaticBuild] = useState(false);
  const [isTempBuildRun, setIsTempBuildRun] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressStatus, setProgressStatus] = useState("");
  const [activeProject, setActiveProject] = useState(null);

  // Persistence Mode State ("keep" | "temp" | "ask")
  const [persistenceMode, setPersistenceMode] = useState(() => {
    const saved = localStorage.getItem("flashx_persistence_mode");
    if (saved === "keep" || saved === "temp" || saved === "ask") return saved;
    const oldTemp = (localStorage.getItem("flashx_temp_build") || localStorage.getItem("skynode_temp_build")) === "true";
    return oldTemp ? "temp" : "keep";
  });
  const isTempBuild = persistenceMode === "temp";

  const [projectsList, setProjectsList] = useState([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Terminal, Logs & Diagnostics State
  const [activeTerminalTab, setActiveTerminalTab] = useState("build");
  const [buildLogs, setBuildLogs] = useState([]);
  const [shellLogs, setShellLogs] = useState([]);
  const [diagnostics, setDiagnostics] = useState([]);

  // Cloudflare State (Cached in localStorage for instant display on startup)
  const [cfStatus, setCfStatus] = useState(() => {
    try {
      const cached = localStorage.getItem("flashx_cf_status") || localStorage.getItem("skynode_cf_status");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const [cfProjects, setCfProjects] = useState(() => {
    try {
      const cached = localStorage.getItem("flashx_cf_projects") || localStorage.getItem("skynode_cf_projects");
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  const [isLoggingInCF, setIsLoggingInCF] = useState(false);
  const [isLoggingOutCF, setIsLoggingOutCF] = useState(false);
  const [cfLoginMode, setCfLoginMode] = useState("device");
  const [cfLoginMessage, setCfLoginMessage] = useState("");
  const [isDeployingCF, setIsDeployingCF] = useState(false);
  const [lanIp, setLanIp] = useState(null);
  const [lanIps, setLanIps] = useState([]);

  // Drawers & Modals Visibility
  const [showProjectsDrawer, setShowProjectsDrawer] = useState(false);
  const [showCloudflareDrawer, setShowCloudflareDrawer] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showStaticModal, setShowStaticModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [aboutInitialTab, setAboutInitialTab] = useState("about");

  const [pendingUpload, setPendingUpload] = useState(null);
  const [pendingStaticUpload, setPendingStaticUpload] = useState(null);
  const [pendingAskUpload, setPendingAskUpload] = useState(null);

  // Missing Node.js Prompt & Bottom-Right Floating Download Toast
  const [showNodeRequiredModal, setShowNodeRequiredModal] = useState(false);
  const [pendingNodeBuild, setPendingNodeBuild] = useState(null);
  const [nodeDownloadState, setNodeDownloadState] = useState({
    visible: false,
    downloading: false,
    progress: 0,
    version: "",
    launched: false,
    error: "",
  });

  const [enableAnimations, setEnableAnimations] = useState(() => {
    return (localStorage.getItem("flashx_enable_animations") || localStorage.getItem("skynode_enable_animations")) !== "false";
  });
  const [marginMode, setMarginMode] = useState(() => {
    const saved = localStorage.getItem("flashx_margin_mode");
    return saved === "mini" || saved === "max" || saved === "wide" ? saved : "mini";
  });

  const cycleMarginMode = () => {
    setMarginMode((prev) => {
      const next = prev === "mini" ? "max" : prev === "max" ? "wide" : "mini";
      localStorage.setItem("flashx_margin_mode", next);
      return next;
    });
  };

  // WebSockets & Polling Refs
  const buildSocketRef = useRef(null);
  const shellSocketRef = useRef(null);
  const wsTargetRef = useRef({ wsA: null, wsB: null });
  const lastPollTsRef = useRef(0);
  const completionTimerRef = useRef(null);
  const nodeDownloadPollRef = useRef(null);
  const cfLoginPollRef = useRef(null);

  // Theme synchronization with HTML element (light | dark | graphite)
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "graphite") {
      root.classList.add("dark", "graphite");
      root.classList.remove("light");
    } else if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light", "graphite");
    } else {
      root.classList.remove("dark", "graphite");
      root.classList.add("light");
    }
    localStorage.setItem("flashx_theme", theme);
    localStorage.setItem("skynode_theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) =>
      prev === "light" ? "dark" : prev === "dark" ? "graphite" : "light"
    );
  };

  const handleChangePersistenceMode = (mode) => {
    setPersistenceMode(mode);
    localStorage.setItem("flashx_persistence_mode", mode);
    localStorage.setItem("flashx_temp_build", mode === "temp" ? "true" : "false");
    localStorage.setItem("skynode_temp_build", mode === "temp" ? "true" : "false");
  };

  // Keyboard Shortcuts (Ctrl+B: Builds, Ctrl+,: Settings, Ctrl+Shift+C: Cloudflare, Esc: Close All)
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Escape closes all open modals / drawers
      if (e.key === "Escape") {
        setShowProjectsDrawer(false);
        setShowCloudflareDrawer(false);
        setShowSettingsDrawer(false);
        setShowDeployModal(false);
        setShowDuplicateModal(false);
        setShowStaticModal(false);
        setShowAboutModal(false);
        return;
      }

      // Check for Ctrl / Meta key bindings
      if (e.ctrlKey || e.metaKey) {
        // Ctrl+Shift+C: Cloudflare Drawer
        if (e.shiftKey && (e.key === "C" || e.key === "c")) {
          e.preventDefault();
          setShowCloudflareDrawer((prev) => !prev);
          return;
        }

        // Ctrl+B: Stored Builds Drawer
        if (e.key === "b" || e.key === "B") {
          e.preventDefault();
          setShowProjectsDrawer((prev) => !prev);
          return;
        }

        // Ctrl+,: Settings Drawer
        if (e.key === ",") {
          e.preventDefault();
          setShowSettingsDrawer((prev) => !prev);
          return;
        }

        // Ctrl+Z: Undo Project Deletion
        if (e.key === "z" || e.key === "Z") {
          if (!e.shiftKey && canUndo) {
            e.preventDefault();
            handleUndo();
          }
        }

        // Ctrl+Y: Redo Project Deletion
        if (e.key === "y" || e.key === "Y") {
          if (canRedo) {
            e.preventDefault();
            handleRedo();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canUndo, canRedo]);

  // Initial Auto-Discovery on candidate ports
  useEffect(() => {
    let intervalId = null;

    const performDiscovery = async () => {
      const ok = await api.autoDiscover();
      setIsExternal(api.isExternalTarget());
      if (ok) {
        setIsOnline(true);
        refreshBuilds();
        refreshCloudflare();
        initWebSockets();
      } else {
        setIsOnline(false);
      }
    };

    const unsubscribeApi = api.subscribe((data) => {
      setIsOnline(data.isOnline);
      setIsExternal(data.isExternal);
      if (data.lanIp) setLanIp(data.lanIp);
      if (Array.isArray(data.lanIps)) setLanIps(data.lanIps);
      if (data.isOnline) {
        initWebSockets();
      }
    });

    performDiscovery();
    loadAppSettings();

    // Re-probe interval
    intervalId = setInterval(performDiscovery, 4000);

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (nodeDownloadPollRef.current) clearInterval(nodeDownloadPollRef.current);
      if (cfLoginPollRef.current) clearInterval(cfLoginPollRef.current);
      unsubscribeApi();
      closeWebSockets();
    };
  }, []);

  // HTTP Progress & Log Polling Fallback while building (ensures External/LAN/Mobile services never stick at 5%)
  useEffect(() => {
    if (!isBuilding) return;
    let cancelled = false;

    const pollStatus = async () => {
      const wsOpen = buildSocketRef.current && buildSocketRef.current.readyState === WebSocket.OPEN;
      if (wsOpen && !isExternal) return;

      const statusData = await api.getBuildStatus(lastPollTsRef.current);
      if (cancelled || !statusData) return;

      if (typeof statusData.percent === "number" && statusData.percent > 0) {
        setProgress((prev) => Math.max(prev, statusData.percent));
      }
      if (statusData.status) {
        setProgressStatus(statusData.status);
      }
      if (Array.isArray(statusData.events) && statusData.events.length > 0) {
        let maxTs = lastPollTsRef.current;
        const newLogs = [];
        statusData.events.forEach((ev) => {
          if ((ev.timestamp || 0) > maxTs) maxTs = ev.timestamp;
          if (ev.type === "log") newLogs.push(ev);
          else if (ev.type === "diagnostics") setDiagnostics(ev.issues || []);
        });
        lastPollTsRef.current = maxTs;
        if (newLogs.length > 0) {
          setBuildLogs((prev) => [...prev, ...newLogs]);
        }
      }
    };

    const pollId = setInterval(pollStatus, 800);
    return () => {
      cancelled = true;
      clearInterval(pollId);
    };
  }, [isBuilding, isExternal]);

  // WebSockets Setup (automatically reconnects whenever host or port changes)
  const initWebSockets = () => {
    // 1. Build Logs & Progress Socket
    const targetWsAUrl = api.getBuildLogsWsUrl();
    const needsNewWsA =
      targetWsAUrl &&
      (!buildSocketRef.current ||
        buildSocketRef.current.readyState === WebSocket.CLOSED ||
        wsTargetRef.current.wsA !== targetWsAUrl);

    if (needsNewWsA) {
      if (buildSocketRef.current) {
        try { buildSocketRef.current.close(); } catch {}
        buildSocketRef.current = null;
      }
      const wsA = api.createBuildLogsWebSocket();
      if (wsA) {
        wsTargetRef.current.wsA = targetWsAUrl;
        wsA.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.timestamp && data.timestamp > lastPollTsRef.current) {
              lastPollTsRef.current = data.timestamp;
            }
            if (data.type === "log") {
              setBuildLogs((prev) => [...prev, data]);
            } else if (data.type === "diagnostics") {
              setDiagnostics(data.issues || []);
            } else if (data.type === "progress") {
              setProgress(data.percent || 0);
              setProgressStatus(data.status || "");
              if (data.percent >= 100) {
                setProgress(100);
                if (completionTimerRef.current) {
                  clearTimeout(completionTimerRef.current);
                }
                const finishedProject = data.project;
                completionTimerRef.current = setTimeout(() => {
                  completionTimerRef.current = null;
                  if (finishedProject) {
                    setActiveProject(finishedProject);
                  }
                  setIsBuilding(false);
                  refreshBuilds();
                }, 600);
              } else if (data.project) {
                setActiveProject(data.project);
              }
            }
          } catch (e) {
            console.error("Error parsing build log event", e);
          }
        };
        buildSocketRef.current = wsA;
      }
    }

    // 2. Interactive Shell Socket
    const targetWsBUrl = api.getShellWsUrl();
    const needsNewWsB =
      targetWsBUrl &&
      (!shellSocketRef.current ||
        shellSocketRef.current.readyState === WebSocket.CLOSED ||
        wsTargetRef.current.wsB !== targetWsBUrl);

    if (needsNewWsB) {
      if (shellSocketRef.current) {
        try { shellSocketRef.current.close(); } catch {}
        shellSocketRef.current = null;
      }
      const wsB = api.createShellWebSocket();
      if (wsB) {
        wsTargetRef.current.wsB = targetWsBUrl;
        wsB.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            setShellLogs((prev) => [...prev, data]);
          } catch (e) {
            console.error("Error parsing shell event", e);
          }
        };
        shellSocketRef.current = wsB;
      }
    }
  };

  const closeWebSockets = () => {
    wsTargetRef.current = { wsA: null, wsB: null };
    if (buildSocketRef.current) {
      buildSocketRef.current.close();
      buildSocketRef.current = null;
    }
    if (shellSocketRef.current) {
      shellSocketRef.current.close();
      shellSocketRef.current = null;
    }
  };

  const loadAppSettings = async () => {
    try {
      const data = await api.getSettings();
      setSettings(data);
    } catch (e) {
      console.warn("Could not load settings", e);
    }
  };

  const refreshBuilds = async () => {
    try {
      const data = await api.getBuilds();
      const list = data.builds || [];
      setProjectsList(list);
      setActiveProject((prev) => {
        if (!prev) return prev;
        const found = list.find((b) => b.id === prev.id);
        return found || prev;
      });
    } catch (e) {
      console.warn("Could not fetch builds", e);
    }
  };

  const refreshCloudflare = async () => {
    try {
      const status = await api.getCFStatus();
      setCfStatus(status);
      localStorage.setItem("skynode_cf_status", JSON.stringify(status));
      if (status.logged_in) {
        setIsLoggingInCF(false);
        setCfLoginMessage("");
        const p = await api.getCFProjects();
        const projs = p.projects || [];
        setCfProjects(projs);
        localStorage.setItem("skynode_cf_projects", JSON.stringify(projs));
      } else {
        setCfProjects([]);
        localStorage.setItem("skynode_cf_projects", JSON.stringify([]));
      }
    } catch (e) {
      console.warn("Could not fetch CF status", e);
    }
  };

  // Persistent Cloudflare Login Trigger (Device Code or Manual OAuth Link; never auto-opens browser)
  const handleInitiateCFLogin = async (mode = "device") => {
    const selectedMode = mode === "oauth_link" ? "oauth_link" : "device";
    setCfLoginMode(selectedMode);
    setIsLoggingInCF(true);
    setCfLoginMessage(
      selectedMode === "device"
        ? "Generating Cloudflare device verification code & link..."
        : "Generating Cloudflare OAuth verification link..."
    );

    if (cfLoginPollRef.current) {
      clearInterval(cfLoginPollRef.current);
      cfLoginPollRef.current = null;
    }

    try {
      const res = await api.loginWithCF(selectedMode);
      setCfStatus((prev) => ({
        ...(prev || {}),
        logged_in: false,
        login_in_progress: true,
        login_mode: res?.mode || selectedMode,
        login_url: res?.auth_url || prev?.login_url || null,
        device_code: res?.device_code || null,
      }));
      setCfLoginMessage(
        selectedMode === "device"
          ? "Open the verification link in a new tab and enter the generated code below."
          : "Open the generated link in a new tab and approve access."
      );

      let checks = 0;
      cfLoginPollRef.current = setInterval(async () => {
        checks++;
        try {
          const s = await api.getCFStatus();
          setCfStatus(s);
          localStorage.setItem("skynode_cf_status", JSON.stringify(s));
          if (s.logged_in) {
            clearInterval(cfLoginPollRef.current);
            cfLoginPollRef.current = null;
            setIsLoggingInCF(false);
            setCfLoginMessage("");
            const p = await api.getCFProjects();
            const projs = p.projects || [];
            setCfProjects(projs);
            localStorage.setItem("skynode_cf_projects", JSON.stringify(projs));
          } else if (!s.login_in_progress && checks > 4) {
            clearInterval(cfLoginPollRef.current);
            cfLoginPollRef.current = null;
            setIsLoggingInCF(false);
            setCfLoginMessage("Authorization did not complete. Generate a new link or use an API Token.");
          } else if (checks > 60) {
            clearInterval(cfLoginPollRef.current);
            cfLoginPollRef.current = null;
            setIsLoggingInCF(false);
            setCfLoginMessage("Login timed out. Try generating a fresh code/link or use API Token.");
          }
        } catch {
          // Ignore transient poll errors while waiting for user approval
        }
      }, 2500);
    } catch {
      setIsLoggingInCF(false);
      setCfLoginMessage("Failed to initiate Cloudflare login.");
    }
  };

  const handleCancelCFLogin = async () => {
    if (cfLoginPollRef.current) {
      clearInterval(cfLoginPollRef.current);
      cfLoginPollRef.current = null;
    }
    try {
      await api.cancelCFLogin();
    } catch {}
    setIsLoggingInCF(false);
    setCfLoginMessage("");
    setCfStatus((prev) => ({
      ...(prev || {}),
      login_in_progress: false,
      login_url: null,
      device_code: null,
    }));
  };

  const handleLogoutCF = async () => {
    if (isLoggingOutCF) return;
    if (cfLoginPollRef.current) {
      clearInterval(cfLoginPollRef.current);
      cfLoginPollRef.current = null;
    }
    setIsLoggingOutCF(true);
    setIsLoggingInCF(false);
    setCfLoginMessage("");
    try {
      await api.logoutCF();
      setCfStatus({ logged_in: false, email: null, account_id: null, login_url: null, device_code: null });
      setCfProjects([]);
      localStorage.removeItem("skynode_cf_status");
      localStorage.removeItem("flashx_cf_status");
      localStorage.removeItem("skynode_cf_projects");
      localStorage.removeItem("flashx_cf_projects");
    } catch (e) {
      console.warn("Logout error", e);
    } finally {
      setIsLoggingOutCF(false);
    }
  };

  // Deployment to Cloudflare Pages with inline loading indicator
  const handleDeployToCF = async (projectId, projectName, branch) => {
    setIsDeployingCF(true);
    setActiveTerminalTab("build");
    setBuildLogs((prev) => [
      ...prev,
      {
        type: "log",
        category: "build",
        message: `[Cloudflare Pages] 🌐 Initiating deployment for '${projectName}' (branch: ${branch})...`,
        timestamp: Date.now() / 1000,
      },
    ]);

    try {
      const res = await api.deployToCF(projectId, projectName, branch);
      if (res.success && res.url) {
        // Immediately update active project's Cloudflare URL in workspace UI
        if (activeProject && activeProject.id === projectId) {
          setActiveProject((prev) => ({
            ...prev,
            cf_url: res.url,
            cf_project_name: projectName,
          }));
        }
        setBuildLogs((prev) => [
          ...prev,
          {
            type: "log",
            category: "success",
            message: `[Cloudflare Pages] 🚀 Deployment successful!\nPublished URL: ${res.url}`,
            timestamp: Date.now() / 1000,
          },
        ]);
        await refreshBuilds();
        refreshCloudflare();
      } else {
        setBuildLogs((prev) => [
          ...prev,
          {
            type: "log",
            category: "error",
            message: `[Cloudflare Pages] ❌ Deployment error: ${res.error || "Deployment failed"}`,
            timestamp: Date.now() / 1000,
          },
        ]);
      }
    } catch (err) {
      setBuildLogs((prev) => [
        ...prev,
        {
          type: "log",
          category: "error",
          message: `[Cloudflare Pages] ❌ Deployment exception: ${err.message}`,
          timestamp: Date.now() / 1000,
        },
      ]);
    } finally {
      setIsDeployingCF(false);
    }
  };

  // Undo & Redo for project deletion
  const handleUndo = async () => {
    try {
      const res = await api.undoDelete();
      if (res.success && res.project) {
        setCanRedo(true);
        refreshBuilds();
      } else {
        setCanUndo(false);
      }
    } catch (e) {
      console.warn("Undo failed", e);
    }
  };

  const handleRedo = async () => {
    try {
      const res = await api.redoDelete();
      if (res.success && res.project) {
        setCanUndo(true);
        refreshBuilds();
      } else {
        setCanRedo(false);
      }
    } catch (e) {
      console.warn("Redo failed", e);
    }
  };

  // Upload Handling with Static Website Detection & Duplicate Detection
  const handleSelectZip = async (file) => {
    const rawName = file.name.replace(/\.[^/.]+$/, "");

    // Static site detection: Check if ZIP has index.html but lacks package.json
    try {
      const zip = await JSZip.loadAsync(file);
      const files = Object.keys(zip.files);
      const hasPkg = files.some((f) => f.toLowerCase().endsWith("package.json"));
      const hasIndex = files.some((f) => f.toLowerCase().endsWith("index.html"));

      if (!hasPkg && hasIndex) {
        setPendingStaticUpload({ file, projectName: rawName });
        setShowStaticModal(true);
        return;
      }
    } catch (e) {
      console.warn("ZIP pre-inspection skipped", e);
    }

    await prepareUpload({ file, projectName: rawName, isStatic: false });
  };

  const packageFilesListToZip = async (fileList, fallbackName = "project_workspace") => {
    const filesArr = Array.from(fileList || []);
    const firstFile = filesArr[0];
    const firstRel = firstFile?._flashxRelPath || firstFile?.webkitRelativePath || "";
    let inferredName = firstRel.includes("/") ? firstRel.split("/")[0] : fallbackName;

    let hasPkg = false;
    let hasIndex = false;
    const zip = new JSZip();

    for (let i = 0; i < filesArr.length; i++) {
      const f = filesArr[i];
      const relPath = (f._flashxRelPath || f.webkitRelativePath || f.name).replace(/^\//, "");
      if (relPath.includes("node_modules/") || relPath.includes(".git/")) continue;
      if (f.name.toLowerCase() === "package.json") {
        hasPkg = true;
        if (!firstRel.includes("/")) {
          try {
            const parsed = JSON.parse(await f.text());
            if (parsed?.name && typeof parsed.name === "string") {
              inferredName = parsed.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
            }
          } catch {
            // ignore JSON parse error during pre-check
          }
        }
      }
      if (f.name.toLowerCase() === "index.html") hasIndex = true;
      zip.file(relPath, f);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const zipFile = new File([blob], `${inferredName}.zip`, { type: "application/zip" });
    return { zipFile, inferredName, hasPkg, hasIndex };
  };

  const handleSelectFolder = async (fileList) => {
    if (!fileList || fileList.length === 0) return;

    setIsBuilding(true);
    setProgress(5);
    setProgressStatus("Packaging workspace files for bundler...");

    try {
      const { zipFile, inferredName, hasPkg, hasIndex } = await packageFilesListToZip(fileList);
      setIsBuilding(false);

      if (!hasPkg && hasIndex) {
        setPendingStaticUpload({ file: zipFile, projectName: inferredName });
        setShowStaticModal(true);
        return;
      }

      await prepareUpload({ file: zipFile, projectName: inferredName, isStatic: false });
    } catch (e) {
      setIsBuilding(false);
      alert("Failed to package folder: " + e.message);
    }
  };

  // Dedicated "Drag & Drop to Update!" handler for currently open workspace
  const handleUpdateActiveProject = async (fileOrFiles) => {
    if (!activeProject) return;
    let targetFile = fileOrFiles;
    if (Array.isArray(fileOrFiles) || fileOrFiles instanceof FileList) {
      const { zipFile } = await packageFilesListToZip(fileOrFiles, activeProject.name);
      targetFile = zipFile;
    }
    await startBuildProcess({
      file: targetFile,
      projectName: activeProject.name,
      overwrite: true,
      overwriteId: activeProject.id,
      isStatic: activeProject.type === "Static Site",
    });
  };

  // Smart Drop onto "New Workspace" button: builds dropped ZIP/folder as a fresh workspace
  const handleDropNewWorkspace = async (fileOrFiles) => {
    if (Array.isArray(fileOrFiles) || fileOrFiles instanceof FileList) {
      await handleSelectFolder(fileOrFiles);
    } else if (fileOrFiles) {
      await handleSelectZip(fileOrFiles);
    }
  };

  const handleConfirmNodeDownload = async () => {
    setShowNodeRequiredModal(false);
    setNodeDownloadState({
      visible: true,
      downloading: true,
      progress: 0,
      version: "",
      launched: false,
      error: "",
    });
    try {
      const res = await api.installNodejsUpdate();
      setNodeDownloadState((prev) => ({
        ...prev,
        version: res.version || "Latest LTS",
        progress: res.download_progress || 0,
      }));
      if (nodeDownloadPollRef.current) clearInterval(nodeDownloadPollRef.current);
      nodeDownloadPollRef.current = setInterval(async () => {
        try {
          const st = await api.getNodejsStatus();
          if (st.download_error) {
            clearInterval(nodeDownloadPollRef.current);
            nodeDownloadPollRef.current = null;
            setNodeDownloadState((prev) => ({
              ...prev,
              downloading: false,
              error: st.download_error,
            }));
            return;
          }
          setNodeDownloadState((prev) => ({
            ...prev,
            version: st.latest_version || prev.version,
            progress: st.download_progress || prev.progress,
            downloading: Boolean(st.is_downloading),
            launched: !st.is_downloading && (st.download_progress || 0) >= 100,
          }));
          if (!st.is_downloading && (st.download_progress || 0) >= 100) {
            clearInterval(nodeDownloadPollRef.current);
            nodeDownloadPollRef.current = null;
          }
        } catch {}
      }, 850);
    } catch (err) {
      setNodeDownloadState((prev) => ({
        ...prev,
        downloading: false,
        error: err.message || "Failed to start Node.js download",
      }));
    }
  };

  const handleVerifyNodeAndRetry = async () => {
    try {
      const st = await api.checkNodejsUpdate();
      if (st.installed) {
        setNodeDownloadState({
          visible: false,
          downloading: false,
          progress: 100,
          version: st.local_version || "",
          launched: true,
          error: "",
        });
        const saved = pendingNodeBuild;
        setPendingNodeBuild(null);
        if (saved) {
          await prepareUpload({ ...saved, skipNodeCheck: true });
        }
      } else {
        setNodeDownloadState((prev) => ({
          ...prev,
          error: "Node.js setup is still in progress. Finish the installer first, then click Retry Build.",
        }));
      }
    } catch {}
  };

  const prepareUpload = async (uploadData) => {
    // Check Node.js availability for non-static projects before starting build
    if (!uploadData.isStatic && !uploadData.skipNodeCheck) {
      try {
        const nodeSt = await api.getNodejsStatus();
        if (nodeSt && nodeSt.installed === false) {
          setPendingNodeBuild(uploadData);
          setShowNodeRequiredModal(true);
          return;
        }
      } catch {}
    }

    if (persistenceMode === "ask" && uploadData.forceTemp === undefined) {
      setPendingAskUpload(uploadData);
      return;
    }

    const runAsTemp = uploadData.forceTemp !== undefined ? uploadData.forceTemp : isTempBuild;

    // In Temp Build mode, NEVER prompt for duplicate overwrite!
    if (runAsTemp) {
      startBuildProcess({
        ...uploadData,
        forceTemp: true,
        overwrite: true,
        overwriteId: "temp_build_workspace",
      });
      return;
    }

    try {
      const check = await api.checkDuplicate(uploadData.projectName);
      if (check.exists) {
        setPendingUpload({ ...uploadData, forceTemp: false, existing: check.existing_project });
        setShowDuplicateModal(true);
      } else {
        startBuildProcess({ ...uploadData, forceTemp: false, overwrite: false });
      }
    } catch {
      startBuildProcess({ ...uploadData, forceTemp: false, overwrite: false });
    }
  };

  const startBuildProcess = async ({ file, folderPath, projectName, overwrite, overwriteId, isStatic = false, forceTemp }) => {
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    setShowDuplicateModal(false);
    setShowStaticModal(false);
    setPendingAskUpload(null);
    setIsStaticBuild(Boolean(isStatic));
    setIsBuilding(true);
    setProgress(5);
    setProgressStatus(isStatic ? "Hosting static site..." : "Preparing workspace...");
    setActiveProject(null);
    setBuildLogs([]);
    setDiagnostics([]);
    setActiveTerminalTab("build");

    const useTemp = forceTemp !== undefined ? forceTemp : isTempBuild;
    setIsTempBuildRun(Boolean(useTemp));

    try {
      const res = await api.uploadAndBuild({
        file,
        folderPath,
        projectName,
        isTemp: useTemp,
        overwrite,
        overwriteId,
        isStatic,
      });

      if (res.success && res.project) {
        setProgress(100);
        setProgressStatus(`${res.project.type || "Project"} ready!`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        if (completionTimerRef.current) {
          clearTimeout(completionTimerRef.current);
          completionTimerRef.current = null;
        }
        setActiveProject(res.project);
        refreshBuilds();
      } else {
        if (completionTimerRef.current) {
          clearTimeout(completionTimerRef.current);
          completionTimerRef.current = null;
        }
        if (res.diagnostics && res.diagnostics.length > 0) {
          setDiagnostics(res.diagnostics);
        }
        alert(res.error || "Build encountered an error");
      }
    } catch (err) {
      if (completionTimerRef.current) {
        clearTimeout(completionTimerRef.current);
        completionTimerRef.current = null;
      }
      alert(err.message || "Build failed");
    } finally {
      setIsBuilding(false);
    }
  };

  const handleConfirmOverwrite = () => {
    if (pendingUpload) {
      startBuildProcess({
        ...pendingUpload,
        overwrite: true,
        overwriteId: pendingUpload.existing?.id,
      });
    }
  };

  const handleConfirmCreateNew = () => {
    if (pendingUpload) {
      startBuildProcess({
        ...pendingUpload,
        overwrite: false,
      });
    }
  };

  const handleConfirmStaticSite = () => {
    if (pendingStaticUpload) {
      prepareUpload({
        ...pendingStaticUpload,
        isStatic: true,
      });
      setPendingStaticUpload(null);
    }
  };

  const handleCancelBuild = async () => {
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    await api.cancelBuild();
    setIsBuilding(false);
  };

  const handleSendShellCommand = (cmd) => {
    if (shellSocketRef.current && shellSocketRef.current.readyState === WebSocket.OPEN) {
      shellSocketRef.current.send(
        JSON.stringify({
          type: "command",
          cmd,
        })
      );
    }
  };

  return (
    <div className="min-h-screen h-auto overflow-y-auto lg:h-screen lg:max-h-screen lg:overflow-hidden bg-zinc-50 dark:bg-[#0e0f12] text-zinc-900 dark:text-zinc-100 flex flex-col font-sans transition-colors duration-200">
      {/* Top Header: FlashX npmBuilder v1.1 */}
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        marginMode={marginMode}
        onCycleMarginMode={cycleMarginMode}
        onOpenProjects={() => setShowProjectsDrawer(true)}
        onOpenCloudflare={() => setShowCloudflareDrawer(true)}
        onOpenSettings={() => setShowSettingsDrawer(true)}
        projectsCount={projectsList.length}
      />

      {/* Main 2-Column Content Layout (Default: Mini Margin; Toggleable Mini / Max / Wide) */}
      <main
        className={`flex-1 min-h-0 w-full mx-auto p-3 sm:p-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 overflow-visible lg:overflow-hidden transition-[max-width] duration-200 ${
          marginMode === "max"
            ? "max-w-[1120px]"
            : marginMode === "wide"
            ? "max-w-[1540px]"
            : "max-w-[1280px]"
        }`}
      >
        {/* Left Column: Workspace Source Card */}
        <div className="lg:col-span-5 flex flex-col min-h-0 w-full h-auto lg:h-full">
          <DropZoneCard
            isBuilding={isBuilding}
            isStaticBuild={isStaticBuild}
            isTempBuildRun={isTempBuildRun}
            progress={progress}
            progressStatus={progressStatus}
            activeProject={activeProject}
            lanIp={lanIp}
            lanIps={lanIps}
            persistenceMode={persistenceMode}
            isDeployingCF={isDeployingCF}
            onChangePersistenceMode={handleChangePersistenceMode}
            onOpenFrameworkMatrix={() => {
              setAboutInitialTab("matrix");
              setShowAboutModal(true);
            }}
            onSelectZip={handleSelectZip}
            onSelectFolder={handleSelectFolder}
            onUpdateActiveProject={handleUpdateActiveProject}
            onDropNewWorkspace={handleDropNewWorkspace}
            onNewWorkspace={() => {
              setActiveProject(null);
              setProgress(0);
            }}
            onOpenDeployModal={() => setShowDeployModal(true)}
            onCancelBuild={handleCancelBuild}
          />
        </div>

        {/* Right Column: Terminal Console View */}
        <div className="lg:col-span-7 flex flex-col min-h-0 w-full h-[520px] sm:h-[600px] lg:h-full">
          <TerminalConsole
            buildLogs={buildLogs}
            shellLogs={shellLogs}
            diagnostics={diagnostics}
            activeTab={activeTerminalTab}
            isBuilding={isBuilding}
            isTempAccent={isTempBuildRun || persistenceMode === "temp"}
            isDeployingCF={isDeployingCF}
            onTabChange={(tab) => setActiveTerminalTab(tab)}
            onSendShellCommand={handleSendShellCommand}
            onClearLogs={() => {
              if (activeTerminalTab === "build") {
                setBuildLogs([]);
                setDiagnostics([]);
              } else {
                setShellLogs([]);
              }
            }}
          />
        </div>
      </main>

      {/* Bottom Footer Bar */}
      <Footer
        isOnline={isOnline}
        isExternal={isExternal}
        onOpenSettings={() => setShowSettingsDrawer(true)}
        onOpenLogsTab={() => setActiveTerminalTab("build")}
        onShowAbout={() => {
          setAboutInitialTab("about");
          setShowAboutModal(true);
        }}
      />

      {/* Drawers & Modals */}
      <ProjectsDrawer
        isOpen={showProjectsDrawer}
        onClose={() => setShowProjectsDrawer(false)}
        projects={projectsList}
        isExternal={isExternal}
        enableAnimations={enableAnimations}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRefreshBuilds={refreshBuilds}
        onSelectProject={(p) => setActiveProject(p)}
        onOpenLocation={async (id) => {
          try {
            await api.openBuildLocation(id);
          } catch (err) {
            alert(err.message || "Could not open folder location");
          }
        }}
        onDeleteProject={async (id) => {
          await api.deleteBuild(id);
          setCanUndo(true);
          refreshBuilds();
          if (activeProject?.id === id) setActiveProject(null);
        }}
        onDeleteBatch={async (ids) => {
          await api.deleteBatch(ids);
          setCanUndo(true);
          refreshBuilds();
          if (ids.includes(activeProject?.id)) setActiveProject(null);
        }}
        onRenameProject={async (id, newName) => {
          await api.renameBuild(id, newName);
          refreshBuilds();
        }}
        onTogglePersistence={async (id, makeTemp) => {
          const res = await api.toggleBuildPersistence(id, makeTemp);
          if (res.success && res.project && activeProject?.id === id) {
            setActiveProject(res.project);
          }
          refreshBuilds();
        }}
        getDownloadUrl={(id) => api.getDownloadUrl(id)}
      />

      <CloudflareDrawer
        isOpen={showCloudflareDrawer}
        onClose={() => setShowCloudflareDrawer(false)}
        cfStatus={cfStatus}
        cfProjects={cfProjects}
        isLoggingIn={isLoggingInCF}
        isLoggingOut={isLoggingOutCF}
        loginMode={cfLoginMode}
        loginMessage={cfLoginMessage}
        enableAnimations={enableAnimations}
        onRefreshStatus={refreshCloudflare}
        onLogin={handleInitiateCFLogin}
        onCancelLogin={handleCancelCFLogin}
        onLogout={handleLogoutCF}
      />

      <SettingsDrawer
        isOpen={showSettingsDrawer}
        onClose={() => setShowSettingsDrawer(false)}
        settings={settings}
        enableAnimations={enableAnimations}
        onToggleAnimations={(val) => setEnableAnimations(val)}
        onExternalIpChange={() => {
          closeWebSockets();
          initWebSockets();
          refreshBuilds();
          loadAppSettings();
          refreshCloudflare();
        }}
        onSaveSettings={async (updated) => {
          await api.saveSettings(updated);
          loadAppSettings();
        }}
        onEmergencyKill={() => api.emergencyKill()}
      />

      <DeployModal
        isOpen={showDeployModal}
        onClose={() => setShowDeployModal(false)}
        activeProject={activeProject}
        cfStatus={cfStatus}
        onOpenCloudflare={() => setShowCloudflareDrawer(true)}
        onDeploy={handleDeployToCF}
      />

      <DuplicateModal
        isOpen={showDuplicateModal}
        onClose={() => setShowDuplicateModal(false)}
        projectName={pendingUpload?.projectName}
        onConfirmOverwrite={handleConfirmOverwrite}
        onConfirmCreateNew={handleConfirmCreateNew}
      />

      <StaticSiteModal
        isOpen={showStaticModal}
        projectName={pendingStaticUpload?.projectName}
        onProceed={handleConfirmStaticSite}
        onCancel={() => {
          setShowStaticModal(false);
          setPendingStaticUpload(null);
        }}
      />

      <AboutModal
        isOpen={showAboutModal}
        initialTab={aboutInitialTab}
        onClose={() => setShowAboutModal(false)}
      />

      {/* Ask Each Time Persistence Prompt Modal */}
      <AskModeModal
        uploadData={pendingAskUpload}
        onSelectKeep={() => prepareUpload({ ...pendingAskUpload, forceTemp: false })}
        onSelectTemp={() => prepareUpload({ ...pendingAskUpload, forceTemp: true })}
        onCancel={() => setPendingAskUpload(null)}
      />

      {/* Missing Node.js Confirmation Modal */}
      {showNodeRequiredModal && (
        <div
          onClick={() => setShowNodeRequiredModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Node.js Runtime Required
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  FlashX detected a Node.js / React / Next.js project (<span className="font-semibold text-zinc-800 dark:text-zinc-200">{pendingNodeBuild?.projectName}</span>), but Node.js is not installed on this system yet.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300">
              Confirm below to download the official Windows 64-bit Node.js installer directly. Once downloaded, setup will launch automatically.
            </div>

            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                onClick={() => {
                  setShowNodeRequiredModal(false);
                  setPendingNodeBuild(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmNodeDownload}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm flex items-center space-x-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download &amp; Install Node.js</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Node.js Download Progress Toast (above Footer bar) */}
      {nodeDownloadState.visible && (
        <div className="fixed bottom-12 right-4 z-50 w-80 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-4 space-y-2.5 animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              {nodeDownloadState.downloading ? (
                <Loader2 className="w-4 h-4 text-blue-500 animate-spin shrink-0" />
              ) : nodeDownloadState.error ? (
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {nodeDownloadState.downloading
                  ? `Downloading Node.js ${nodeDownloadState.version}`
                  : nodeDownloadState.error
                  ? "Node.js Download Notice"
                  : `Node.js ${nodeDownloadState.version} Setup Ready`}
              </span>
            </div>
            <button
              onClick={() => setNodeDownloadState((p) => ({ ...p, visible: false }))}
              className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
              <span>
                {nodeDownloadState.downloading
                  ? "Fetching official Windows MSI..."
                  : nodeDownloadState.launched
                  ? "Installer launched — complete setup wizard"
                  : "Waiting"}
              </span>
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {nodeDownloadState.progress}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  nodeDownloadState.error
                    ? "bg-rose-500"
                    : nodeDownloadState.launched
                    ? "bg-emerald-500"
                    : "bg-blue-600"
                }`}
                style={{ width: `${nodeDownloadState.progress}%` }}
              />
            </div>
          </div>

          {nodeDownloadState.error && (
            <p className="text-[11px] text-rose-500 leading-snug">
              {nodeDownloadState.error}
            </p>
          )}

          {!nodeDownloadState.downloading && (
            <button
              onClick={handleVerifyNodeAndRetry}
              className="w-full py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Verify Node.js &amp; Build Project</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
