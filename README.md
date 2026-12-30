# rKoon & DarKoon Browser

Fork independente e 100% open source baseado em Gecko, com identidade monocromática de guaxinim (**rKoon** no uso diário e **DarKoon** no modo privado/stealth/Tor), glassmorphism translúcido, Dock modular estilo Opera, Split View estilo Brave, AdGuard Shield nativo (209k domínios), Force Dark Mode com blacklist por botão direito, Music Player (Dock/Toolbar/Popout), Workspaces, Easy Files e atalhos nativos `-` / `-help`.

## Build local (Windows)
```powershell
python scripts/process_assets.py
python scripts/generate-rkoon-icons.py
python build.py
```
O app é instalado de forma independente em `%LOCALAPPDATA%\rKoon Browser\` (nunca sobrescreve o Firefox Nightly).

## Estrutura
- `branding/rkoon/` — ícones rKoon & DarKoon, wordmarks, `configure.sh`, locales e 6 wallpapers prontos.
- `configs/` — `mozconfig.common`, `mozconfig.windows`, `mozconfig.linux`.
- `src/` — módulos nativos (`dock`, `splitview`, `shield`, `tor`, `forcedark`, `shortcuts`, `music`, `qol`, `layout`, `theme-engine`, `prefs-page`).
- `.github/workflows/release.yml` — empacotamento automatizado + `SHA256SUMS.txt` no GitHub Releases.

## Nota sobre Tor local
O roteamento SOCKS5 + DNS remoto para `.onion` e `-tor` está nativo em `src/tor.uc.js`. Para ativar o daemon local automaticamente, coloque `tor.exe` em `%LOCALAPPDATA%\rKoon Browser\app\tor\tor.exe` (ou execute o Tor Expert Bundle na porta `9050`/`9150`).
