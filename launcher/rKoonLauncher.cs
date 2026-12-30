// rKoon Browser — Native Windows Launcher (Zero Python, Fixed Single Profile & AppUserModelID)
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

namespace rKoonLauncher {
    static class Program {
        [DllImport("shell32.dll", SetLastError = true)]
        static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string appId);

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
            try { SetCurrentProcessExplicitAppUserModelID("rKoon.Browser.App"); } catch { }

            string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            string appDir = Path.Combine(root, "app");
            string exePath = Path.Combine(appDir, "rKoon.exe");
            string vaultsDir = Path.Combine(root, "vaults");
            string normalDir = Path.Combine(vaultsDir, "normal");
            string normalTemplate = Path.Combine(vaultsDir, "normal-template");

            if (!File.Exists(exePath)) {
                System.Windows.Forms.MessageBox.Show(
                    "Não foi possível localizar app\\rKoon.exe em:\n" + root,
                    "rKoon Browser",
                    System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Error
                );
                return 1;
            }

            try {
                if (!Directory.Exists(normalDir)) {
                    if (Directory.Exists(normalTemplate)) {
                        CopyDirectory(normalTemplate, normalDir);
                    } else {
                        Directory.CreateDirectory(normalDir);
                    }
                }
            } catch (Exception ex) {
                System.Windows.Forms.MessageBox.Show(
                    "Erro ao inicializar o perfil rKoon:\n" + ex.Message,
                    "rKoon Browser",
                    System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Error
                );
                return 2;
            }

            string extraArgs = "";
            if (args != null && args.Length > 0) {
                foreach (string a in args) {
                    extraArgs += " " + QuoteArg(a);
                }
            }

            var psi = new ProcessStartInfo {
                FileName = exePath,
                Arguments = "--no-remote --profile " + QuoteArg(normalDir) + extraArgs,
                WorkingDirectory = appDir,
                UseShellExecute = false
            };
            psi.EnvironmentVariables["MOZ_CRASHREPORTER_DISABLE"] = "1";
            psi.EnvironmentVariables["MOZ_CRASHREPORTER_NO_REPORT"] = "1";

            try {
                Process.Start(psi);
                return 0;
            } catch (Exception ex) {
                System.Windows.Forms.MessageBox.Show(
                    "Falha ao iniciar o rKoon Browser:\n" + ex.Message,
                    "rKoon Browser",
                    System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Error
                );
                return 3;
            }
        }
    }
}
