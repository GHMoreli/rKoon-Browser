// rKoon & DarKoon Browser — Standalone Dark-Themed Windows GUI Installer (v1.2.0)
// Compiled with csc.exe /target:winexe /win32icon:assets\rkoon.ico -> rKoon-Setup-v1.2.0-x64.exe
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace rKoonSetup {
    static class Program {
        const string AppName = "rKoon Browser";
        const string AppVersion = "1.2.1";
        const string RegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser";
        const string DefaultRepoZipUrl = "https://github.com/GHMoreli/rKoon-Browser/releases/download/v1.2.1/rKoon-Browser-v1.2.1-source-bundle.zip";

        [STAThread]
        static int Main(string[] args) {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (args != null && args.Length > 0 && args[0] == "--uninstall") {
                RunUninstall();
                return 0;
            }
            Application.Run(new SetupForm());
            return 0;
        }

        static void RunUninstall() {
            string installDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            var res = MessageBox.Show(
                "Deseja desinstalar o rKoon & DarKoon Browser de:\n" + installDir + "\n\n(Seu perfil em vaults\\normal será preservado por segurança.)",
                AppName + " — Desinstalar",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (res != DialogResult.Yes) return;

            try {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string startMenu = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                foreach (string lnk in new[] {
                    Path.Combine(desktop, "rKoon.lnk"),
                    Path.Combine(desktop, "DarKoon.lnk"),
                    Path.Combine(startMenu, "rKoon.lnk"),
                    Path.Combine(startMenu, "DarKoon.lnk"),
                }) {
                    if (File.Exists(lnk)) File.Delete(lnk);
                }
                Registry.CurrentUser.DeleteSubKeyTree(RegKey, false);
                foreach (string d in new[] { "app", "scripts", "docs", "vaults\\burner-template", "vaults\\normal-template" }) {
                    string full = Path.Combine(installDir, d);
                    if (Directory.Exists(full)) Directory.Delete(full, true);
                }
                foreach (string f in new[] { "rKoonLauncher.exe", "DarKoonLauncher.exe" }) {
                    string full = Path.Combine(installDir, f);
                    if (File.Exists(full)) File.Delete(full);
                }
                MessageBox.Show("Desinstalação concluída.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            } catch (Exception ex) {
                MessageBox.Show("Erro ao desinstalar: " + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        static void CreateShortcut(string lnkPath, string target, string iconPath, string desc) {
            string ps = string.Format(
                "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('{0}'); $s.TargetPath = '{1}'; $s.WorkingDirectory = '{2}'; if (Test-Path '{3}') {{ $s.IconLocation = '{3},0' }}; $s.Description = '{4}'; $s.Save()",
                lnkPath.Replace("'", "''"),
                target.Replace("'", "''"),
                Path.GetDirectoryName(target).Replace("'", "''"),
                iconPath.Replace("'", "''"),
                desc.Replace("'", "''")
            );
            var psi = new ProcessStartInfo("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -Command \"" + ps + "\"") {
                CreateNoWindow = true,
                UseShellExecute = false
            };
            using (var p = Process.Start(psi)) {
                if (p != null) p.WaitForExit(15000);
            }
        }

        class SetupForm : Form {
            readonly TextBox txtDir;
            readonly CheckBox chkDesktop;
            readonly CheckBox chkStart;
            readonly CheckBox chkCleanProfile;
            readonly ProgressBar bar;
            readonly Label lblStatus;
            readonly Button btnInstall;

            public SetupForm() {
                Text = AppName + " — Instalador v" + AppVersion;
                Size = new Size(560, 410);
                FormBorderStyle = FormBorderStyle.FixedDialog;
                MaximizeBox = false;
                StartPosition = FormStartPosition.CenterScreen;
                BackColor = Color.FromArgb(11, 12, 16);
                ForeColor = Color.FromArgb(244, 244, 245);
                Font = new Font("Segoe UI", 9.5f);
                try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

                var title = new Label {
                    Text = "rKoon & DarKoon Browser",
                    Font = new Font("Segoe UI", 18f, FontStyle.Bold),
                    Location = new Point(28, 22),
                    AutoSize = true,
                    ForeColor = Color.White
                };
                var sub = new Label {
                    Text = "Versão " + AppVersion + " · Fork independente focado em privacidade, cofres isolados e customização Zen/GX.",
                    Location = new Point(30, 58),
                    Size = new Size(495, 36),
                    ForeColor = Color.FromArgb(161, 161, 170)
                };

                var lblDir = new Label {
                    Text = "Pasta de instalação (isolada do Firefox do sistema):",
                    Location = new Point(30, 108),
                    AutoSize = true,
                    ForeColor = Color.FromArgb(228, 228, 231)
                };
                txtDir = new TextBox {
                    Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "rKoon Browser"),
                    Location = new Point(30, 132),
                    Size = new Size(398, 26),
                    BackColor = Color.FromArgb(22, 23, 29),
                    ForeColor = Color.White,
                    BorderStyle = BorderStyle.FixedSingle
                };
                var btnBrowse = new Button {
                    Text = "Alterar...",
                    Location = new Point(436, 130),
                    Size = new Size(88, 29),
                    BackColor = Color.FromArgb(36, 38, 46),
                    ForeColor = Color.White,
                    FlatStyle = FlatStyle.Flat
                };
                btnBrowse.FlatAppearance.BorderColor = Color.FromArgb(63, 63, 70);
                btnBrowse.Click += (s, e) => {
                    using (var fbd = new FolderBrowserDialog()) {
                        fbd.SelectedPath = txtDir.Text;
                        if (fbd.ShowDialog() == DialogResult.OK) txtDir.Text = fbd.SelectedPath;
                    }
                };

                chkDesktop = new CheckBox {
                    Text = "Criar atalhos rKoon e DarKoon na Área de Trabalho",
                    Checked = true,
                    Location = new Point(30, 174),
                    AutoSize = true
                };
                chkStart = new CheckBox {
                    Text = "Criar atalhos no Menu Iniciar",
                    Checked = true,
                    Location = new Point(30, 202),
                    AutoSize = true
                };
                chkCleanProfile = new CheckBox {
                    Text = "Perfil limpo para novos usuários (sem favoritos/credenciais, Tor+VPN sob demanda)",
                    Checked = true,
                    Location = new Point(30, 230),
                    AutoSize = true
                };

                bar = new ProgressBar {
                    Location = new Point(30, 274),
                    Size = new Size(494, 18),
                    Minimum = 0,
                    Maximum = 100
                };
                lblStatus = new Label {
                    Text = "Pronto para instalar.",
                    Location = new Point(30, 298),
                    Size = new Size(494, 24),
                    ForeColor = Color.FromArgb(161, 161, 170)
                };

                btnInstall = new Button {
                    Text = "Instalar rKoon Browser",
                    Location = new Point(318, 328),
                    Size = new Size(206, 36),
                    BackColor = Color.FromArgb(244, 244, 245),
                    ForeColor = Color.FromArgb(9, 9, 11),
                    Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                    FlatStyle = FlatStyle.Flat
                };
                btnInstall.FlatAppearance.BorderSize = 0;
                btnInstall.Click += async (s, e) => await RunInstallAsync();

                var btnCancel = new Button {
                    Text = "Cancelar",
                    Location = new Point(216, 328),
                    Size = new Size(92, 36),
                    BackColor = Color.FromArgb(28, 29, 36),
                    ForeColor = Color.White,
                    FlatStyle = FlatStyle.Flat
                };
                btnCancel.FlatAppearance.BorderColor = Color.FromArgb(63, 63, 70);
                btnCancel.Click += (s, e) => Close();

                Controls.AddRange(new Control[] {
                    title, sub, lblDir, txtDir, btnBrowse,
                    chkDesktop, chkStart, chkCleanProfile,
                    bar, lblStatus, btnInstall, btnCancel
                });
            }

            void SetProgress(int pct, string msg) {
                if (InvokeRequired) {
                    BeginInvoke(new Action(() => SetProgress(pct, msg)));
                    return;
                }
                bar.Value = Math.Max(0, Math.Min(100, pct));
                lblStatus.Text = msg;
            }

            async Task RunInstallAsync() {
                btnInstall.Enabled = false;
                string targetRoot = txtDir.Text.Trim();
                bool makeDesktop = chkDesktop.Checked;
                bool makeStart = chkStart.Checked;
                string exeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');

                try {
                    await Task.Run(() => {
                        SetProgress(10, "Preparando pasta de instalação...");
                        Directory.CreateDirectory(targetRoot);
                        string srcDir = Path.Combine(targetRoot, "source");
                        string localBundle = Path.Combine(exeDir, "rKoon-Browser-v" + AppVersion + "-source-bundle.zip");

                        string zipToExtract = localBundle;
                        if (!File.Exists(zipToExtract)) {
                            SetProgress(25, "Baixando pacote oficial rKoon v" + AppVersion + "...");
                            Directory.CreateDirectory(Path.Combine(targetRoot, "tmp"));
                            zipToExtract = Path.Combine(targetRoot, "tmp", "rkoon-bundle.zip");
                            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                            using (var wc = new WebClient()) {
                                wc.Headers.Add("User-Agent", "rKoonSetup/" + AppVersion);
                                wc.DownloadFile(DefaultRepoZipUrl, zipToExtract);
                            }
                        }

                        SetProgress(45, "Extraindo recursos, temas e módulos rKoon...");
                        if (Directory.Exists(srcDir)) Directory.Delete(srcDir, true);
                        Directory.CreateDirectory(srcDir);
                        string exCmd = string.Format(
                            "Expand-Archive -Path '{0}' -DestinationPath '{1}' -Force",
                            zipToExtract.Replace("'", "''"),
                            srcDir.Replace("'", "''")
                        );
                        var exPsi = new ProcessStartInfo("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -Command \"" + exCmd + "\"") {
                            CreateNoWindow = true,
                            UseShellExecute = false
                        };
                        using (var p = Process.Start(exPsi)) {
                            if (p != null) p.WaitForExit();
                        }

                        SetProgress(65, "Executando build isolada (sem alterar o Firefox do sistema)...");
                        string buildPy = Path.Combine(srcDir, "build.py");
                        if (File.Exists(buildPy)) {
                            var bPsi = new ProcessStartInfo("python", "\"" + buildPy + "\"") {
                                WorkingDirectory = srcDir,
                                CreateNoWindow = true,
                                UseShellExecute = false
                            };
                            bPsi.EnvironmentVariables["RKOON_INSTALL_ROOT"] = targetRoot;
                            using (var p = Process.Start(bPsi)) {
                                if (p != null) p.WaitForExit();
                            }
                        }

                        SetProgress(85, "Registrando desinstalador e atalhos...");
                        string uninstPath = Path.Combine(targetRoot, "Uninstall-rKoon.exe");
                        try { File.Copy(Application.ExecutablePath, uninstPath, true); } catch { }

                        string rkLauncher = Path.Combine(targetRoot, "rKoonLauncher.exe");
                        string dkLauncher = Path.Combine(targetRoot, "DarKoonLauncher.exe");
                        string rkIco = Path.Combine(targetRoot, "app", "browser", "chrome", "icons", "default", "main-window.ico");
                        string dkIco = Path.Combine(targetRoot, "app", "browser", "chrome", "icons", "default", "PrivateBrowsing.ico");

                        if (File.Exists(rkLauncher)) {
                            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                            string startMenu = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                            if (makeDesktop) {
                                CreateShortcut(Path.Combine(desktop, "rKoon.lnk"), rkLauncher, rkIco, "rKoon Browser");
                                if (File.Exists(dkLauncher))
                                    CreateShortcut(Path.Combine(desktop, "DarKoon.lnk"), dkLauncher, dkIco, "DarKoon Burner");
                            }
                            if (makeStart) {
                                CreateShortcut(Path.Combine(startMenu, "rKoon.lnk"), rkLauncher, rkIco, "rKoon Browser");
                                if (File.Exists(dkLauncher))
                                    CreateShortcut(Path.Combine(startMenu, "DarKoon.lnk"), dkLauncher, dkIco, "DarKoon Burner");
                            }
                        }

                        using (var key = Registry.CurrentUser.CreateSubKey(RegKey)) {
                            if (key != null) {
                                key.SetValue("DisplayName", AppName);
                                key.SetValue("DisplayVersion", AppVersion);
                                key.SetValue("Publisher", "rKoon Project");
                                key.SetValue("DisplayIcon", rkIco);
                                key.SetValue("InstallLocation", targetRoot);
                                key.SetValue("UninstallString", "\"" + uninstPath + "\" --uninstall");
                            }
                        }

                        string tmpDir = Path.Combine(targetRoot, "tmp");
                        if (Directory.Exists(tmpDir)) {
                            try { Directory.Delete(tmpDir, true); } catch { }
                        }

                        SetProgress(100, "Instalação concluída com sucesso!");
                    });

                    var openNow = MessageBox.Show(
                        "rKoon & DarKoon Browser instalado com sucesso!\n\nDeseja abrir o rKoon Browser agora?",
                        AppName,
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Information
                    );
                    string launcher = Path.Combine(targetRoot, "rKoonLauncher.exe");
                    if (openNow == DialogResult.Yes && File.Exists(launcher)) {
                        Process.Start(new ProcessStartInfo(launcher) { WorkingDirectory = targetRoot });
                    }
                    Close();
                } catch (Exception ex) {
                    SetProgress(0, "Erro: " + ex.Message);
                    MessageBox.Show("Erro durante a instalação:\n" + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    btnInstall.Enabled = true;
                }
            }
        }
    }
}
