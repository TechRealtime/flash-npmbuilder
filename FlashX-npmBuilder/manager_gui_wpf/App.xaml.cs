using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;

namespace FlashXManager
{
    public partial class App : Application
    {
        private static Mutex _singleMutex;

        [DllImport("user32.dll", EntryPoint = "FindWindowW", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        protected override void OnStartup(StartupEventArgs e)
        {
            bool createdNew;
            _singleMutex = new Mutex(true, "Local\\FlashX_Manager_SingleInstance_Mutex_WPF", out createdNew);
            if (!createdNew)
            {
                IntPtr hwnd = FindWindow(null, "FlashX npmBuilder Manager");
                if (hwnd != IntPtr.Zero)
                {
                    ShowWindow(hwnd, 9); // SW_RESTORE
                    SetForegroundWindow(hwnd);
                }
                Shutdown();
                return;
            }

            base.OnStartup(e);
        }
    }
}
