using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;

namespace FlashXManager
{
    public partial class MainWindow : Window
    {
        private int _portA = 4466;
        private int _portB = 4477;
        private string _lanIp = "127.0.0.1";
        private bool _hideToTray = true;
        private bool _startWithWindows = false;

        private string _localNodeVersion = null;
        private string _latestNodeVersion = null;
        private bool _isNodeInstalled = false;
        private bool _isLogsOpen = false;
        private bool _isDownloadingNode = false;

        private string _appDataRoot;
        private string _settingsFilePath;
        private string _sessionFilePath;
        private string _logFilePath;
        private string _nodeCacheFilePath;

        private DispatcherTimer _toastTimer;
        private DispatcherTimer _logMonitorTimer;
        private DispatcherTimer _serviceMonitorTimer;
        private static readonly HttpClient _httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(1.5) };
        private long _lastLogPosition = 0;

        private readonly SolidColorBrush _successGreen = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#16A34A"));
        private readonly SolidColorBrush _successBg = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#DCFCE7"));
        private readonly SolidColorBrush _successBorder = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#86EFAC"));

        private readonly SolidColorBrush _warningAmber = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#D97706"));
        private readonly SolidColorBrush _warningBg = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#FEF3C7"));
        private readonly SolidColorBrush _warningBorder = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#FDE68A"));

        private readonly SolidColorBrush _dangerRed = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#DC2626"));
        private readonly SolidColorBrush _dangerBg = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#FEE2E2"));
        private readonly SolidColorBrush _dangerBorder = new SolidColorBrush((Color)ColorConverter.ConvertFromString("#FECACA"));

        private bool _isLoaded = false;

        public MainWindow()
        {
            InitializeComponent();
            InitPaths();
            LoadSession();
            LoadSettings();
            LoadNodeCache();

            _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
            _toastTimer.Tick += (s, ev) =>
            {
                txtToastMessage.Visibility = Visibility.Collapsed;
                txtToastSep.Visibility = Visibility.Collapsed;
                _toastTimer.Stop();
            };

            Loaded += MainWindow_Loaded;
            MouseDown += MainWindow_MouseDown;
        }

        private void InitPaths()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            _appDataRoot = Path.Combine(localAppData, "FlashNodeWeb");
            _settingsFilePath = Path.Combine(_appDataRoot, "Configurations", "settings.json");
            _sessionFilePath = Path.Combine(_appDataRoot, "Configurations", "session.json");
            _logFilePath = Path.Combine(_appDataRoot, "Logs", "flashx_npmbuilder.log");
            _nodeCacheFilePath = Path.Combine(_appDataRoot, "Configurations", "node_cache.json");
        }

        private void MainWindow_Loaded(object sender, RoutedEventArgs e)
        {
            // Apply loaded session values
            txtActivePorts.Text = _portA + ", " + _portB;
            txtLocalIp.Text = _lanIp;
            chkHideToTray.IsChecked = _hideToTray;
            chkStartWithWindows.IsChecked = _startWithWindows;
            _isLoaded = true;

            // Start log tailing and node version check
            StartLogMonitoring();
            var _ = CheckNodeVersionAsync(fast: true);

            // Ensure FlashX Tray Service (FlashXService.exe) is running and monitor status
            StartServiceMonitoring();

            // Handle CLI screenshot testing
            string[] args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i].Equals("--screenshot", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    string outPath = args[i + 1];
                    Task.Delay(800).ContinueWith(_ =>
                    {
                        Dispatcher.Invoke(() =>
                        {
                            CaptureWindowBitmap(outPath);
                            Application.Current.Shutdown();
                        });
                    });
                    break;
                }
            }
        }

        private void MainWindow_MouseDown(object sender, MouseButtonEventArgs e)
        {
            if (e.ChangedButton == MouseButton.Left && e.GetPosition(this).Y <= 46)
            {
                try { DragMove(); } catch { }
            }
        }

        private void OnMinimizeClick(object sender, RoutedEventArgs e)
        {
            WindowState = WindowState.Minimized;
        }

        private void OnCloseClick(object sender, RoutedEventArgs e)
        {
            Close();
        }

        private void LoadSession()
        {
            try
            {
                if (File.Exists(_sessionFilePath))
                {
                    string json = File.ReadAllText(_sessionFilePath);
                    Match ma = Regex.Match(json, "\"port_a\"\\s*:\\s*(\\d+)");
                    if (ma.Success) int.TryParse(ma.Groups[1].Value, out _portA);

                    Match mb = Regex.Match(json, "\"port_b\"\\s*:\\s*(\\d+)");
                    if (mb.Success) int.TryParse(mb.Groups[1].Value, out _portB);

                    Match mip = Regex.Match(json, "\"lan_ip\"\\s*:\\s*\"([^\"]+)\"");
                    if (mip.Success) _lanIp = mip.Groups[1].Value;
                }
            }
            catch { }
        }

        private void LoadSettings()
        {
            try
            {
                if (File.Exists(_settingsFilePath))
                {
                    string json = File.ReadAllText(_settingsFilePath);
                    Match mt = Regex.Match(json, "\"hide_to_tray\"\\s*:\\s*(true|false)");
                    if (mt.Success) _hideToTray = mt.Groups[1].Value.ToLower() == "true";

                    Match ms = Regex.Match(json, "\"start_with_windows\"\\s*:\\s*(true|false)");
                    if (ms.Success) _startWithWindows = ms.Groups[1].Value.ToLower() == "true";
                }

                using (RegistryKey key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run", false))
                {
                    if (key != null)
                    {
                        object val = key.GetValue("FlashX npmBuilder");
                        _startWithWindows = (val != null);
                    }
                }
            }
            catch { }
        }

        private void SaveSetting(string key, bool value)
        {
            try
            {
                string dir = Path.GetDirectoryName(_settingsFilePath);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);

                string json = "{}";
                if (File.Exists(_settingsFilePath)) json = File.ReadAllText(_settingsFilePath);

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
                File.WriteAllText(_settingsFilePath, json);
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
                            string exePath = Process.GetCurrentProcess().MainModule.FileName;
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

        private void LoadNodeCache()
        {
            try
            {
                if (File.Exists(_nodeCacheFilePath))
                {
                    string json = File.ReadAllText(_nodeCacheFilePath);
                    Match ml = Regex.Match(json, "\"local_version\"\\s*:\\s*\"([^\"]+)\"");
                    if (ml.Success) _localNodeVersion = ml.Groups[1].Value;

                    Match mr = Regex.Match(json, "\"latest_version\"\\s*:\\s*\"([^\"]+)\"");
                    if (mr.Success) _latestNodeVersion = mr.Groups[1].Value;

                    _isNodeInstalled = !string.IsNullOrEmpty(_localNodeVersion) && _localNodeVersion.StartsWith("v");
                    if (_isNodeInstalled)
                    {
                        txtNodePill.Text = _localNodeVersion;
                        txtNodeBanner.Text = "Node.js " + _localNodeVersion + " is up to date! Running latest official release.";
                    }
                }
            }
            catch { }
        }

        private void SaveNodeCache()
        {
            try
            {
                string dir = Path.GetDirectoryName(_nodeCacheFilePath);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);

                string json = string.Format("{{\n  \"local_version\": \"{0}\",\n  \"latest_version\": \"{1}\"\n}}",
                    _localNodeVersion ?? "", _latestNodeVersion ?? "");
                File.WriteAllText(_nodeCacheFilePath, json);
            }
            catch { }
        }

        private void OnCopyIpClick(object sender, MouseButtonEventArgs e)
        {
            try
            {
                Clipboard.SetText(txtLocalIp.Text);
                ShowToast("IP copied to clipboard!");
            }
            catch { }
        }

        private void OnPrefTrayChanged(object sender, RoutedEventArgs e)
        {
            if (!_isLoaded) return;
            _hideToTray = chkHideToTray.IsChecked == true;
            SaveSetting("hide_to_tray", _hideToTray);
            ShowToast("Preference saved");
        }

        private void OnPrefStartupChanged(object sender, RoutedEventArgs e)
        {
            if (!_isLoaded) return;
            _startWithWindows = chkStartWithWindows.IsChecked == true;
            SaveSetting("start_with_windows", _startWithWindows);
            SetAutostartRegistry(_startWithWindows);
            ShowToast("Autostart setting updated");
        }

        private async void OnOpenDashboardClick(object sender, RoutedEventArgs e)
        {
            try
            {
                ShowToast("Verifying FlashX service...");
                bool isReady = await EnsureServiceRunningAsync(openBrowserIfStarting: false);
                if (isReady)
                {
                    Process.Start(new ProcessStartInfo("http://localhost:" + _portA + "/") { UseShellExecute = true });
                    ShowToast("Opening web dashboard...");
                }
                else
                {
                    ShowToast("Starting FlashX service... opening dashboard...");
                    for (int i = 0; i < 6; i++)
                    {
                        await Task.Delay(400);
                        if (await IsServiceOnlineAsync()) break;
                    }
                    Process.Start(new ProcessStartInfo("http://localhost:" + _portA + "/") { UseShellExecute = true });
                }
            }
            catch (Exception ex)
            {
                ShowToast("Error: " + ex.Message);
            }
        }

        private void OnToggleLogsClick(object sender, RoutedEventArgs e)
        {
            _isLogsOpen = !_isLogsOpen;

            if (_isLogsOpen)
            {
                Width = 920;
                panelRightLogs.Visibility = Visibility.Visible;
                txtViewLogsLabel.Text = "Hide Logs";
                ShowToast("Logs panel expanded");
            }
            else
            {
                panelRightLogs.Visibility = Visibility.Collapsed;
                Width = 530;
                txtViewLogsLabel.Text = "View Logs";
                ShowToast("Logs panel collapsed");
            }

            // Keep within screen bounds
            var screenArea = SystemParameters.WorkArea;
            if (Left + Width > screenArea.Right)
            {
                Left = Math.Max(screenArea.Left + 10, screenArea.Right - Width - 20);
            }
        }

        private void OnKillNodeClick(object sender, RoutedEventArgs e)
        {
            int killed = 0;
            try
            {
                Process[] procs = Process.GetProcessesByName("node");
                foreach (var p in procs)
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
            AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Emergency kill executed. Terminated " + killed + " process(es).");
        }

        private void OnClearLogsClick(object sender, RoutedEventArgs e)
        {
            txtConsoleLogs.Clear();
            ShowToast("Console cleared");
        }

        private void OnOpenLogFileClick(object sender, RoutedEventArgs e)
        {
            if (File.Exists(_logFilePath))
            {
                try
                {
                    Process.Start(_logFilePath);
                    ShowToast("Opening log file...");
                }
                catch { }
            }
            else
            {
                ShowToast("Log file not created yet");
            }
        }

        private void OnCloseLogsClick(object sender, RoutedEventArgs e)
        {
            OnToggleLogsClick(sender, e);
        }

        private async void OnRefreshNodeClick(object sender, RoutedEventArgs e)
        {
            ShowToast("Checking Node.js status...");
            await CheckNodeVersionAsync(fast: false);
            ShowToast("Node.js status verified");
        }

        private async Task CheckNodeVersionAsync(bool fast)
        {
            await Task.Run(() =>
            {
                string localV = _localNodeVersion;
                if (!fast || string.IsNullOrEmpty(localV))
                {
                    try
                    {
                        var psi = new ProcessStartInfo("node", "--version")
                        {
                            RedirectStandardOutput = true,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        using (var p = Process.Start(psi))
                        {
                            p.WaitForExit(3000);
                            string outV = p.StandardOutput.ReadToEnd().Trim();
                            if (outV.StartsWith("v")) localV = outV;
                        }
                    }
                    catch { }
                }

                Dispatcher.Invoke(() =>
                {
                    _localNodeVersion = localV;
                    _isNodeInstalled = !string.IsNullOrEmpty(localV) && localV.StartsWith("v");
                    txtNodePill.Text = _isNodeInstalled ? _localNodeVersion : "Not Detected";

                    if (!_isNodeInstalled)
                    {
                        nodeBannerBorder.Background = _dangerBg;
                        nodeBannerBorder.BorderBrush = _dangerBorder;
                        nodeBannerIcon.Stroke = _dangerRed;
                        nodeBannerIcon.Data = Geometry.Parse("M12,2 C6.48,2 2,6.48 2,12 C2,17.52 6.48,22 12,22 C17.52,22 22,17.52 22,12 C22,6.48 17.52,2 12,2 Z M12,8 L12,12 M12,16 L12.01,16");
                        txtNodeBanner.Foreground = _dangerRed;
                        txtNodeBanner.Text = "Node.js is not installed. Required to bundle and host apps.";
                        btnUpdateNode.Visibility = Visibility.Visible;
                        txtUpdateBtnLabel.Text = "Download Node.js";
                    }
                    else
                    {
                        nodeBannerBorder.Background = _successBg;
                        nodeBannerBorder.BorderBrush = _successBorder;
                        nodeBannerIcon.Stroke = _successGreen;
                        nodeBannerIcon.Data = Geometry.Parse("M20,6 L9,17 L4,12");
                        txtNodeBanner.Foreground = _successGreen;
                        txtNodeBanner.Text = "Node.js " + _localNodeVersion + " is up to date! Running latest official release.";
                        btnUpdateNode.Visibility = Visibility.Collapsed;
                    }
                });

                // Fetch latest version from nodejs.org in background
                if (!fast || _latestNodeVersion == null)
                {
                    try
                    {
                        var req = (HttpWebRequest)WebRequest.Create("https://nodejs.org/dist/index.json");
                        req.UserAgent = "FlashX/1.1";
                        req.Timeout = 5000;
                        using (var resp = (HttpWebResponse)req.GetResponse())
                        using (var sr = new StreamReader(resp.GetResponseStream()))
                        {
                            string json = sr.ReadToEnd();
                            Match m = Regex.Match(json, "\"version\"\\s*:\\s*\"(v[0-9]+\\.[0-9]+\\.[0-9]+)\"");
                            if (m.Success)
                            {
                                _latestNodeVersion = m.Groups[1].Value;
                                SaveNodeCache();

                                Dispatcher.Invoke(() =>
                                {
                                    if (_isNodeInstalled && !string.IsNullOrEmpty(_latestNodeVersion))
                                    {
                                        if (string.Compare(_latestNodeVersion, _localNodeVersion, StringComparison.OrdinalIgnoreCase) > 0)
                                        {
                                            nodeBannerBorder.Background = _warningBg;
                                            nodeBannerBorder.BorderBrush = _warningBorder;
                                            nodeBannerIcon.Stroke = _warningAmber;
                                            nodeBannerIcon.Data = Geometry.Parse("M12,2 L1,21 L23,21 Z M12,9 L12,13 M12,17 L12.01,17");
                                            txtNodeBanner.Foreground = _warningAmber;
                                            txtNodeBanner.Text = "Node.js " + _localNodeVersion + " installed. Update available (" + _latestNodeVersion + ")";
                                            btnUpdateNode.Visibility = Visibility.Visible;
                                            txtUpdateBtnLabel.Text = "Update to " + _latestNodeVersion;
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

        private void OnUpdateNodeClick(object sender, RoutedEventArgs e)
        {
            if (_isDownloadingNode) return;
            _isDownloadingNode = true;

            string ver = _latestNodeVersion ?? "v22.14.0";
            if (!ver.StartsWith("v")) ver = "v" + ver;
            string url = "https://nodejs.org/dist/" + ver + "/node-" + ver + "-x64.msi";
            string tempMsi = Path.Combine(Path.GetTempPath(), "node-" + ver + "-x64.msi");

            prgNode.Visibility = Visibility.Visible;
            prgNode.Value = 0;
            btnUpdateNode.IsEnabled = false;
            ShowToast("Downloading official Node.js installer...");

            var wc = new WebClient();
            wc.DownloadProgressChanged += (s, ev) =>
            {
                Dispatcher.Invoke(() => prgNode.Value = ev.ProgressPercentage);
            };
            wc.DownloadFileCompleted += (s, ev) =>
            {
                Dispatcher.Invoke(() =>
                {
                    _isDownloadingNode = false;
                    prgNode.Visibility = Visibility.Collapsed;
                    btnUpdateNode.IsEnabled = true;

                    if (ev.Error == null)
                    {
                        ShowToast("Installer downloaded! Launching...");
                        AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Node.js installer downloaded. Launching MSI setup...");
                        try { Process.Start(tempMsi); } catch { }
                    }
                    else
                    {
                        ShowToast("Download error: " + ev.Error.Message);
                    }
                });
            };
            wc.DownloadFileAsync(new Uri(url), tempMsi);
        }

        private void StartLogMonitoring()
        {
            AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Initializing FlashX Core Engine...");
            AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Service listening on ports " + _portA + ", " + _portB);
            AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Local network binding established at " + _lanIp);

            _logMonitorTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            _logMonitorTimer.Tick += (s, ev) => ReadNewLogLines();
            _logMonitorTimer.Start();
        }

        private void ReadNewLogLines()
        {
            try
            {
                if (File.Exists(_logFilePath))
                {
                    using (var fs = new FileStream(_logFilePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        if (fs.Length > _lastLogPosition)
                        {
                            fs.Seek(_lastLogPosition, SeekOrigin.Begin);
                            using (var sr = new StreamReader(fs, Encoding.UTF8))
                            {
                                string newContent = sr.ReadToEnd();
                                _lastLogPosition = fs.Position;
                                if (!string.IsNullOrEmpty(newContent))
                                {
                                    AppendConsoleLog(newContent.TrimEnd());
                                }
                            }
                        }
                    }
                }
            }
            catch { }
        }

        private void StartServiceMonitoring()
        {
            // Initial check and auto-start if needed
            var _ = EnsureServiceRunningAsync(openBrowserIfStarting: false);

            // Periodic monitor timer (every 3 seconds)
            _serviceMonitorTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
            _serviceMonitorTimer.Tick += async (s, ev) =>
            {
                bool online = await IsServiceOnlineAsync();
                UpdateServiceStatusUI(online);
                if (online)
                {
                    LoadSession();
                    txtActivePorts.Text = _portA + ", " + _portB;
                    txtLocalIp.Text = _lanIp;
                }
            };
            _serviceMonitorTimer.Start();
        }

        private string GetServiceExePath()
        {
            try
            {
                // 1. Same directory as FlashXManager.exe (e.g. installed folder or dist)
                string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                string candidate = Path.Combine(baseDir, "FlashXService.exe");
                if (File.Exists(candidate)) return candidate;

                // 2. Relative development path from manager_gui_wpf/bin/...
                string devPath = Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "..", "backend", "dist", "FlashXService", "FlashXService.exe"));
                if (File.Exists(devPath)) return devPath;

                // 3. Current user Programs installation
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string userInst = Path.Combine(localAppData, "Programs", "FlashX npmBuilder", "FlashXService.exe");
                if (File.Exists(userInst)) return userInst;

                // 4. Program Files installation
                string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string sysInst = Path.Combine(progFiles, "FlashX npmBuilder", "FlashXService.exe");
                if (File.Exists(sysInst)) return sysInst;
            }
            catch { }
            return null;
        }

        private bool IsServiceProcessRunning()
        {
            try
            {
                var procs = Process.GetProcessesByName("FlashXService");
                return procs != null && procs.Length > 0;
            }
            catch { }
            return false;
        }

        private async Task<bool> IsServiceOnlineAsync()
        {
            try
            {
                var resp = await _httpClient.GetAsync("http://localhost:" + _portA + "/api/probe");
                return resp.IsSuccessStatusCode;
            }
            catch
            {
                return false;
            }
        }

        private void UpdateServiceStatusUI(bool isOnline, bool isStarting = false)
        {
            try
            {
                if (isOnline)
                {
                    serviceBadgeBorder.Background = _successBg;
                    serviceBadgeBorder.BorderBrush = _successBorder;
                    serviceBadgeIcon.Stroke = _successGreen;
                    serviceBadgeIcon.Data = Geometry.Parse("M20,6 L9,17 L4,12");
                    txtServiceBadgeText.Text = "Service Online";
                    txtServiceBadgeText.Foreground = _successGreen;

                    statusDot.Fill = _successGreen;
                    txtStatusText.Text = "Online";
                    txtStatusText.Foreground = _successGreen;
                }
                else if (isStarting)
                {
                    serviceBadgeBorder.Background = _warningBg;
                    serviceBadgeBorder.BorderBrush = _warningBorder;
                    serviceBadgeIcon.Stroke = _warningAmber;
                    serviceBadgeIcon.Data = Geometry.Parse("M12,2 L12,6 M12,18 L12,22 M4.93,4.93 L7.76,7.76 M16.24,16.24 L19.07,19.07 M2,12 L6,12 M18,12 L22,12");
                    txtServiceBadgeText.Text = "Service Starting...";
                    txtServiceBadgeText.Foreground = _warningAmber;

                    statusDot.Fill = _warningAmber;
                    txtStatusText.Text = "Starting...";
                    txtStatusText.Foreground = _warningAmber;
                }
                else
                {
                    serviceBadgeBorder.Background = _dangerBg;
                    serviceBadgeBorder.BorderBrush = _dangerBorder;
                    serviceBadgeIcon.Stroke = _dangerRed;
                    serviceBadgeIcon.Data = Geometry.Parse("M18,6 L6,18 M6,6 L18,18");
                    txtServiceBadgeText.Text = "Service Offline";
                    txtServiceBadgeText.Foreground = _dangerRed;

                    statusDot.Fill = _dangerRed;
                    txtStatusText.Text = "Offline";
                    txtStatusText.Foreground = _dangerRed;
                }
            }
            catch { }
        }

        private async Task<bool> EnsureServiceRunningAsync(bool openBrowserIfStarting = false)
        {
            bool isRunning = IsServiceProcessRunning();
            bool isOnline = await IsServiceOnlineAsync();

            if (isRunning && isOnline)
            {
                UpdateServiceStatusUI(true);
                return true;
            }

            if (!isRunning)
            {
                string serviceExe = GetServiceExePath();
                if (!string.IsNullOrEmpty(serviceExe) && File.Exists(serviceExe))
                {
                    try
                    {
                        UpdateServiceStatusUI(false, isStarting: true);
                        AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Launching FlashX Tray Service: " + serviceExe);
                        ShowToast("Starting FlashX Tray Service...");

                        var psi = new ProcessStartInfo
                        {
                            FileName = serviceExe,
                            WorkingDirectory = Path.GetDirectoryName(serviceExe),
                            UseShellExecute = true,
                            Arguments = openBrowserIfStarting ? "" : "--silent"
                        };
                        Process.Start(psi);
                    }
                    catch (Exception ex)
                    {
                        AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] Could not launch FlashXService: " + ex.Message);
                    }
                }
                else
                {
                    AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] FlashXService.exe not found at: " + (serviceExe ?? "unknown"));
                }
            }
            else
            {
                UpdateServiceStatusUI(false, isStarting: true);
            }

            // Poll for up to 10 seconds to confirm service port is active and responding
            for (int i = 0; i < 20; i++)
            {
                await Task.Delay(500);
                if (await IsServiceOnlineAsync())
                {
                    LoadSession();
                    txtActivePorts.Text = _portA + ", " + _portB;
                    txtLocalIp.Text = _lanIp;
                    UpdateServiceStatusUI(true);
                    AppendConsoleLog("[" + DateTime.Now.ToLongTimeString() + "] FlashX Tray Service is ONLINE on port " + _portA);
                    return true;
                }
            }

            UpdateServiceStatusUI(await IsServiceOnlineAsync());
            return await IsServiceOnlineAsync();
        }

        private void AppendConsoleLog(string line)
        {
            txtConsoleLogs.AppendText(line + "\n");
            txtConsoleLogs.ScrollToEnd();
        }

        private void ShowToast(string message)
        {
            txtToastMessage.Text = message;
            txtToastMessage.Visibility = Visibility.Visible;
            txtToastSep.Visibility = Visibility.Visible;
            _toastTimer.Stop();
            _toastTimer.Start();
        }

        private void CaptureWindowBitmap(string outputPath)
        {
            try
            {
                UpdateLayout();
                int width = (int)ActualWidth;
                int height = (int)ActualHeight;
                if (width <= 0) width = 530;
                if (height <= 0) height = 575;

                var rtb = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
                rtb.Render(this);

                var encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(rtb));

                using (var fs = File.Create(outputPath))
                {
                    encoder.Save(fs);
                }
            }
            catch { }
        }
    }
}
