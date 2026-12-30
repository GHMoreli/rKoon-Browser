# Changelog — rKoon & DarKoon Browser

## v1.0.0 (2026-12-27)
- **Fork Independente & Rebranding Total:** identidade **rKoon** (modo normal) e **DarKoon** (privado/stealth/Tor), 6 wallpapers prontos, `branding/rkoon/` completo, 93 ilustrações da raposa/kit substituídas em `omni.ja`.
- **Reforma Glassmorphism:** barra superior translúcida sem linhas/bordas duras, ícones alinhados pixel a pixel, triângulo da dock removido.
- **Dock Modular Estilo Opera:** modos **Retrátil**, **Fixo** e **Dock Inferior** (esquerda/direita), Web Panels persistentes sem recarregar ao trocar de lado, rKoon Studio com biblioteca SVG e upload de SVG próprio.
- **Split View por Arraste (estilo Opera/Brave, 2–4 páginas):** arraste uma aba sobre a área da página (Esquerda/Direita 50/50, Topo/Base 50/50, Grade 1+2 e 2×2), divisor fracional exato, saída em 1 clique na divisória, `×` individual no hover e auto-hide em 2,5s.
- **Central de Exposição & Privacidade (0→3):** `Exposto`, `Equilibrado`, `Blindado` e `Fantasma`, AdGuard Shield nativo (209k domínios + timeout de atualização), limpeza de dados e permissões por site.
- **rKoon VPN Integrada sobre Proxy Tor + Caixa Preta DarKoon:** Tor Expert Bundle 16.0.4 empacotado, ativação automática ao entrar em `.onion` ou `-tor` até o fim da sessão, idioma `en-US` automático, seletor de país de saída (`--ExitNodes`), rotação de circuito/IP em 1 clique (`IsolateSOCKSAuth`), verificação de IP, proxy upstream opcional e limpeza total em `last-pb-context-exited`.
- **Atalhos Nativos `-` e `-help`:** 61 atalhos em 8 categorias, logo real do site no lugar do `[G ⌄]` da URLBar, dicionário pesquisável e fallback inteligente (`-32 graus é quente?` busca normalmente).
- **Módulos Extras:** Force Dark Mode nativo (`JSWindowActor` + blacklist botão direito + conversor rápido), Music Player (Dock/Toolbar/Popout/Auto-Pause/Sleep Timer), Workspaces (`Alt+1..4`), Auto-Sleep de abas, Easy Files (`Ctrl+Shift+E`), Snapshot (`Ctrl+Shift+S`) e Motor de Layout Livre (`rkoon-setup.json`).
- **CI/CD & Open Source:** `LICENSE` (MPL-2.0), `NOTICE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `configs/mozconfig.*`, `.github/workflows/release.yml` e `scripts/package_release.py`.
