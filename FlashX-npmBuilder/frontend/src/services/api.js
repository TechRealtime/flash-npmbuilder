// SkyNode Client API & Auto-Discovery Service

export const CANDIDATE_PORTS = [
  4466, 4477, 4588, 5265, 3298, 9078, 4578,
  6124, 7349, 8192, 9214, 5842, 6791, 3847, 8564, 4921
];

class SkyNodeApiService {
  constructor() {
    this.portA = null;
    this.portB = null;
    this.activePorts = [];
    this.lanIp = null;
    this.lanIps = [];
    this.sessionToken = null;
    this.isOnline = false;
    this.deviceInfo = null;
    this.subscribers = new Set();

    try {
      let sid = sessionStorage.getItem("flashx_session_id");
      if (!sid) {
        sid = "sess_" + Math.random().toString(36).substring(2, 10);
        sessionStorage.setItem("flashx_session_id", sid);
      }
      this.sessionId = sid;
    } catch {
      this.sessionId = "sess_" + Math.random().toString(36).substring(2, 10);
    }
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  }

  isExternalTarget() {
    const useExt = (localStorage.getItem("flashx_use_external_ip") || localStorage.getItem("skynode_use_external_ip")) === "true";
    const extIp = (localStorage.getItem("flashx_external_ip") || localStorage.getItem("skynode_external_ip") || "").trim();
    return useExt && !!extIp && extIp !== "localhost" && extIp !== "127.0.0.1";
  }

  notify() {
    this.subscribers.forEach((cb) =>
      cb({
        isOnline: this.isOnline,
        isExternal: this.isExternalTarget(),
        portA: this.portA,
        portB: this.portB,
        activePorts: this.activePorts,
        lanIp: this.lanIp,
        lanIps: this.lanIps,
        sessionToken: this.sessionToken,
        targetHost: this.getTargetHost(),
        deviceInfo: this.deviceInfo,
      })
    );
  }

  getTargetHost() {
    const useExt = (localStorage.getItem("flashx_use_external_ip") || localStorage.getItem("skynode_use_external_ip")) === "true";
    const extIp = (localStorage.getItem("flashx_external_ip") || localStorage.getItem("skynode_external_ip") || "").trim();
    if (useExt && extIp) {
      return extIp;
    }
    return "localhost";
  }

  setTargetHost(useExternal, externalIp) {
    localStorage.setItem("flashx_use_external_ip", useExternal ? "true" : "false");
    localStorage.setItem("skynode_use_external_ip", useExternal ? "true" : "false");
    if (externalIp !== undefined) {
      localStorage.setItem("flashx_external_ip", externalIp.trim());
      localStorage.setItem("skynode_external_ip", externalIp.trim());
    }
  }

  async probeSinglePort(port, customHost = null) {
    const host = customHost || this.getTargetHost();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);

    try {
      const res = await fetch(`http://${host}:${port}/api/probe`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        if (
          data.app === "FlashX_npmBuilder" ||
          data.app === "FlashX_Worker" ||
          data.app === "SkyNode" ||
          data.app === "SkyNode_Worker"
        ) {
          return { port, ...data };
        }
      }
    } catch {
      clearTimeout(timeout);
    }
    return null;
  }

  async autoDiscover(customHost = null) {
    const host = customHost || this.getTargetHost();
    // Scan candidate ports in parallel
    const promises = CANDIDATE_PORTS.map((p) => this.probeSinglePort(p, host));
    const results = await Promise.all(promises);
    const valid = results.filter(Boolean);

    if (valid.length > 0) {
      const info = valid[0];
      this.portA = info.port_a;
      this.portB = info.port_b;
      this.activePorts = info.active_ports || [info.port_a, info.port_b];
      this.lanIp = info.lan_ip || "127.0.0.1";
      this.lanIps = Array.isArray(info.lan_ips) && info.lan_ips.length > 0 ? info.lan_ips : [this.lanIp];
      this.sessionToken = info.session_token;
      this.deviceInfo = {
        model: info.device_model || null,
        manufacturer: info.device_manufacturer || null,
        isMobile: info.is_mobile_node || false,
      };
      this.failedProbeCount = 0;
      this.isOnline = true;
      this.notify();
      return true;
    }

    this.failedProbeCount = (this.failedProbeCount || 0) + 1;
    // Allow grace cycle so heavy CPU subprocess spikes do not flicker status
    if (this.failedProbeCount >= 2 || !this.isOnline) {
      this.isOnline = false;
      this.notify();
      return false;
    }
    return true;
  }

  getHeaders(extra = {}) {
    return {
      "X-FlashX-Auth": this.sessionToken || "",
      "X-SkyNode-Auth": this.sessionToken || "",
      "X-FlashX-Session": this.sessionId || "",
      ...extra,
    };
  }

  async checkSessionHandoff() {
    if (this.isExternalTarget()) return { needed: false };
    try {
      const res = await fetch(`${this.getBaseUrlA()}/api/session/handoff`, {
        method: "POST",
        headers: this.getHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ session_id: this.sessionId }),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback to current port if handoff route unreached
    }
    return { needed: false };
  }

  getBaseUrlA() {
    const host = this.getTargetHost();
    return `http://${host}:${this.portA || 4466}`;
  }

  getBaseUrlB() {
    const host = this.getTargetHost();
    return `http://${host}:${this.portB || 4477}`;
  }

  async allocatePort() {
    const res = await fetch(`${this.getBaseUrlA()}/api/ports/allocate`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to allocate port");
    return res.json();
  }

  async getBuilds() {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to load builds");
    return res.json();
  }

  async checkDuplicate(name) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/check_duplicate`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name }),
    });
    return res.json();
  }

  async uploadAndBuild({ file, folderPath, projectName, isTemp, overwrite, overwriteId, isStatic }) {
    // If another browser session has an active build on Port A, automatically hand off to a dedicated worker port
    const handoff = await this.checkSessionHandoff();
    if (handoff && handoff.needed && handoff.target_port) {
      this.portA = handoff.target_port;
      this.notify();
    }

    const formData = new FormData();
    if (file) formData.append("file", file);
    if (folderPath) formData.append("folder_path", folderPath);
    formData.append("project_name", projectName || "");
    formData.append("is_temp", isTemp ? "true" : "false");
    formData.append("overwrite", overwrite ? "true" : "false");
    if (overwriteId) formData.append("overwrite_id", overwriteId);
    if (isStatic) formData.append("is_static", "true");

    const res = await fetch(`${this.getBaseUrlA()}/api/builds/upload`, {
      method: "POST",
      headers: this.getHeaders(),
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Upload & build failed");
    }
    return res.json();
  }

  async cancelBuild() {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/cancel`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async renameBuild(projectId, newName) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/${projectId}/rename`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name: newName }),
    });
    return res.json();
  }

  async toggleBuildPersistence(projectId, isTemp) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/${projectId}/persistence`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ is_temp: isTemp }),
    });
    return res.json();
  }

  async openBuildLocation(projectId) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/${projectId}/open_location`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Could not open folder location");
    }
    return res.json();
  }

  async getBuildStatus(since = 0) {
    try {
      const res = await fetch(`${this.getBaseUrlA()}/api/builds/status?since=${encodeURIComponent(since)}`, {
        headers: this.getHeaders(),
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  async deleteBuild(projectId) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/${projectId}`, {
      method: "DELETE",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async deleteBatch(ids) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/delete_batch`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ ids }),
    });
    return res.json();
  }

  async undoDelete() {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/undo_delete`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async redoDelete() {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/redo_delete`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async scanUnindexed() {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/scan_unindexed`, {
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async restoreUnindexed(folders) {
    const res = await fetch(`${this.getBaseUrlA()}/api/builds/restore_unindexed`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ folders }),
    });
    return res.json();
  }

  getDownloadUrl(projectId) {
    return `${this.getBaseUrlA()}/api/builds/${projectId}/download?token=${encodeURIComponent(
      this.sessionToken || ""
    )}`;
  }

  async getMobileTelemetry() {
    try {
      const res = await fetch(`${this.getBaseUrlA()}/api/mobile/telemetry`, {
        headers: this.getHeaders(),
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  async getSettings() {
    const res = await fetch(`${this.getBaseUrlA()}/api/settings`, {
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async saveSettings(settings) {
    const res = await fetch(`${this.getBaseUrlA()}/api/settings`, {
      method: "POST",
      headers: this.getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(settings),
    });
    return res.json();
  }

  async emergencyKill() {
    const res = await fetch(`${this.getBaseUrlA()}/api/emergency_kill`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async getCacheStats() {
    try {
      const res = await fetch(`${this.getBaseUrlA()}/api/cache/stats`, {
        headers: this.getHeaders(),
      });
      if (res.ok) return await res.json();
    } catch {}
    return { cache_size_bytes: 0, cache_size_readable: "0 KB", cached_projects_count: 0 };
  }

  async clearCache() {
    const res = await fetch(`${this.getBaseUrlA()}/api/cache/clear`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    return res.json();
  }

  async getNodejsStatus() {
    const res = await fetch(`${this.getBaseUrlA()}/api/nodejs/status`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to get Node.js status");
    return res.json();
  }

  async checkNodejsUpdate() {
    const res = await fetch(`${this.getBaseUrlA()}/api/nodejs/check_update`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to check Node.js update");
    return res.json();
  }

  async installNodejsUpdate() {
    const res = await fetch(`${this.getBaseUrlA()}/api/nodejs/install_update`, {
      method: "POST",
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to start Node.js update");
    return res.json();
  }

  // Cloudflare API (Uses Port B)
  async getCFStatus() {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/status`);
    return res.json();
  }

  async loginWithCF(mode = "device") {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    return res.json();
  }

  async cancelCFLogin() {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/login/cancel`, {
      method: "POST",
    });
    return res.json();
  }

  async setCFToken(apiToken, accountId = "") {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_token: apiToken, account_id: accountId }),
    });
    return res.json();
  }

  async logoutCF() {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/logout`, {
      method: "POST",
    });
    return res.json();
  }

  async getCFProjects() {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/projects`);
    return res.json();
  }

  async deployToCF(projectId, projectName, branch = "production") {
    const res = await fetch(`${this.getBaseUrlB()}/api/cf/deploy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectId,
        project_name: projectName,
        branch,
      }),
    });
    return res.json();
  }

  getBuildLogsWsUrl() {
    if (!this.portA || !this.sessionToken) return null;
    const host = this.getTargetHost();
    return `ws://${host}:${this.portA}/ws/build-logs?token=${encodeURIComponent(this.sessionToken)}`;
  }

  getShellWsUrl() {
    if (!this.portB || !this.sessionToken) return null;
    const host = this.getTargetHost();
    return `ws://${host}:${this.portB}/ws/shell?token=${encodeURIComponent(this.sessionToken)}`;
  }

  createBuildLogsWebSocket() {
    const url = this.getBuildLogsWsUrl();
    return url ? new WebSocket(url) : null;
  }

  createShellWebSocket() {
    const url = this.getShellWsUrl();
    return url ? new WebSocket(url) : null;
  }
}

export const api = new SkyNodeApiService();
export default api;
