# Estudo Intensivo de Cibersegurança — rKoon & DarKoon Browser

**Versão:** 2.0 (Gecko 164 Hardened Architecture)  
**Escopo:** Navegação `.onion` & Clearnet, Proteção do Usuário e de Dados, Detecção Local de Phishing e Rastreadores, Compatibilidade vs Regras Estritas, Cofre de Senhas, Controle de Downloads, Roteamento Tor + VPN Exclusivo do Navegador e Controles Temporários (*Só nesta sessão*) vs Permanentes.

---

## 1. Sumário Executivo e Modelo de Ameaças (Threat Model)

O **rKoon & DarKoon Browser** adota uma arquitetura de **defesa em profundidade com isolamento duplo**:

- **Modo Normal (`rKoon`):** Preserva usabilidade cotidiana, extensões, tema, idioma do usuário e compatibilidade web, mantendo Tor + VPN ativos por padrão dentro do Gecko e oferecendo escalonamento progressivo de segurança (*Exposto → Equilibrado → Blindado → Fantasma*) além de controles granulares **Só nesta sessão** vs **Permanente**.
- **Modo Anônimo / Fantasma (`DarKoon Burner`):** Opera em diretório de perfil efêmero totalmente isolado (`vaults/burner-live-<id>`), com chave criptográfica única, idioma `en-US`, zero conta/sincronização, blindagem *Fantasma*, bloqueio total de downloads, bloqueio de WebRTC, proteção contra fingerprinting (RFP + letterboxing) e destruição forense garantida no encerramento.

### Atores de Ameaça Considerados
1. **Rastreadores comerciais, data brokers e CNAME cloaking:** Correlação entre sessões e perfis comportamentais via cookies de terceiros, beacons, parâmetros de rastreamento (`utm_*`, `fbclid`, `gclid`) e scripts de telemetria.
2. **Operadores maliciosos em redes `.onion` e Clearnet:** Phishing por clones `.onion` v3, ataques de homógrafo IDN (`xn--`), ofuscação por userinfo (`@`), typosquatting de marcas, payloads executáveis e exploração de vazamento de IP real.
3. **Adversários locais / acesso físico / malware em espaço de usuário:** Exfiltração em texto claro de `logins.json` via exportação CSV, sessões destrancadas deixadas abertas em `about:logins`, e contaminação entre identidade normal e sessão anônima.
4. **Regressão silenciosa de postura de segurança:** Desativação permanente acidental de HTTPS-Only, ETP ou bloqueadores ao contornar um único site quebrado.

---

## 2. Ameaças Específicas a Conteúdos `.onion` e Vetores de Vazamento

Serviços `.onion` v3 operam dentro da rede Tor (chaves Ed25519 de 56 caracteres base32), o que protege o transporte e oculta o IP de rede, mas **não protege automaticamente o navegador contra vazamentos da camada de aplicação ou engano visual**.

| Vetor de Vazamento / Ataque | Mecanismo Técnico | Risco | Contramedida Implementada no rKoon / DarKoon |
|---|---|---|---|
| **Vazamento DNS (Clearnet DNS Leak)** | Resolução local de `.onion` ou clearnet via DNS do SO/ISP antes do proxy SOCKS5 | Exposição de todos os domínios visitados ao ISP/rede local | `network.proxy.socks_remote_dns = true` + `network.trr.mode = 5` (DoH externo desligado) + flag `TRANSPARENT_PROXY_RESOLVES_HOST` no `nsIProxyInfo` |
| **Vazamento WebRTC (ICE / STUN / mDNS)** | Negociação P2P descobrindo IP público real e IPs da LAN via servidores STUN/TURN | Desanonimização imediata mesmo atrás de Tor/VPN | **Normal (Equilibrado):** `media.peerconnection.ice.proxy_only_if_behind_proxy = true` + `ice.default_address_only = true`. **Blindado / Fantasma / DarKoon:** `media.peerconnection.enabled = false` |
| **Pré-conexões Especulativas & IPv6** | `link rel=prefetch`, DNS prefetch, Predictor e sockets IPv6 contornando o proxy SOCKS5 | Vazamento de metadados de intenção e tráfego fora do túnel | `network.dns.disableIPv6 = true`, `network.dns.disablePrefetch = true`, `network.predictor.enabled = false`, `network.http.speculative-parallel-limit = 0` |
| **Fail-over para Conexão Direta** | Queda momentânea do daemon Tor fazendo o navegador cair para conexão direta | Exposição silenciosa do IP real durante falha do túnel | `network.proxy.failover_direct = false` quando *Fail-Closed* ativo (`extensions.rkoon.tor.failClosed = true`) |
| **Protocolos Externos (`mailto:`, `magnet:`, `smb://`, `file://`)** | Página `.onion` invocando manipulador do Windows que abre socket fora do navegador | Conexão direta do SO (ex.: cliente torrent/email ou SMB NTLM hash leak) | `network.protocol-handler.warn-external-default = true` + bloqueio estrito no modo DarKoon Burner |
| **Correlação por Idioma & Fingerprinting** | `Accept-Language`, `Intl`, fuso horário, canvas/WebGL, resolução de janela | Correlação entre identidade Normal (`pt-BR`) e sessões `.onion` | Desacoplado no Normal para não quebrar uso diário; ativado no **DarKoon Burner** e nível **Fantasma** (`en-US`, `privacy.resistFingerprinting = true`, `letterboxing = true`) |
| **Clones Maliciosos `.onion` & Phishing** | Endereços v3 de 56 caracteres são impossíveis de memorizar; atacantes servem clones com formulários adulterados ou links falsos | Roubo de credenciais, chaves PGP e carteiras | Detector local `onionGuard` (aviso contextual em clones suspeitos/HTTP sem confiança prévia, homógrafos e formulários suspeitos) sem enviar a URL `.onion` para nenhuma API externa |

### Princípio Crítico: Zero Lookup Remoto de URLs
Muitos navegadores consultam APIs externas (ex.: SafeBrowsing v4 prefixos ou serviços cloud de reputação). Em navegação `.onion` e de cibersegurança, **qualquer consulta remota contendo URL ou hash de URL `.onion` constitui vazamento de metadados**. Portanto, o motor de detecção de phishing e rastreadores do rKoon opera **100% localmente** em memória e arquivos locais do cofre.

---

## 3. Proteção do Usuário e dos Dados (Isolamento de Cofres e Criptografia)

### 3.1 Isolamento Físico e Criptográfico entre Cofres
- **Cofre Normal (`vaults/normal/`):** Perfil independente do Firefox Nightly do sistema (`hy7qm3jf.default-nightly` nunca é alterado). Dados sensíveis do rKoon são cifrados com **AES-256-GCM** cuja chave de 256 bits é selada via **Windows DPAPI** (`CryptProtectData` / `vault.key.dpapi`).
- **Cofre DarKoon Burner (`vaults/burner-live-<session>/`):** Clonado a partir de `burner-template/` limpo (zero histórico, zero cookies, zero extensões de usuário, zero bookmarks privados, `identity.fxaccounts.enabled = false`, `services.sync.enabled = false`, idioma `en-US`). Ao encerrar, executa `Services.clearData`, finaliza `tor.exe` da instância e sobrescreve + remove o diretório efêmero.
- **Isolamento de Processo:** Execução com `--no-remote --profile "<vault>"`, impedindo IPC cruzado ou compartilhamento de cache/memória entre Normal e Burner.

### 3.2 Hardening do Cofre de Senhas (`password-guard.uc.js`, `policies.json`, `patch_omni_security.py`)
1. **Senha-Mestra Obrigatória (Primary Password):**
   - `policies/policies.json` fixa `"PrimaryPassword": true`, bloqueando remoção pela política corporativa do Gecko.
   - `password-guard.uc.js` verifica `LoginHelper.isPrimaryPasswordSet()`. Enquanto não estiver configurada no Modo Normal, `signon.rememberSignons` é bloqueado e qualquer acesso a `about:logins` é interceptado para solicitar a definição via `changemp.xhtml`. No DarKoon Burner, o gerenciador de senhas e autopreenchimento permanecem permanentemente desativados.
2. **Bloqueio Automático por Inatividade (Auto-Lock + Limpeza DOM):**
   - Monitora ociosidade combinando `nsIIdleService` com eventos de atividade DOM (`mousemove`, `keydown`, `mousedown`) com tempo configurável (`extensions.rkoon.password.idleLockMinutes`, padrão 5 min).
   - Ao atingir o limite: invoca `token.logoutSimple()` em `@mozilla.org/security/internalkeytoken;1` (`nsIPKCS11Token`), expira sessões de reautenticação e **obscurece + recarrega todas as abas abertas de `about:logins`** via `RKoonAboutLoginsGuard` para que senhas já descriptografadas não permaneçam no DOM.
3. **Proibição Absoluta de Exportação em Texto Claro:**
   - Patch em `omni.ja` nos módulos `AboutLoginsParent.sys.mjs` (`#exportPasswords()`) e `LoginExport.sys.mjs` (`exportAsCSV()`), rejeitando qualquer exportação CSV diretamente na camada privilegiada.
   - Ator secundário `RKoonAboutLoginsGuard` (`RKoonShieldChild.sys.mjs`) remove os itens de menu `.menuitem-export` do shadow DOM de `menu-button` em `about:logins` sem sobrescrever o ator nativo `"AboutLogins"`.

---

## 4. Detecção Local de Phishing e Rastreadores (`security-detectors.uc.js`)

### 4.1 Subdetectores de Phishing (100% Locais)
1. **`homograph` (Ataques IDN / Punycode / Scripts Mistos):**
   - Detecta prefixos `xn--` ou mistura de alfabetos Unicode (ex.: Cirílico `а`, `е`, `о`, `р`, `с`, `х` ou Grego misturados com Latino) que imitam domínios legítimos.
2. **`heuristic` (Heurística Estrutural e Typosquatting):**
   - Presença de `@` (*userinfo spoofing*: `https://banco.com@atacante.tld`).
   - Acesso via IP literal (`http://192.168...` ou IP público) com caminhos de login (`/login`, `/signin`, `/wallet`, `/auth`, `/verify`).
   - Portas incomuns com palavras-chave de autenticação, excesso de subdomínios (`login.seguro.banco.com.evil.tld`), e distância de Levenshtein ≤ 2 ou substituição visual (`rn`→`m`, `0`→`o`, `1`→`l`, `vv`→`w`) contra marcas populares e serviços críticos.
3. **`blocklist` (Lista Local de Domínios Maliciosos):**
   - Base local embarcada + `chrome/filters/phishing-domains.json` + entradas customizadas pelo usuário, avaliada por sufixo de domínio em tempo $O(d)$.
4. **`onionGuard` (Proteção Específica `.onion`):**
   - Detecta endereços `.onion` inválidos/truncados, clones suspeitos tentando imitar marcas clearnet conhecidas, presença de `@` em `.onion` e alerta contextual para serviços `.onion` em HTTP simples quando há indício de spoofing.

### 4.2 Intersticial Seguro (Zero `innerHTML`)
Quando um subdetector dispara em navegação de documento (`TYPE_DOCUMENT`), o canal `nsIHttpChannel` é **cancelado antes de qualquer transmissão de rede** (`Cr.NS_ERROR_ABORT`). Uma tela intersticial local gerada estritamente via DOM seguro (`createElementNS` + `textContent`) exibe o motivo exato, o subdetector responsável e 4 ações claras:
- **Voltar em Segurança** (`goBack` ou `about:newtab`)
- **Desabilitar para este site** (adiciona o domínio à allowlist de phishing do cofre)
- **Desabilitar este detector** (desliga apenas o subdetector específico, ex.: `homograph`, preservando os demais)
- **Prosseguir (Só nesta sessão)** (bypass efêmero em `Set` de memória, descartado ao reiniciar)

### 4.3 Detector de Rastreadores & Limpeza de Parâmetros de URL
- **Motor de Rede & Regras ABP (`shield.uc.js`):** Suporta regras `||dominio^`, exceções `@@||dominio^`, modificadores `$third-party`, `$script`, `$image`, `$stylesheet`, `$xmlhttprequest`, `$subdocument`, `$font`, `$media`, `$domain=a|~b`, além de regras cosméticas `##seletor` / `#@#seletor` injetadas via `RKoonShieldChild.sys.mjs`.
- **Remoção de Parâmetros de Rastreamento (`queryStrip`):** Remove automaticamente `utm_*`, `fbclid`, `gclid`, `dclid`, `gbraid`, `wbraid`, `mc_cid`, `mc_eid`, `igshid`, `yclid`, `_hsenc`, `_hsmi`, `mkt_tok`, `si` antes do envio da requisição HTTP (`channel.redirectTo`), com opção de pausa por site ou por regra/parâmetro.

---

## 5. Regras Rigorosas que Quebram Sites vs Design de Contorno Seguro

Segurança sem ergonomia induz o usuário a desligar toda a proteção permanentemente. A tabela abaixo mapeia as quebras mais comuns e o mecanismo de contorno seguro adotado:

| Proteção Rigorosa | O que Pode Quebrar em Sites Comuns | Estratégia de Equilíbrio & Contorno Seguro |
|---|---|---|
| **`$third-party` / `$script` agressivo** | Login SSO/OAuth (Google, Microsoft, GitHub), CAPTCHAs (Turnstile, hCaptcha), players de vídeo e gateways de pagamento | Modo **Equilibrado** no Normal; botão 1-clique *"Pausar neste site"* no popover do Shield; exceção específica `@@\|\|dominio^` gerada direto da lista de bloqueados na aba |
| **`privacy.resistFingerprinting` (RFP)** | Tema escuro automático (`prefers-color-scheme`), editores Canvas (Figma/Canva), fuso horário local e bordas *letterboxing* | Desligado no Modo Normal (*Equilibrado*/*Blindado*), ativado apenas em **Fantasma** e **DarKoon Burner**; toggle individual reversível por sessão |
| **Bloqueio de WebRTC (`media.peerconnection.enabled = false`)** | Google Meet, Discord, Zoom Web, WhatsApp Web chamadas | No Normal (*Equilibrado*), mantém WebRTC funcional porém restrito ao proxy (`proxy_only_if_behind_proxy = true`); desativado em **Blindado/Fantasma/DarKoon** |
| **HTTPS-Only Estrito (`dom.security.https_only_mode`)** | Servidores locais (`localhost`), intranets corporativas, `.onion` HTTP | Normal usa `https_first = true` + `bypassLan = true` no Tor; **HTTPS-Only** opcional por sessão ou permanente |
| **Detector Homograph / Heuristic** | Domínios IDN legítimos (ex.: empresas brasileiras/europeias com acentos) ou portais internos com portas customizadas | Bypass em 1 clique direto no intersticial: por site, por subdetector (`homograph`/`heuristic`/`onionGuard`) ou somente para a sessão atual |
| **Remoção de Query Params (`queryStrip`)** | Links assinados ou tokens temporários raros que reutilizam nomes como `ref` | Lista focada em parâmetros conhecidos de marketing (`utm_*`, `fbclid`, `gclid`, etc.), com desativação por parâmetro/regra ou por site |

---

## 6. Controle de Downloads (`download-guard.uc.js`)

- **DarKoon Burner (Bloqueio 100%):**
  - Intercepta **duas camadas**: `Downloads.getList(Downloads.ALL)` (capturando inclusive downloads sintéticos `blob:` e `data:` gerados por JavaScript, executando `cancel()`, `removePartialData()` e `list.remove()`) **e** `http-on-examine-response` (cancelando respostas com `Content-Disposition: attachment` ou MIME binário forçado antes mesmo da criação do arquivo temporário).
- **Modo Normal (Guarda de Arquivos de Risco):**
  - Lista de alto risco: `.exe`, `.msi`, `.msix`, `.bat`, `.cmd`, `.ps1`, `.psm1`, `.vbs`, `.vbe`, `.js`, `.jse`, `.wsf`, `.wsh`, `.scr`, `.hta`, `.lnk`, `.iso`, `.img`, `.vhd`, `.vhdx`, `.dll`, `.sys`, `.reg`, `.pif`, `.cpl`, `.jar`, `.com`, `.scf`, `.url` e extensões duplas camufladas (ex.: `fatura.pdf.exe`).
  - Ao detectar, o download é **imediatamente cancelado e o `.part` removido** antes de ganhar permissão de escrita final; apenas após confirmação explícita do usuário no diálogo de risco o download é recriado (`Downloads.createDownload` + `start()`).

---

## 7. Roteamento Tor + VPN Exclusivo do Navegador

- Implementado integralmente no stack de rede do Gecko via `nsIProtocolProxyChannelFilter` + processo filho `tor.exe` isolado por cofre (porta `9050` no Normal, `9052` no DarKoon Burner, com `IsolateSOCKSAuth` e rotação de nonce por circuito).
- **Zero interferência no Windows:** Nunca altera `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings`, WinHTTP ou interfaces RAS/VPN do sistema operacional.
- **Ativo por padrão** em ambos os modos até desligamento manual pelo usuário, com suporte a upstream proxy (`socks5://` ou `https://`) para encadeamento VPN→Tor e bypass configurável para `localhost`/LAN no Modo Normal.

---

## 8. Controles "Só nesta sessão" vs "Permanente" (`security-session.uc.js` + `config.js`)

Para impedir que alterações emergenciais (ex.: desativar HTTPS-Only ou proteção contra fingerprinting para abrir um sistema legado) enfraqueçam o navegador para sempre:

1. **Aplicar "Só nesta sessão":**
   - Grava `{ pref, originalValue, type }` em `<ProfD>/session-overrides.json` **somente se `pref` ainda não estiver registrada** — garantindo que múltiplas alternâncias durante a mesma sessão preservem sempre o valor original pré-sessão verdadeiro.
   - Reverte todas as preferências gravadas no encerramento (`quit-application` e `AsyncShutdown.profileBeforeChange`) e também de forma **crash-safe** no próximo início via `config.js` antes da restauração de abas.
2. **Aplicar "Permanente":**
   - Remove eventual pendência da preferência em `session-overrides.json` e grava definitivamente no perfil do cofre ativo.
