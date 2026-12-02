<p align="center">
  <img src="assets/logo.png" alt="web-acquisition" width="720">
</p>

# web-acquisition

An explicit-invocation Agent Skill (`SKILL.md` + composable HTTP/2 session, request-serialization, streaming, and offline ETL manuals + deterministic AST/Proxy scripts) for production-grade **web data acquisition**.

To prevent implicit context bloat or unintended background triggers, `web-acquisition` enforces manual-only activation (`disable-model-invocation: true` and `allow_implicit_invocation: false`). Load it on demand via `/web-acquisition` (Claude Code, Google Antigravity, Gemini CLI, Cursor, OpenCode) or `$web-acquisition` (OpenAI Codex CLI).

## Slash Command Modes

`/web-acquisition` (`$web-acquisition` in Codex CLI) avoids every built-in CLI slash command across Claude Code, Codex CLI, Gemini CLI, Antigravity, Cursor, and OpenCode, while supporting three-tier execution pacing and direct mode routing:

| Invocation | Target Workflow |
| :--- | :--- |
| `/web-acquisition triage <target>` | Run Phase 0 surface discovery (SSR JSON, feeds, direct endpoints), execute at most one bounded read-only probe for unauthenticated public URLs, and lock pacing, protocol, and storage profiles |
| `/web-acquisition standard <target>` | Run the **2-Turn Standard Track** for conventional REST, GraphQL, or paginated APIs without Phase 1A signing (`Turn 1: Phase 0 + 1B` live capture; `Turn 2: Phase 2 + 3` offline ETL, SQLite/Parquet storage, and Gate 2/3 tests) |
| `/web-acquisition http <target>` | Route to Layer 2A (`references/http-and-session.md`) for `curl_cffi` HTTP/2 consistency, `SessionProvider` lifecycle, or managed browser network capture |
| `/web-acquisition sign <artifact>` | Route to Layer 2B (`references/js-signing-and-rpc.md`) on the Stepwise Full Track for Babel AST cleanup, stateful `RequestMiddleware` reproduction, and Gate 1A golden-vector parity |
| `/web-acquisition stream <target>` | Route to Layer 2C (`references/realtime-and-binary.md`) for WebSocket, SSE, gRPC-Web, and compressed/binary frame consumers |
| `/web-acquisition etl <snapshot_or_doc>` | Route to Layer 3 (`references/etl-and-storage.md`) for network-free HTML/JSON/PDF parsing, Pydantic v2 quarantine, and SQLite WAL / Parquet storage |
| `/web-acquisition oneshot <public_url_or_doc>` | Run the **1-Turn Fast-Track** (`Phase 0 + Phase 1B + Phase 2` in one pass) strictly for unauthenticated single-endpoint static HTML, JSON, or local PDF targets |

## Execution Architecture

```text
Phase 0: Surface Discovery, Pacing Selection (oneshot | standard | full) & Public Probe
   │
   ═══► GATE 0: Lock Pacing Tier, Protocol Track, Storage Profile & Grounded Artifacts
   │
   ├──► Phase 1A (Full Track / sign): RequestMiddleware Parity (Python ─► Node Sidecar ─► Browser RPC)
   │       └──► GATE 1A: Offline Golden-Vector pytest Parity
   │
   ▼
Phase 1B: Rate-Limited Acquisition & RawSnapshot Capture (Standalone or Single-Writer 128 MB Packs)
   │       ├── Semantic Sentinel Assertion (Content-Type + Domain Key + Count > 0)
   │       └── Hard Gate-Stop (401/403/Verification ──► GateBlockedError ──► SessionProvider)
   │
   ▼
Phase 2: Pure Network-Free ETL (selectolax / pdfplumber / pymupdf / Pydantic v2 + SHA-256 Check)
   │       └──► GATE 2: Offline pytest + UTC/Decimal Fidelity + Malformed QuarantineEntry Routing
   │
   ▼
Phase 3: Idempotent Persistence & Crash-Safe Resilience
           ├── Batch : SQLite WAL Upserts + Daily Atomic Parquet + Lease-Safe crawl_frontier
           └── Stream: Mock WS Disconnect Replay + Sequence Gap Diagnostics + Bounded Queue Backpressure
```

## Core Engineering Pillars

- **Manual-only activation & three-tier execution pacing**: Ships with `disable-model-invocation: true` (`SKILL.md`) and `policy.allow_implicit_invocation: false` (`agents/openai.yaml`). Matches workflow ceremony to task complexity via `oneshot` (1 turn), `standard` (2 turns for routine paginated APIs, paired with a 5-point anti-decay invariant checklist), and stepwise `full` mode.
- **Full-matrix `IdentityProfile` validation & protocol-split header rules**: Validates browser family, major version, mobile suffix (`_android` / `_ios`), and `Sec-CH-UA` presence plus version parity across `chrome*`, `edge*`, `firefox*`, and `safari*` profiles via Pydantic v2. Distinguishes HTTP/2 pseudo-header ordering (lowercase wire names per RFC 9113) from HTTP/1.1 and RFC 6455 WebSocket Upgrade header casing preservation.
- **Clean `SessionProvider` & `GateBlockedError` boundary**: Decouples transport mechanics from credential and verification gates. Automated workers halt cleanly on `401`/`403`, login redirects, or interactive human-verification gates (`GateBlockedError`) and delegate session acquisition to a pluggable `SessionProvider` (pre-authorized cookie jars, visible-UI manual human login, or external enterprise providers).
- **2-attempt auto-escalation circuit breaker**: Eliminates endless agent patch loops by escalating cleanly after 2 failed fix attempts across both transport (`Direct curl_cffi` -> `SessionProvider + Engine-Matched curl_cffi` -> `Managed Browser Response Capture`) and serialization (`Pure Python` -> `Node.js Sidecar` -> `Live Browser RPC`).
- **Deterministic AST cleanup & proxy dependency tracing**: Bundles pinned Babel 8 dependencies (`scripts/package.json`) with `scripts/ast_cleanup.mjs` (literal unescaping, constant folding, dead-branch pruning) and zero-dependency `scripts/env_proxy_tracer.mjs` (recursive ES6 `Proxy` global access reporting) alongside a stateful `RequestMiddleware` contract supporting `on_response` header synchronization.
- **Single-writer pack snapshots, lease-safe frontier & daily Parquet shards**: Serializes 128 MB append-only pack writes through a dedicated single-writer `asyncio.Queue` coroutine to prevent offset corruption, reclaims crashed worker tasks via `lease_expires_at_utc` in `crawl_frontier`, and exports deterministic `day=DD.parquet` shards from deduplicated SQLite WAL rows to eliminate monthly write amplification while preserving Gate 3 re-run idempotency.

## Repository Layout

```text
.
├── LICENSE
├── README.md
├── SKILL.md
├── agents/
│   └── openai.yaml
├── assets/
│   └── logo.png
├── references/
│   ├── etl-and-storage.md
│   ├── http-and-session.md
│   ├── js-signing-and-rpc.md
│   └── realtime-and-binary.md
└── scripts/
    ├── ast_cleanup.mjs
    ├── env_proxy_tracer.mjs
    └── package.json
```

## Installation

Repository: `https://github.com/Rockywei1/web-acquisition`

Each one-command installer clones (or fast-forward updates) the skill into `~/.agents/skills/web-acquisition` and installs only runtime skill files across **Claude Code**, **OpenAI Codex CLI**, **Google Gemini CLI**, **Google Antigravity (IDE / App / CLI)**, **Cursor CLI**, and **OpenCode CLI** (excluding `.git`, `assets/`, `README.md`, and `LICENSE`).

### macOS & Linux

```bash
bash -c '
set -euo pipefail
src="$HOME/.agents/skills/web-acquisition"
if [ -d "$src/.git" ]; then
  git -C "$src" pull --ff-only
else
  mkdir -p "$(dirname "$src")"
  git clone https://github.com/Rockywei1/web-acquisition.git "$src"
fi

for dst in \
  "$HOME/.claude/skills/web-acquisition" \
  "$HOME/.codex/skills/web-acquisition" \
  "$HOME/.gemini/skills/web-acquisition" \
  "$HOME/.gemini/antigravity/skills/web-acquisition" \
  "$HOME/.gemini/antigravity-cli/skills/web-acquisition" \
  "$HOME/.gemini/config/skills/web-acquisition" \
  "$HOME/.cursor/skills/web-acquisition" \
  "$HOME/.config/opencode/skills/web-acquisition"
do
  rm -rf "$dst"
  mkdir -p "$dst"
  for item in "$src"/*; do
    name="$(basename "$item")"
    case "$name" in
      assets|README.md|LICENSE) continue ;;
    esac
    ln -s "$item" "$dst/$name"
  done
  printf "[OK] %s -> %s\n" "$dst" "$src"
done
'
```

### Windows PowerShell

```powershell
$ErrorActionPreference = "Stop"
$src = "$env:USERPROFILE\.agents\skills\web-acquisition"

if (Test-Path (Join-Path $src ".git")) {
    git -C $src pull --ff-only
    if ($LASTEXITCODE -ne 0) { throw "git pull failed with exit code $LASTEXITCODE" }
} else {
    $srcParent = Split-Path $src -Parent
    if (-not (Test-Path $srcParent)) {
        New-Item -ItemType Directory -Path $srcParent -Force | Out-Null
    }
    git clone https://github.com/Rockywei1/web-acquisition.git $src
    if ($LASTEXITCODE -ne 0) { throw "git clone failed with exit code $LASTEXITCODE" }
}

$targets = @(
    "$env:USERPROFILE\.claude\skills\web-acquisition",
    "$env:USERPROFILE\.codex\skills\web-acquisition",
    "$env:USERPROFILE\.gemini\skills\web-acquisition",
    "$env:USERPROFILE\.gemini\antigravity\skills\web-acquisition",
    "$env:USERPROFILE\.gemini\antigravity-cli\skills\web-acquisition",
    "$env:USERPROFILE\.gemini\config\skills\web-acquisition",
    "$env:USERPROFILE\.cursor\skills\web-acquisition",
    "$env:USERPROFILE\.config\opencode\skills\web-acquisition"
)

foreach ($dst in $targets) {
    $parent = Split-Path $dst -Parent
    if (-not (Test-Path $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $item = Get-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        [IO.Directory]::Delete($dst)
    }
    if (-not (Test-Path -LiteralPath $dst)) {
        New-Item -ItemType Directory -Path $dst -Force | Out-Null
    }
    & robocopy $src $dst /MIR /XD .git assets /XF README.md LICENSE /NFL /NDL /NJH /NJS /NC /NS | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "robocopy failed for $dst with exit code $LASTEXITCODE"
    }
    Write-Host "[OK] $dst <= $src"
}
```

### Quick Install via `skills` CLI

```bash
npx skills add Rockywei1/web-acquisition -g -y
```

## Pinned Tech Stack

- **HTTP & TLS/H2 Consistency**: `curl_cffi` (`AsyncSession`) + `tenacity`
- **Browser Automation & Network Capture**: `camoufox` (`AsyncCamoufox` with `asyncio.Lock` context serialization) or `patchright`
- **Real-Time & Binary Streaming**: `websockets` (or `curl_cffi` `AsyncSession.ws_connect`)
- **Parsing & Schema Gate**: `selectolax` (HTML), `pdfplumber` + `pymupdf` (PDF), `pydantic` v2 (`QuarantineEntry` routing)
- **Idempotent Storage**: `sqlite3` (WAL mode + lease-safe `crawl_frontier` queue) + `polars` 2.x (atomic `day=DD.parquet` shards)
- **AST Cleanup & Proxy Tracing**: Node.js LTS + `@babel/parser`, `@babel/traverse`, `@babel/generator`, `@babel/types` (`scripts/package.json`)

## License

Released under the [MIT License](LICENSE).
