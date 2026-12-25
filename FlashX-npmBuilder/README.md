# ⚡ Flash npmBuilder & FlashX npmBuilder — Official Repository

Welcome to the official repository of **Flash npmBuilder** and **FlashX npmBuilder**!

Flash npmBuilder eliminates the setup friction between AI-generated code (from Google AI Studio, Bolt.new, v0 by Vercel, Lovable, Claude Artifacts, and ChatGPT Code Interpreter) and local browser execution. Turn zipped React, Vite, and Next.js source code into live running web applications in just one click—no Visual Studio Code, terminal commands, or manual dependency management needed.

We offer two tailored editions to match your workflow:
1. **Flash npmBuilder (v1.02)** — The classic, 100% portable zero-installation desktop utility.
2. **FlashX npmBuilder (v1.6.0)** — The advanced background service edition featuring a responsive web dashboard, Next.js static + standalone SSR live runtime, dual-engine reverse proxy, instant mobile LAN testing via adaptive Wi-Fi/Hotspot QR codes, native light desktop manager, interactive terminal, and 1-click Cloudflare Pages deployments.

---

## 📊 Edition Comparison: Which One Should You Choose?

| Feature | ⚡ Flash npmBuilder (v1.02) | ⚡ FlashX npmBuilder (v1.6.0) |
| :--- | :--- | :--- |
| **Distribution Format** | **100% Portable `.exe`** (Single file) | **Full Windows Setup Installer (`.exe`)** |
| **Installation** | No install required — runs directly anywhere | Clean setup with uninstaller, shortcuts, and auto-updates |
| **User Interface** | Classic Native Windows Tabbed Desktop GUI | **Dual UI:** Responsive Web Dashboard + Native Light Desktop GUI |
| **Mobile & LAN Testing** | Manual IP / Port URL sharing | **Adaptive Dynamic LAN IP + Instant QR Code Scanner** |
| **Background Service** | Runs only while the application window is open | **Silent System Tray Background Daemon (`pystray`)** |
| **Windows Autostart** | Manual shortcut creation | **1-Click "Start FlashX with Windows" integration** |
| **Cloud Deployment** | Local & LAN hosting only | **1-Click Cloudflare Pages Deployment (Direct token/OAuth)** |
| **Next.js Support** | Standard local export build | **Automated Next.js Static Harmonization (`.next` mapping)** |
| **Terminal & Shell** | Real-time console log viewer | **Full Interactive Web Terminal + WebSocket Streaming** |
| **Port Management** | Dynamic port allocation | **Resilient 16-Port Pool with auto-failover & collision defense** |
| **Security** | Local process isolation | **Mutual Handshake Token Authentication (`session.json`)** |
| **Best For** | Quick USB testing, portable use, simple local builds | Continuous development, mobile previews, production cloud deploys |

---

## 📥 Downloads & Releases

### Option A: FlashX npmBuilder (v1.6.0) — Recommended
* **Installer:** `FlashX_npmBuilder_Setup_v1.6.0.exe`
* **Includes:** Full Windows installer with custom multi-layer installer/uninstaller icons, background daemon, web dashboard with instant cache-busting upgrades, hardened Next.js standalone SSR runner (preserving `next/dist/trace`), compact scrollable Build Details modal, 3-option Cloudflare login (Device Code + Link, API Token, OAuth Link), adaptive Wi-Fi/Hotspot LAN QR codes, and clean uninstaller.

### Option B: Flash npmBuilder (v1.02) — Portable
* **Standalone Binary:** `Flash-npmBuilder-v1.02.exe`
* **Includes:** Zero-installation portable utility. Ideal for USB drives and fast, no-setup local testing.

---

# ⚡ FlashX npmBuilder v1.6.0 — Service & Cloud Edition

**FlashX npmBuilder (v1.6.0)** is an enterprise-grade local development suite designed for modern web apps, mobile cross-device testing, and automated cloud deployments.

### 🌟 What's New & Key Features in FlashX v1.6.0

* **⚡ Hardened Next.js Standalone SSR Runtime:** Preserves required `standalone/node_modules/next/dist/trace` runtime files, prioritizes live `server.js` SSR routing before static fallbacks, and surfaces startup diagnostics instead of generic 404/Index Not Found errors.
* **🔐 3-Option Cloudflare Login & Logout Progress:** Choose **Device Code + Link** (`Open Link in New Tab` + generated 8-char code), **API Token**, or **OAuth Link** without forced external browser launches, plus live `Logging out...` state.
* **📱 Adaptive Wi-Fi/Hotspot LAN IP & QR Code Switcher:** Automatically detects live network/VPN/hotspot adapter changes every 4 seconds, prioritizes physical LAN/Hotspot IPs over VPN tunnels, includes an in-modal adapter IP selector + hotspot isolation guide, and updates open QR codes live.
* **🗂️ Compact Scrollable Build Details & Instant Project Delete:** Max-height scrollable Build Details modal + instant non-blocking `Deleting...` UI state.

* **⚡ Next.js Static + Live Standalone SSR Runtime:** Auto-configures `output: 'export'` when safe, and automatically runs `node standalone/server.js` via built-in reverse proxy for dynamic Next.js SSR / `[locale]` apps—completely eliminating `"Index file not found in build"` dead-ends.
* **🗂️ Upgraded Builds Panel & Persistence Controls (`Keep` | `Temp` | `Ask`):** Click to load (or double-click when multi-selecting), right-click / long-press on mobile for **Show in Workspace**, **Open File Location**, and full **Details**, plus per-project persistence toggles.
* **📡 External Service Real-Time Progress & Smart New Workspace Drop:** Live WebSocket + HTTP progress polling fallback for remote/mobile external engines, plus drag-and-drop directly onto the **New Workspace** button.
* **⬇️ In-WebUI Missing Node.js Prompt & Auto-Downloader:** Detects missing Node.js before non-static builds and streams live `.msi` download progress in a floating bottom-right toast above the footer bar.
* **🔧 Detailed Log Toggle, Pipeline Stepper & Troubleshooting Mode:** Live 4-step pipeline checklist, toggleable concise vs. raw npm logs, Supported Framework Matrix, and AI-code failure diagnostics.
* **☁️ 1-Click Cloudflare Pages Deployment (Multi-Account Hardened):** Directly deploy built apps to Cloudflare Pages with automatic `cf_account_id` isolation, token permission verification, and Next.js `_next/static` normalization.

* **🌐 Responsive Web Dashboard & Mobile-Friendly UI:** Modern, ultra-clean web interface accessible from desktop or mobile devices. Features responsive layout adaptations, dark/light theme switching, and live project monitoring.
* **📱 Adaptive LAN IP & Instant QR Code Scanner:** Automatically detects your current local network IP across Wi-Fi and Ethernet changes. Click the QR code icon next to any running project to scan with your phone or tablet camera and test your app live on mobile instantly.
* **☁️ 1-Click Cloudflare Pages Deployment:** Directly deploy your built apps to Cloudflare Pages. Built-in support for Next.js static output harmonization (automatically synthesizes root `index.html` from `.next` bundles and maps `_next/static` assets).
* **🖥️ Native Light Windows Desktop Engine Manager:** A lightweight Windows native GUI (`#f8fafc` Segoe UI theme) with constrained maximum sizing (`maxsize: 760x780`), high-DPI scaling, and single-instance restoration.
* **🛡️ Resilient 16-Port Dual-Engine Architecture:** Operates across a managed 16-port pool (`4466`, `4477`, `4588`, `5265`, `3298`, `9078`, `4578`, `5123`, `5180`, `5210`, `5340`, `5490`, `5620`, `5780`, `5890`, `5990`). Dedicated Port A handles dashboard & reverse proxy previews, while Port B isolates interactive terminals and deployment workers.
* **🔒 Mutual Handshake Security:** Auto-generates local cryptographically random session handshake tokens (`X-FlashX-Auth`) to secure local and LAN communications against unauthorized access.
* **🔔 Smart System Tray Integration:** Sits quietly in the Windows notification area with instant access to the web dashboard, desktop engine manager, Node.js update checker, and safe shutdown.
* **⚡ 1-Click Node.js Installation & Version Health Checker:** Automatically checks Node.js status on system startup, alerts if missing, and provides a 1-click native installer download from nodejs.org with live download progress.
* **🧹 Robust "Kill All Node" Safety Control:** One-click instant termination of lingering Node.js and npm processes to release locked ports and memory.
* **📦 Standard Windows Installer & Uninstaller:** Built with Inno Setup featuring software license agreement acceptance, desktop & start menu shortcuts, and clean uninstallation via Windows Settings.

---

# ⚡ Flash npmBuilder v1.02 — Initial Public Release

We are thrilled to announce the official release of **Flash npmBuilder (v1.02)**!

Flash npmBuilder is a zero-configuration, 100% portable Windows GUI desktop utility built specifically for prompt engineers, AI creators, web designers, and non-technical users. It eliminates the setup friction between AI-generated code (from Google AI Studio, Bolt.new, v0 by Vercel, Lovable, Claude Artifacts, and ChatGPT Code Interpreter) and local browser execution. Turn zipped React, Vite, and Next.js source code into live running web applications in just one click—no Visual Studio Code, terminal commands, or manual dependency management needed.

### 🚀 Key Features

* **📦 Browse and Drop & ZIP Ingestion:** Easily browse or drop any project folder or raw ZIP archive straight into the application.
* **⚡ 1-Click Automated Builds:** Automatically handles missing dependencies (`node_modules`), bypasses strict peer conflicts via `--legacy-peer-deps`, and triggers production compilation.
* **🌐 Local Host & LAN Network Live Previews:** Instantly test your projects locally or preview them across other devices on your local network (such as smartphones and tablets).
* **🔀 Multi-Project Simultaneous Hosting:** Run and manage multiple web applications side-by-side on dynamic ports mapped via unique project IDs without port collision errors.
* **📋 Interactive Builds List & Context Menu:** Manage active builds with a right-click context menu to open in browser, jump to project location, copy URLs, download as ZIP, or move safely to the Windows Recycle Bin.
* **🧪 Ephemeral Temp Build Mode:** Test quick AI code snippets in an isolated temporary workspace that features automatic lifecycle cleanup on close or subsequent builds.
* **🔍 System & Node.js Environment Detection:** Automatically checks your local Node.js and npm health and offers an automated 1-click installer if missing.
* **💻 Portable Windows Utility:** Zero installation required. Run directly from the executable with full Windows High-DPI support.

---

## 🛠️ System Requirements & Prerequisites

* **OS:** Microsoft Windows 10 / Windows 11 (64-bit)
* **Runtime:** Node.js (v18.x or higher) installed on your system.
  * **Flash npmBuilder v1.02:** Includes an environment health checker under the **Requirements** tab to detect and download Node.js automatically.
  * **FlashX npmBuilder v1.6.0:** Checks Node.js on startup and before builds, alerts right in the WebUI if missing, and streams automated 1-click `.msi` downloading from nodejs.org in a bottom-right progress widget.

---

## 🚀 Getting Started

### For FlashX npmBuilder (v1.6.0 Setup Edition):
1. Download `FlashX_npmBuilder_Setup_v1.6.0.exe` from the Releases section.
2. Run the installer, accept the license terms, and select your preferred shortcut and autostart preferences.
3. Launch **FlashX npmBuilder** from your Desktop or Start Menu.
4. The web dashboard will automatically open in your default browser at `http://localhost:4466`.
5. Drag and drop any React, Vite, or Next.js ZIP file or folder to build, preview, or deploy!
6. Scan the QR code with your mobile phone to preview your app on the same Wi-Fi instantly.

### For Flash npmBuilder (v1.02 Portable Edition):
1. Download `Flash-npmBuilder-v1.02.exe` from the Releases section.
2. Launch the application (no setup wizard required).
3. On the **Main** or **Temp Build** tab, browse and drop your AI-generated project ZIP archive or folder.
4. Click **Build Project** to watch the real-time console log stream.
5. Click **Open Browser** or use the provided **Local Host / LAN Network** URLs to test your app instantly!

---

## 📄 Credits & License

* **Conceived & Designed by:** Mr. Saqlain
* **Engineering Team:** [Tech Realtime](https://www.youtube.com/@TechRealtime) & SaQuiz Perks
* **Official YouTube Channel:** [Tech Realtime](https://www.google.com/search?q=https://www.youtube.com/%40TechRealtime)
* **License:** Distributed under the **MIT Open Source License**.
