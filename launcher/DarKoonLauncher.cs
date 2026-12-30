// DarKoon Browser — Native Ephemeral Burner Launcher (Zero Python, Zero-Overwrite Wipe on Exit)
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace DarKoonLauncher {
    static class Program {
        [DllImport("shell32.dll", SetLastError = true)]
        static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string appId);

        static string GetVaultsDir(string root) {
            return Path.Combine(root, "vaults");
        }

        static bool IsSafeBurnerDir(string vaultsDir, string targetDir) {
            try {
                string vFull = Path.GetFullPath(vaultsDir).TrimEnd('\\', '/');
                string tFull = Path.GetFullPath(targetDir).TrimEnd('\\', '/');
                string parent = Path.GetDirectoryName(tFull);
                string name = Path.GetFileName(tFull);
                return string.Equals(parent, vFull, StringComparison.OrdinalIgnoreCase)
                    && name.StartsWith("burner-live-", StringComparison.OrdinalIgnoreCase);
            } catch {
                return false;
            }
        }

        static bool IsPidRunning(int pid) {
            if (pid <= 0) return false;
            try {
                using (var p = Process.GetProcessById(pid)) {
                    return !p.HasExited;
                }
            } catch {
                return false;
            }
        }

        static void WaitForPidExit(int pid) {
            if (pid <= 0) return;
            try {
                using (var p = Process.GetProcessById(pid)) {
                    p.WaitForExit();
                }
            } catch { }
        }

        static void ZeroFileAndDelete(string path) {
            try {
                File.SetAttributes(path, FileAttributes.Normal);
                var fi = new FileInfo(path);
                if (fi.Exists && fi.Length > 0 && fi.Length <= 64L * 1024L * 1024L) {
                    byte[] zeros = new byte[Math.Min(65536, (int)fi.Length)];
                    long remaining = fi.Length;
                    using (var fs = new FileStream(path, FileMode.Open, FileAccess.Write, FileShare.None)) {
                        while (remaining > 0) {
                            int chunk = (int)Math.Min(zeros.Length, remaining);
                            fs.Write(zeros, 0, chunk);
                            remaining -= chunk;
                        }
                        fs.Flush(true);
                    }
                }
                File.Delete(path);
            } catch {
                try { File.Delete(path); } catch { }
            }
        }

        static void SecureWipeDir(string vaultsDir, string dir) {
            if (!IsSafeBurnerDir(vaultsDir, dir) || !Directory.Exists(dir)) return;
            for (int attempt = 0; attempt < 20; attempt++) {
                try {
                    foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) {
                        ZeroFileAndDelete(f);
                    }
                    string[] subDirs = Directory.GetDirectories(dir, "*", SearchOption.AllDirectories);
                    Array.Sort(subDirs, (a, b) => b.Length.CompareTo(a.Length));
                    foreach (string sd in subDirs) {
                        try { Directory.Delete(sd, true); } catch { }
                    }
                    Directory.Delete(dir, true);
                    if (!Directory.Exists(dir)) return;
                } catch { }
                Thread.Sleep(500);
            }
        }

        static void SweepStaleBurners(string vaultsDir) {
            if (!Directory.Exists(vaultsDir)) return;
            foreach (string d in Directory.GetDirectories(vaultsDir, "burner-live-*")) {
                if (!IsSafeBurnerDir(vaultsDir, d)) continue;
                string pidFile = Path.Combine(d, "burner.pid");
                bool alive = false;
                if (File.Exists(pidFile)) {
                    try {
                        int pid;
                        if (int.TryParse(File.ReadAllText(pidFile).Trim(), out pid)) {
                            alive = IsPidRunning(pid);
                        }
                    } catch { }
                }
                if (!alive) {
                    SecureWipeDir(vaultsDir, d);
                }
            }
        }

        static void CopyDirectory(string sourceDir, string targetDir) {
            Directory.CreateDirectory(targetDir);
            foreach (string file in Directory.GetFiles(sourceDir)) {
                string dest = Path.Combine(targetDir, Path.GetFileName(file));
                File.Copy(file, dest, true);
            }
            foreach (string subDir in Directory.GetDirectories(sourceDir)) {
                string dest = Path.Combine(targetDir, Path.GetFileName(subDir));
                CopyDirectory(subDir, dest);
            }
        }

        static string QuoteArg(string arg) {
            if (string.IsNullOrEmpty(arg)) return "\"\"";
            if (arg.IndexOfAny(new[] { ' ', '\t', '"' }) == -1) return arg;
            return "\"" + arg.Replace("\"", "\\\"") + "\"";
        }

        [STAThread]
        static int Main(string[] args) {
            try { SetCurrentProcessExplicitAppUserModelID("rKoon.DarKoon.Burner"); } catch { }

            string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            string appDir = Path.Combine(root, "app");
            string exePath = Path.Combine(appDir, "rKoon.exe");
            string vaultsDir = GetVaultsDir(root);
            string burnerTemplate = Path.Combine(vaultsDir, "burner-template");

            // Cleanup watcher mode: --cleanup <pid> <dir>
            if (args != null && args.Length >= 3 && args[0] == "--cleanup") {
                int waitPid;
                if (int.TryParse(args[1], out waitPid)) {
                    WaitForPidExit(waitPid);
                }
                string target = args[2];
                Thread.Sleep(400);
                SecureWipeDir(vaultsDir, target);
                return 0;
            }

            if (!File.Exists(exePath) || !Directory.Exists(burnerTemplate)) {
                System.Windows.Forms.MessageBox.Show(
                    "DarKoon Burner não encontrou app\\rKoon.exe ou vaults\\burner-template em:\n" + root,
                    "DarKoon Burner",
                    System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Error
                );
                return 1;
            }

            SweepStaleBurners(vaultsDir);

            string url = "about:privatebrowsing";
            bool printInfo = false;
            if (args != null) {
                for (int i = 0; i < args.Length; i++) {
                    if (args[i] == "--url" && i + 1 < args.Length) {
                        url = args[++i];
                    } else if (args[i] == "--print-info") {
                        printInfo = true;
                    }
                }
            }

            string id = Guid.NewGuid().ToString("N").Substring(0, 12);
            string burnerDir = Path.Combine(vaultsDir, "burner-live-" + id);
            CopyDirectory(burnerTemplate, burnerDir);

            var psi = new ProcessStartInfo {
                FileName = exePath,
                Arguments = "--no-remote -private-window --profile " + QuoteArg(burnerDir) + " " + QuoteArg(url),
                WorkingDirectory = appDir,
                UseShellExecute = false
            };
            psi.EnvironmentVariables["MOZ_CRASHREPORTER_DISABLE"] = "1";
            psi.EnvironmentVariables["MOZ_CRASHREPORTER_NO_REPORT"] = "1";

            Process proc = null;
            try {
                proc = Process.Start(psi);
                if (proc == null) return 2;
                File.WriteAllText(Path.Combine(burnerDir, "burner.pid"), proc.Id.ToString());
                if (printInfo) {
                    Console.WriteLine(proc.Id + "|" + burnerDir);
                }
                proc.WaitForExit();
                Thread.Sleep(400);
                SecureWipeDir(vaultsDir, burnerDir);
                return 0;
            } catch {
                SecureWipeDir(vaultsDir, burnerDir);
                return 3;
            }
        }
    }
}
