using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Runtime.InteropServices;

namespace FlashXManager
{
    static class Program
    {
        private static Mutex singleMutex;

        [DllImport("shcore.dll")]
        private static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll", EntryPoint = "FindWindowW", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [STAThread]
        static void Main(string[] args)
        {
            try { SetProcessDpiAwareness(1); }
            catch { try { SetProcessDPIAware(); } catch { } }

            bool createdNew;
            singleMutex = new Mutex(true, "Local\\FlashX_Manager_SingleInstance_Mutex", out createdNew);
            if (!createdNew)
            {
                IntPtr existingHwnd = FindWindow(null, "FlashX npmBuilder Manager");
                if (existingHwnd != IntPtr.Zero)
                {
                    ShowWindow(existingHwnd, 9); // SW_RESTORE
                    SetForegroundWindow(existingHwnd);
                }
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainWindow());
        }
    }

    public class MainWindow : Form
    {
        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);

        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;
        private const int CS_DROPSHADOW = 0x00020000;

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ClassStyle |= CS_DROPSHADOW;
                return cp;
            }
        }

        // Configuration state
        private int portA = 4466;
        private int portB = 4477;
        private string lanIp = "127.0.0.1";
        private bool hideToTray = true;
        private bool startWithWindows = false;

        private string localNodeVersion = null;
        private string latestNodeVersion = null;
        private bool isNodeInstalled = false;
        private bool isDownloadingNode = false;

        private bool isLogsOpen = false;
        private string appDataRoot;
        private string settingsFilePath;
        private string sessionFilePath;
        private string logFilePath;
        private string nodeCacheFilePath;

        // UI Controls
        private Panel headerPanel;
        private Panel leftMainPanel;
        private Panel rightLogsPanel;
        private Panel footerPanel;

        private Label lblActivePorts;
        private Label lblLocalIp;
        private Label lblNodeInstalled;
        private Panel nodeAlertBanner;
        private Label lblNodeBannerText;
        private ModernButton btnUpdateNode;
        private ModernButton btnRefreshNode;
        private ProgressBar prgNodeDownload;
        private CheckBox chkHideToTray;
        private CheckBox chkStartWithWindows;

        private ModernButton btnOpenDashboard;
        private ModernButton btnViewLogs;
        private ModernButton btnKillNode;

        private RichTextBox rtbLogs;
        private System.Windows.Forms.Timer logFileTimer;
        private long lastLogPosition = 0;

        private Label lblStatusOnline;
        private Label lblStatusSep;
        private Label lblStatusToast;
        private System.Windows.Forms.Timer toastTimer;

        public MainWindow()
        {
            this.Text = "FlashX npmBuilder Manager";
            this.FormBorderStyle = FormBorderStyle.None;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.Size = new Size(500, 485);
            this.MinimumSize = new Size(500, 485);
            this.BackColor = Color.FromArgb(243, 243, 243);
            this.DoubleBuffered = true;

            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true);

            InitPaths();
            LoadSession();
            LoadSettings();
            LoadNodeCache();

            BuildUI();

            this.Load += (s, e) =>
            {
                CheckNodeVersion(fast: true);
                StartLogMonitoring();
            };
        }

        private void InitPaths()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            appDataRoot = Path.Combine(localAppData, "FlashNodeWeb");
            settingsFilePath = Path.Combine(appDataRoot, "Configurations", "settings.json");
            sessionFilePath = Path.Combine(appDataRoot, "Configurations", "session.json");
            logFilePath = Path.Combine(appDataRoot, "Logs", "flashx_npmbuilder.log");
            nodeCacheFilePath = Path.Combine(appDataRoot, "Configurations", "node_cache.json");
        }

        private void LoadSession()
        {
            try
            {
                if (File.Exists(sessionFilePath))
                {
                    string json = File.ReadAllText(sessionFilePath);
                    Match ma = Regex.Match(json, "\"port_a\"\\s*:\\s*(\\d+)");
                    if (ma.Success) int.TryParse(ma.Groups[1].Value, out portA);

                    Match mb = Regex.Match(json, "\"port_b\"\\s*:\\s*(\\d+)");
                    if (mb.Success) int.TryParse(mb.Groups[1].Value, out portB);

                    Match mip = Regex.Match(json, "\"lan_ip\"\\s*:\\s*\"([^\"]+)\"");
                    if (mip.Success) lanIp = mip.Groups[1].Value;
                }
            }
            catch { }
        }

        private void LoadSettings()
        {
            try
            {
                if (File.Exists(settingsFilePath))
                {
                    string json = File.ReadAllText(settingsFilePath);
                    Match mt = Regex.Match(json, "\"hide_to_tray\"\\s*:\\s*(true|false)");
                    if (mt.Success) hideToTray = mt.Groups[1].Value.ToLower() == "true";

                    Match ms = Regex.Match(json, "\"start_with_windows\"\\s*:\\s*(true|false)");
                    if (ms.Success) startWithWindows = ms.Groups[1].Value.ToLower() == "true";
                }

                using (RegistryKey key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run", false))
                {
                    if (key != null)
                    {
                        object val = key.GetValue("FlashX npmBuilder");
                        startWithWindows = (val != null);
                    }
                }
            }
            catch { }
        }

        private void LoadNodeCache()
        {
            try
            {
                if (File.Exists(nodeCacheFilePath))
                {
                    string json = File.ReadAllText(nodeCacheFilePath);
                    Match ml = Regex.Match(json, "\"local_version\"\\s*:\\s*\"([^\"]+)\"");
                    if (ml.Success) localNodeVersion = ml.Groups[1].Value;

                    Match mr = Regex.Match(json, "\"latest_version\"\\s*:\\s*\"([^\"]+)\"");
                    if (mr.Success) latestNodeVersion = mr.Groups[1].Value;

                    isNodeInstalled = !string.IsNullOrEmpty(localNodeVersion) && localNodeVersion.StartsWith("v");
                }
            }
            catch { }
        }

        private void SaveNodeCache()
        {
            try
            {
                string dir = Path.GetDirectoryName(nodeCacheFilePath);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);

                string json = string.Format("{{\n  \"local_version\": \"{0}\",\n  \"latest_version\": \"{1}\"\n}}",
                    localNodeVersion ?? "", latestNodeVersion ?? "");
                File.WriteAllText(nodeCacheFilePath, json);
            }
            catch { }
        }

        private void SaveSetting(string key, bool value)
        {
            try
            {
                string dir = Path.GetDirectoryName(settingsFilePath);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);

                string json = "{}";
                if (File.Exists(settingsFilePath)) json = File.ReadAllText(settingsFilePath);

                string pattern = "\"" + key + "\"\\s*:\\s*(true|false)";
                string rep = "\"" + key + "\": " + (value ? "true" : "false");
                if (Regex.IsMatch(json, pattern))
                {
                    json = Regex.Replace(json, pattern, rep);
                }
                else
                {
                    json = json.TrimEnd('}', ' ', '\r', '\n');
                    if (json.Length > 2) json += ",\n  " + rep + "\n}";
                    else json = "{\n  " + rep + "\n}";
                }
                File.WriteAllText(settingsFilePath, json);
            }
            catch { }
        }

        private void SetAutostartRegistry(bool enable)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run", true))
                {
                    if (key != null)
                    {
                        if (enable)
                        {
                            string exePath = Application.ExecutablePath;
                            key.SetValue("FlashX npmBuilder", "\"" + exePath + "\"");
                        }
                        else
                        {
                            key.DeleteValue("FlashX npmBuilder", false);
                        }
                    }
                }
            }
            catch { }
        }

        private void BuildUI()
        {
            // 1. Header (Title bar)
            headerPanel = new Panel()
            {
                Dock = DockStyle.Top,
                Height = 36,
                BackColor = Color.FromArgb(243, 243, 243)
            };
            headerPanel.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                {
                    e.Graphics.DrawLine(p, 0, headerPanel.Height - 1, headerPanel.Width, headerPanel.Height - 1);
                }
            };
            headerPanel.MouseDown += (s, e) =>
            {
                if (e.Button == MouseButtons.Left)
                {
                    ReleaseCapture();
                    SendMessage(this.Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
                }
            };

            // Lightning Bolt icon + Title
            Label lblIcon = new Label()
            {
                Text = "⚡",
                Font = new Font("Segoe UI", 11, FontStyle.Bold),
                ForeColor = Color.FromArgb(245, 158, 11),
                AutoSize = true,
                Location = new Point(12, 7)
            };
            lblIcon.MouseDown += (s, e) => { ReleaseCapture(); SendMessage(this.Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero); };

            Label lblTitle = new Label()
            {
                Text = "FlashX npmBuilder Manager",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59),
                AutoSize = true,
                Location = new Point(34, 9)
            };
            lblTitle.MouseDown += (s, e) => { ReleaseCapture(); SendMessage(this.Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero); };

            Label lblVer = new Label()
            {
                Text = "v1.1",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                AutoSize = true,
                Location = new Point(220, 10)
            };
            lblVer.MouseDown += (s, e) => { ReleaseCapture(); SendMessage(this.Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero); };

            // Window Controls (Minimize & Close)
            Button btnMin = new Button()
            {
                Text = "—",
                Font = new Font("Segoe UI", 9, FontStyle.Regular),
                FlatStyle = FlatStyle.Flat,
                Size = new Size(40, 35),
                Location = new Point(this.Width - 80, 0),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                ForeColor = Color.FromArgb(71, 85, 105),
                BackColor = Color.Transparent,
                Cursor = Cursors.Hand
            };
            btnMin.FlatAppearance.BorderSize = 0;
            btnMin.FlatAppearance.MouseOverBackColor = Color.FromArgb(226, 232, 240);
            btnMin.Click += (s, e) => this.WindowState = FormWindowState.Minimized;

            Button btnClose = new Button()
            {
                Text = "✕",
                Font = new Font("Segoe UI", 9, FontStyle.Regular),
                FlatStyle = FlatStyle.Flat,
                Size = new Size(40, 35),
                Location = new Point(this.Width - 40, 0),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                ForeColor = Color.FromArgb(71, 85, 105),
                BackColor = Color.Transparent,
                Cursor = Cursors.Hand
            };
            btnClose.FlatAppearance.BorderSize = 0;
            btnClose.FlatAppearance.MouseOverBackColor = Color.FromArgb(220, 38, 38);
            btnClose.MouseEnter += (s, e) => btnClose.ForeColor = Color.White;
            btnClose.MouseLeave += (s, e) => btnClose.ForeColor = Color.FromArgb(71, 85, 105);
            btnClose.Click += (s, e) => this.Close();

            headerPanel.Controls.Add(lblIcon);
            headerPanel.Controls.Add(lblTitle);
            headerPanel.Controls.Add(lblVer);
            headerPanel.Controls.Add(btnMin);
            headerPanel.Controls.Add(btnClose);
            this.Controls.Add(headerPanel);

            // 2. Footer (Status Bar)
            footerPanel = new Panel()
            {
                Dock = DockStyle.Bottom,
                Height = 28,
                BackColor = Color.FromArgb(243, 243, 243)
            };
            footerPanel.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                {
                    e.Graphics.DrawLine(p, 0, 0, footerPanel.Width, 0);
                }
            };

            lblStatusOnline = new Label()
            {
                Text = "● Online",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(5, 150, 105),
                AutoSize = true,
                Location = new Point(14, 6)
            };

            lblStatusSep = new Label()
            {
                Text = "|",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(203, 213, 225),
                AutoSize = true,
                Location = new Point(80, 5),
                Visible = false
            };

            lblStatusToast = new Label()
            {
                Text = "",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(37, 99, 235),
                AutoSize = true,
                Location = new Point(95, 6),
                Visible = false
            };

            toastTimer = new System.Windows.Forms.Timer() { Interval = 3000 };
            toastTimer.Tick += (s, e) =>
            {
                lblStatusToast.Visible = false;
                lblStatusSep.Visible = false;
                toastTimer.Stop();
            };

            footerPanel.Controls.Add(lblStatusOnline);
            footerPanel.Controls.Add(lblStatusSep);
            footerPanel.Controls.Add(lblStatusToast);
            this.Controls.Add(footerPanel);

            // 3. Right Logs Panel (Side Drawer, 400px width)
            rightLogsPanel = new Panel()
            {
                Dock = DockStyle.Right,
                Width = 400,
                BackColor = Color.FromArgb(15, 23, 42),
                Visible = false
            };

            // Terminal Header
            Panel logsHeader = new Panel()
            {
                Dock = DockStyle.Top,
                Height = 36,
                BackColor = Color.FromArgb(30, 41, 59)
            };
            Label lblLogsTitle = new Label()
            {
                Text = "💻 Live Console & Logs",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(248, 250, 252),
                AutoSize = true,
                Location = new Point(10, 9)
            };

            Button btnClearLogs = new Button()
            {
                Text = "Clear",
                Font = new Font("Segoe UI", 7.5f, FontStyle.Regular),
                Size = new Size(46, 22),
                Location = new Point(255, 7),
                FlatStyle = FlatStyle.Flat,
                ForeColor = Color.FromArgb(203, 213, 225),
                BackColor = Color.FromArgb(51, 65, 85),
                Cursor = Cursors.Hand
            };
            btnClearLogs.FlatAppearance.BorderSize = 0;
            btnClearLogs.Click += (s, e) => { rtbLogs.Clear(); ShowToast("Console cleared"); };

            Button btnOpenLogFile = new Button()
            {
                Text = "File ↗",
                Font = new Font("Segoe UI", 7.5f, FontStyle.Regular),
                Size = new Size(50, 22),
                Location = new Point(306, 7),
                FlatStyle = FlatStyle.Flat,
                ForeColor = Color.FromArgb(203, 213, 225),
                BackColor = Color.FromArgb(51, 65, 85),
                Cursor = Cursors.Hand
            };
            btnOpenLogFile.FlatAppearance.BorderSize = 0;
            btnOpenLogFile.Click += (s, e) =>
            {
                if (File.Exists(logFilePath))
                {
                    Process.Start(logFilePath);
                    ShowToast("Opening log file...");
                }
                else ShowToast("Log file not created yet");
            };

            Button btnCloseLogs = new Button()
            {
                Text = "✕",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Size = new Size(30, 22),
                Location = new Point(362, 7),
                FlatStyle = FlatStyle.Flat,
                ForeColor = Color.FromArgb(148, 163, 184),
                BackColor = Color.Transparent,
                Cursor = Cursors.Hand
            };
            btnCloseLogs.FlatAppearance.BorderSize = 0;
            btnCloseLogs.Click += (s, e) => ToggleSideLogs(false);

            logsHeader.Controls.Add(lblLogsTitle);
            logsHeader.Controls.Add(btnClearLogs);
            logsHeader.Controls.Add(btnOpenLogFile);
            logsHeader.Controls.Add(btnCloseLogs);
            rightLogsPanel.Controls.Add(logsHeader);

            rtbLogs = new RichTextBox()
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(15, 23, 42),
                ForeColor = Color.FromArgb(226, 232, 240),
                Font = new Font("Consolas", 8.5f, FontStyle.Regular),
                BorderStyle = BorderStyle.None,
                ReadOnly = true
            };
            rightLogsPanel.Controls.Add(rtbLogs);
            this.Controls.Add(rightLogsPanel);

            // 4. Left Main Content Panel (500px base width)
            leftMainPanel = new Panel()
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(249, 249, 249),
                Padding = new Padding(16, 10, 16, 10)
            };
            this.Controls.Add(leftMainPanel);

            // Card 1: Service Status
            ModernCard cardStatus = new ModernCard()
            {
                Location = new Point(16, 10),
                Size = new Size(468, 72),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };

            Label lblStatusHeader = new Label()
            {
                Text = "⚡ Service Status",
                Font = new Font("Segoe UI", 9, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                AutoSize = true,
                Location = new Point(12, 8)
            };

            Label badgeOnline = new Label()
            {
                Text = "✓ Service Online",
                Font = new Font("Segoe UI", 8, FontStyle.Bold),
                ForeColor = Color.FromArgb(4, 120, 87),
                BackColor = Color.FromArgb(236, 253, 245),
                Padding = new Padding(5, 2, 5, 2),
                AutoSize = true,
                Location = new Point(360, 6),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };

            Label lblPortsTitle = new Label()
            {
                Text = "Active Ports:",
                Font = new Font("Segoe UI", 8, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                AutoSize = true,
                Location = new Point(12, 32)
            };

            lblActivePorts = new Label()
            {
                Text = portA + ", " + portB,
                Font = new Font("Consolas", 9, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                AutoSize = true,
                Location = new Point(12, 48)
            };

            Label lblIpTitle = new Label()
            {
                Text = "Local Network:",
                Font = new Font("Segoe UI", 8, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                AutoSize = true,
                Location = new Point(240, 32)
            };

            lblLocalIp = new Label()
            {
                Text = lanIp,
                Font = new Font("Consolas", 9, FontStyle.Bold),
                ForeColor = Color.FromArgb(37, 99, 235),
                AutoSize = true,
                Cursor = Cursors.Hand,
                Location = new Point(240, 48)
            };
            lblLocalIp.Click += (s, e) =>
            {
                Clipboard.SetText(lblLocalIp.Text);
                ShowToast("IP copied to clipboard!");
            };

            cardStatus.Controls.Add(lblStatusHeader);
            cardStatus.Controls.Add(badgeOnline);
            cardStatus.Controls.Add(lblPortsTitle);
            cardStatus.Controls.Add(lblActivePorts);
            cardStatus.Controls.Add(lblIpTitle);
            cardStatus.Controls.Add(lblLocalIp);
            leftMainPanel.Controls.Add(cardStatus);

            // Card 2: Node.js Runtime & Auto-Updater
            ModernCard cardNode = new ModernCard()
            {
                Location = new Point(16, 88),
                Size = new Size(468, 122),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };

            Label lblNodeHeader = new Label()
            {
                Text = "⚙ Node.js Runtime & Auto-Updater",
                Font = new Font("Segoe UI", 9, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                AutoSize = true,
                Location = new Point(12, 8)
            };

            lblNodeInstalled = new Label()
            {
                Text = isNodeInstalled ? localNodeVersion : "Checking...",
                Font = new Font("Consolas", 8, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                BackColor = Color.FromArgb(248, 250, 252),
                Padding = new Padding(4, 1, 4, 1),
                AutoSize = true,
                Location = new Point(390, 6),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };

            // Alert banner
            nodeAlertBanner = new Panel()
            {
                Location = new Point(12, 30),
                Size = new Size(444, 38),
                BackColor = Color.FromArgb(236, 253, 245),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            lblNodeBannerText = new Label()
            {
                Text = isNodeInstalled ? ("Node.js " + localNodeVersion + " is installed and ready.") : "Detecting Node.js runtime environment...",
                Font = new Font("Segoe UI", 8.2f, FontStyle.Regular),
                ForeColor = isNodeInstalled ? Color.FromArgb(4, 120, 87) : Color.FromArgb(100, 116, 139),
                AutoSize = false,
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleLeft,
                Padding = new Padding(8, 0, 8, 0)
            };
            nodeAlertBanner.Controls.Add(lblNodeBannerText);

            // Progress Bar
            prgNodeDownload = new ProgressBar()
            {
                Location = new Point(12, 40),
                Size = new Size(444, 8),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                Visible = false
            };

            // Buttons
            btnUpdateNode = new ModernButton()
            {
                Text = "Update Node.js",
                Location = new Point(12, 76),
                Size = new Size(150, 32),
                NormalColor = Color.FromArgb(0, 95, 184),
                HoverColor = Color.FromArgb(0, 82, 163),
                TextColor = Color.White,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                Visible = false
            };
            btnUpdateNode.Click += (s, e) => StartNodeDownload();

            btnRefreshNode = new ModernButton()
            {
                Text = "🔄 Refresh Status",
                Location = new Point(170, 76),
                Size = new Size(125, 32),
                NormalColor = Color.White,
                HoverColor = Color.FromArgb(248, 250, 252),
                BorderColor = Color.FromArgb(203, 213, 225),
                TextColor = Color.FromArgb(51, 65, 85),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Cursor = Cursors.Hand
            };
            btnRefreshNode.Click += (s, e) => CheckNodeVersion(fast: false);

            cardNode.Controls.Add(lblNodeHeader);
            cardNode.Controls.Add(lblNodeInstalled);
            cardNode.Controls.Add(nodeAlertBanner);
            cardNode.Controls.Add(prgNodeDownload);
            cardNode.Controls.Add(btnUpdateNode);
            cardNode.Controls.Add(btnRefreshNode);
            leftMainPanel.Controls.Add(cardNode);

            // Card 3: Integration & Preferences
            ModernCard cardPrefs = new ModernCard()
            {
                Location = new Point(16, 216),
                Size = new Size(468, 76),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };

            Label lblPrefsHeader = new Label()
            {
                Text = "🎛 Integration & Preferences",
                Font = new Font("Segoe UI", 9, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                AutoSize = true,
                Location = new Point(12, 8)
            };

            chkHideToTray = new CheckBox()
            {
                Text = "Hide to System Tray instead of closing",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(51, 65, 85),
                Checked = hideToTray,
                AutoSize = true,
                Location = new Point(14, 28),
                Cursor = Cursors.Hand
            };
            chkHideToTray.CheckedChanged += (s, e) =>
            {
                hideToTray = chkHideToTray.Checked;
                SaveSetting("hide_to_tray", hideToTray);
                ShowToast("Preference saved");
            };

            chkStartWithWindows = new CheckBox()
            {
                Text = "Start FlashX automatically with Windows",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(51, 65, 85),
                Checked = startWithWindows,
                AutoSize = true,
                Location = new Point(14, 50),
                Cursor = Cursors.Hand
            };
            chkStartWithWindows.CheckedChanged += (s, e) =>
            {
                startWithWindows = chkStartWithWindows.Checked;
                SaveSetting("start_with_windows", startWithWindows);
                SetAutostartRegistry(startWithWindows);
                ShowToast("Autostart setting updated");
            };

            cardPrefs.Controls.Add(lblPrefsHeader);
            cardPrefs.Controls.Add(chkHideToTray);
            cardPrefs.Controls.Add(chkStartWithWindows);
            leftMainPanel.Controls.Add(cardPrefs);

            // Primary CTA: Open Web Dashboard
            btnOpenDashboard = new ModernButton()
            {
                Text = "🌐  Open Web Dashboard  ↗",
                Location = new Point(16, 300),
                Size = new Size(468, 38),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                NormalColor = Color.FromArgb(15, 23, 42),
                HoverColor = Color.FromArgb(0, 0, 0),
                TextColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            btnOpenDashboard.Click += (s, e) =>
            {
                try
                {
                    Process.Start("http://localhost:" + portA + "/");
                    ShowToast("Opening dashboard...");
                }
                catch { }
            };
            leftMainPanel.Controls.Add(btnOpenDashboard);

            // Secondary Action Buttons Row
            btnViewLogs = new ModernButton()
            {
                Text = "📄 View Logs",
                Location = new Point(16, 346),
                Size = new Size(230, 34),
                NormalColor = Color.White,
                HoverColor = Color.FromArgb(248, 250, 252),
                BorderColor = Color.FromArgb(203, 213, 225),
                TextColor = Color.FromArgb(51, 65, 85),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Cursor = Cursors.Hand
            };
            btnViewLogs.Click += (s, e) => ToggleSideLogs(!isLogsOpen);
            leftMainPanel.Controls.Add(btnViewLogs);

            btnKillNode = new ModernButton()
            {
                Text = "⛔ Kill Node Processes",
                Location = new Point(254, 346),
                Size = new Size(230, 34),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                NormalColor = Color.White,
                HoverColor = Color.FromArgb(254, 242, 242),
                BorderColor = Color.FromArgb(254, 202, 202),
                TextColor = Color.FromArgb(220, 38, 38),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            btnKillNode.Click += (s, e) => KillNodeProcesses();
            leftMainPanel.Controls.Add(btnKillNode);
        }

        private void ToggleSideLogs(bool open)
        {
            isLogsOpen = open;
            if (isLogsOpen)
            {
                this.Width = 900;
                rightLogsPanel.Visible = true;
                btnViewLogs.Text = "📄 Hide Logs";
                ShowToast("Logs panel expanded");
            }
            else
            {
                rightLogsPanel.Visible = false;
                this.Width = 500;
                btnViewLogs.Text = "📄 View Logs";
                ShowToast("Logs panel collapsed");
            }

            Screen screen = Screen.FromControl(this);
            if (this.Right > screen.WorkingArea.Right)
            {
                this.Left = Math.Max(screen.WorkingArea.Left + 10, screen.WorkingArea.Right - this.Width - 20);
            }
        }

        private void ShowToast(string message)
        {
            lblStatusToast.Text = message;
            lblStatusToast.Visible = true;
            lblStatusSep.Visible = true;
            toastTimer.Stop();
            toastTimer.Start();
        }

        private void KillNodeProcesses()
        {
            int killed = 0;
            try
            {
                Process[] procs = Process.GetProcessesByName("node");
                foreach (Process p in procs)
                {
                    try
                    {
                        p.Kill();
                        killed++;
                    }
                    catch { }
                }
            }
            catch { }
            ShowToast("Killed " + killed + " Node process(es)!");
            AppendLog("[" + DateTime.Now.ToLongTimeString() + "] Emergency kill executed. Terminated " + killed + " process(es).");
        }

        private void CheckNodeVersion(bool fast)
        {
            ThreadPool.QueueUserWorkItem((state) =>
            {
                string localV = localNodeVersion;
                if (!fast || string.IsNullOrEmpty(localV))
                {
                    try
                    {
                        ProcessStartInfo psi = new ProcessStartInfo("node", "--version")
                        {
                            RedirectStandardOutput = true,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        using (Process p = Process.Start(psi))
                        {
                            p.WaitForExit(3000);
                            string outV = p.StandardOutput.ReadToEnd().Trim();
                            if (outV.StartsWith("v")) localV = outV;
                        }
                    }
                    catch { }
                }

                this.BeginInvoke((MethodInvoker)delegate
                {
                    localNodeVersion = localV;
                    isNodeInstalled = !string.IsNullOrEmpty(localV) && localV.StartsWith("v");
                    lblNodeInstalled.Text = isNodeInstalled ? localNodeVersion : "Not Detected";

                    if (!isNodeInstalled)
                    {
                        nodeAlertBanner.BackColor = Color.FromArgb(254, 242, 242);
                        lblNodeBannerText.ForeColor = Color.FromArgb(185, 28, 28);
                        lblNodeBannerText.Text = "Node.js is not installed. Required to bundle and host apps.";
                        btnUpdateNode.Visible = true;
                        btnUpdateNode.Text = "Download Node.js";
                    }
                    else
                    {
                        nodeAlertBanner.BackColor = Color.FromArgb(236, 253, 245);
                        lblNodeBannerText.ForeColor = Color.FromArgb(4, 120, 87);
                        lblNodeBannerText.Text = "Node.js " + localNodeVersion + " is installed and ready.";
                        btnUpdateNode.Visible = false;
                    }
                });

                // Fetch latest version from nodejs.org in background
                if (!fast || latestNodeVersion == null)
                {
                    try
                    {
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://nodejs.org/dist/index.json");
                        req.UserAgent = "FlashX/1.1";
                        req.Timeout = 5000;
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
                        {
                            string json = sr.ReadToEnd();
                            Match m = Regex.Match(json, "\"version\"\\s*:\\s*\"(v[0-9]+\\.[0-9]+\\.[0-9]+)\"");
                            if (m.Success)
                            {
                                latestNodeVersion = m.Groups[1].Value;
                                SaveNodeCache();

                                this.BeginInvoke((MethodInvoker)delegate
                                {
                                    if (isNodeInstalled && !string.IsNullOrEmpty(latestNodeVersion))
                                    {
                                        if (string.Compare(latestNodeVersion, localNodeVersion, StringComparison.OrdinalIgnoreCase) > 0)
                                        {
                                            nodeAlertBanner.BackColor = Color.FromArgb(254, 243, 199);
                                            lblNodeBannerText.ForeColor = Color.FromArgb(146, 64, 14);
                                            lblNodeBannerText.Text = "Node.js " + localNodeVersion + " installed. Update available (" + latestNodeVersion + ")";
                                            btnUpdateNode.Visible = true;
                                            btnUpdateNode.Text = "Update to " + latestNodeVersion;
                                        }
                                        else
                                        {
                                            nodeAlertBanner.BackColor = Color.FromArgb(236, 253, 245);
                                            lblNodeBannerText.ForeColor = Color.FromArgb(4, 120, 87);
                                            lblNodeBannerText.Text = "Node.js " + localNodeVersion + " is up to date! Running latest release.";
                                            btnUpdateNode.Visible = false;
                                        }
                                    }
                                });
                            }
                        }
                    }
                    catch { }
                }
            });
        }

        private void StartNodeDownload()
        {
            if (isDownloadingNode) return;
            isDownloadingNode = true;

            string ver = latestNodeVersion ?? "v22.14.0";
            if (!ver.StartsWith("v")) ver = "v" + ver;
            string url = "https://nodejs.org/dist/" + ver + "/node-" + ver + "-x64.msi";
            string tempMsi = Path.Combine(Path.GetTempPath(), "node-" + ver + "-x64.msi");

            nodeAlertBanner.Visible = false;
            prgNodeDownload.Visible = true;
            prgNodeDownload.Value = 0;
            btnUpdateNode.Enabled = false;
            ShowToast("Downloading Node.js installer...");

            WebClient wc = new WebClient();
            wc.DownloadProgressChanged += (s, e) =>
            {
                prgNodeDownload.Value = e.ProgressPercentage;
            };
            wc.DownloadFileCompleted += (s, e) =>
            {
                isDownloadingNode = false;
                prgNodeDownload.Visible = false;
                nodeAlertBanner.Visible = true;
                btnUpdateNode.Enabled = true;

                if (e.Error == null)
                {
                    ShowToast("Installer downloaded! Launching...");
                    AppendLog("[" + DateTime.Now.ToLongTimeString() + "] Node.js installer downloaded. Launching MSI setup...");
                    try { Process.Start(tempMsi); } catch { }
                }
                else
                {
                    ShowToast("Download error: " + e.Error.Message);
                }
            };
            wc.DownloadFileAsync(new Uri(url), tempMsi);
        }

        private void StartLogMonitoring()
        {
            AppendLog("[" + DateTime.Now.ToLongTimeString() + "] Initializing FlashX Core Engine...");
            AppendLog("[" + DateTime.Now.ToLongTimeString() + "] Service listening on ports " + portA + ", " + portB);
            AppendLog("[" + DateTime.Now.ToLongTimeString() + "] Local network binding established at " + lanIp);

            logFileTimer = new System.Windows.Forms.Timer() { Interval = 1000 };
            logFileTimer.Tick += (s, e) => ReadNewLogLines();
            logFileTimer.Start();
        }

        private void ReadNewLogLines()
        {
            try
            {
                if (File.Exists(logFilePath))
                {
                    using (FileStream fs = new FileStream(logFilePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        if (fs.Length > lastLogPosition)
                        {
                            fs.Seek(lastLogPosition, SeekOrigin.Begin);
                            using (StreamReader sr = new StreamReader(fs, Encoding.UTF8))
                            {
                                string newContent = sr.ReadToEnd();
                                lastLogPosition = fs.Position;
                                if (!string.IsNullOrEmpty(newContent))
                                {
                                    AppendLog(newContent.TrimEnd());
                                }
                            }
                        }
                    }
                }
            }
            catch { }
        }

        private void AppendLog(string text)
        {
            if (rtbLogs.InvokeRequired)
            {
                rtbLogs.BeginInvoke((MethodInvoker)delegate { AppendLog(text); });
                return;
            }
            rtbLogs.AppendText(text + "\n");
            rtbLogs.SelectionStart = rtbLogs.Text.Length;
            rtbLogs.ScrollToCaret();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (Pen p = new Pen(Color.FromArgb(203, 213, 225), 1))
            {
                e.Graphics.DrawRectangle(p, 0, 0, this.Width - 1, this.Height - 1);
            }
        }
    }

    // Modern Rounded Card Control
    public class ModernCard : Panel
    {
        public ModernCard()
        {
            this.BackColor = Color.White;
            this.DoubleBuffered = true;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            using (GraphicsPath path = GetRoundedRect(rect, 6))
            {
                using (SolidBrush brush = new SolidBrush(Color.White))
                {
                    e.Graphics.FillPath(brush, path);
                }
                using (Pen pen = new Pen(Color.FromArgb(226, 232, 240), 1))
                {
                    e.Graphics.DrawPath(pen, path);
                }
            }
        }

        private GraphicsPath GetRoundedRect(Rectangle bounds, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int diameter = radius * 2;
            path.AddArc(bounds.X, bounds.Y, diameter, diameter, 180, 90);
            path.AddArc(bounds.Right - diameter, bounds.Y, diameter, diameter, 270, 90);
            path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    // Modern Custom Button with Hover State & Smooth Styling
    public class ModernButton : Button
    {
        public Color NormalColor { get; set; }
        public Color HoverColor { get; set; }
        public Color BorderColor { get; set; }
        public Color TextColor { get; set; }
        public int CornerRadius { get; set; }

        private bool isHovered = false;

        public ModernButton()
        {
            NormalColor = Color.White;
            HoverColor = Color.FromArgb(248, 250, 252);
            BorderColor = Color.Transparent;
            TextColor = Color.FromArgb(30, 41, 59);
            CornerRadius = 5;

            this.FlatStyle = FlatStyle.Flat;
            this.FlatAppearance.BorderSize = 0;
            this.DoubleBuffered = true;
            this.Cursor = Cursors.Hand;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            isHovered = true;
            this.Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            isHovered = false;
            this.Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);

            Color currentBg = isHovered ? HoverColor : NormalColor;
            using (GraphicsPath path = GetRoundedRect(rect, CornerRadius))
            {
                using (SolidBrush brush = new SolidBrush(currentBg))
                {
                    e.Graphics.FillPath(brush, path);
                }

                if (BorderColor != Color.Transparent)
                {
                    using (Pen pen = new Pen(BorderColor, 1))
                    {
                        e.Graphics.DrawPath(pen, path);
                    }
                }
            }

            TextRenderer.DrawText(
                e.Graphics,
                this.Text,
                this.Font,
                rect,
                TextColor,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter
            );
        }

        private GraphicsPath GetRoundedRect(Rectangle bounds, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int diameter = radius * 2;
            path.AddArc(bounds.X, bounds.Y, diameter, diameter, 180, 90);
            path.AddArc(bounds.Right - diameter, bounds.Y, diameter, diameter, 270, 90);
            path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
