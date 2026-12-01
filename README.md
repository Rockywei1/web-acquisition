<p align="center">
  <img src="assets/logo.png" alt="web-acquisition" width="720">
</p>

# web-acquisition

An Agent Skill (`SKILL.md` + composable protocol, browser-stealth, request-signing, streaming, and ETL playbooks) for domain-agnostic, production-grade **web data acquisition**—covering TLS/HTTP2 protocol parity, hardened browser automation, JavaScript/WebAssembly request-signing reproduction, real-time WebSocket/SSE/gRPC-Web binary streams, and offline-testable ETL pipelines.

It forces coding agents to build from verified network and document artifacts instead of fabricating endpoints, selectors, signing formulas, or wire layouts—enforcing deterministic escalation ladders, mandatory credential redaction, and phased verification gates before advancing.

## What It Enforces

When generating scrapers, protocol clients, JS signers, WebSocket consumers, or ETL parsers, LLMs fail in predictable ways (looping endlessly on blocked requests, leaking secrets into logs, hallucinating CSS selectors, or shipping untestable monoliths). `web-acquisition` turns those failure modes into explicit engineering gates:

- **Deterministic escalation ladder (2-attempt auto-escalation)**: Always starts at the lowest-overhead layer that retrieves valid data (`curl_cffi` direct HTTP before browser automation). If a layer fails to clear a block or match a signing vector after **2 targeted fix attempts**, it stops patching that tier and escalates cleanly:
  - *Transport*: `Direct curl_cffi` -> `Hybrid Browser Token Harvester + Sticky Proxy` -> `Full Hardened Browser (Camoufox / Patchright)`
  - *Signing*: `Pure Python Port` -> `Isolated Node.js Proxy Sandbox` -> `Live Browser RPC Bridge`
- **Artifact-first & zero fabricated target data**: Prohibits inventing endpoints, query parameters, JSON keys, CSS selectors, cryptographic constants, or binary offsets. Requires at least one concrete artifact (`cURL`, HAR excerpt, raw JSON/HTML, WS hex/base64 frames, JS call-stack snippet, or local PDF) before coding, marks any inferred mapping `# UNVERIFIED`, and enforces flat module layouts (`client.py`, `session.py`, `signer.py`, `models.py`, `parser.py`, `storage.py`).
- **Canonical data contracts, global pacing & mandatory redaction**: Shares strict Pydantic schemas across every layer—`IdentityProfile` (atomic binding of proxy env var, TLS profile, UA, `sec-ch-ua`, locale, timezone, cookie jar, TTL, and rate limits) and `RawSnapshot` (Phase 1 -> Phase 2 handoff envelope in `data/raw/`). Enforces per-identity concurrency caps, `max_rps` + jitter, split connect/read timeouts, bounded exponential backoff, structured error diagnostics (banning bare `except Exception: pass`), and strict `"[REDACTED]"` scrubbing of `Authorization`, `Cookie`, `Set-Cookie`, API tokens, and proxy `user:pass@` credentials before writing logs, metadata, or quarantine files.
- **Three-layer composable routing**: Combines **Layer 1 Core** (`SKILL.md`), **Layer 2 Acquisition & Protocol** (Primary A `transport-and-stealth.md` for HTTP/WAF/SPA, Primary B `realtime-and-binary.md` for WS/SSE/gRPC-Web/binary streams, plus optional Add-on `js-signing-and-rpc.md` for dynamic request signing/payload decryption), and mandatory **Layer 3 ETL & Storage** (`etl-and-storage.md`) for every task.
- **Transport parity, WAF triage & hardened browser stealth**: Aligns JA3/JA4/HTTP2 fingerprints with `curl_cffi` `AsyncSession`, enforces immutable `IdentityProfile` sticky-IP cookie affinity across Cloudflare, Akamai, DataDome, and PerimeterX, defaults to `camoufox` (C++-patched Firefox, zero CDP leak) with `patchright` strictly for Chromium-only APIs, bans fragile `playwright-stealth` shims, captures underlying network responses first, and abstracts challenge solving behind a `ChallengeSolver` protocol with a zero-cost local headed fallback.
- **JS/WASM signing reproduction & golden-vector parity (`Gate 1A`)**: Localizes signing calls via DevTools Initiator/XHR breakpoints, cleans up Webpack/minified bundles programmatically with Babel AST passes before analysis, uses an ES6 `Proxy` dependency logger in a long-lived Node.js sidecar when needed, and requires byte-for-byte `pytest` parity against captured HAR golden vectors before live probing.
- **Resilient real-time & binary stream decoding**: Classifies captured WS/SSE/gRPC-Web frames in strict order (sub-protocol framing -> `gzip`/`zlib`/raw deflate/`zstd`/`brotli` magic bytes -> struct/Protobuf/MessagePack/CBOR/BSON/JSON), enforces RFC 6455 + application heartbeats, stale-feed watchdogs, bounded backoff with subscription replay, sequence gap diagnostics with REST backfill hooks, and producer-consumer `asyncio.Queue` backpressure isolation.
- **Pure offline ETL, Pydantic v2 quarantine & pluggable storage**: Keeps `parser.py` 100% network-free, prioritizes embedded SSR JSON (`__NEXT_DATA__`, `__NUXT__`, `application/ld+json`) before semantic `selectolax` selectors and `pdfplumber`+`pymupdf` tables with checksum reconciliation, validates strictly with Pydantic v2 (`ConfigDict(extra="ignore")`) routing schema drift to `QuarantineEntry` JSONL files rather than silent coercion, normalizes all timestamps to UTC and monetary values to `Decimal`, and supports three idempotent storage profiles (SQLite WAL upserts, point-in-time SQLite WAL + atomic `polars` Parquet, and SHA-256 content-addressed document archives) with `pipeline_checkpoints` resume.
- **Phased execution & track-aware verification gates**: Advances strictly one Phase per turn (`Phase 0` triage -> conditional `Phase 1A` signing parity -> `Phase 1B` live capture probe with semantic non-empty / 3-frame stream assertions -> `Phase 2` offline `pytest` ETL + quarantine gate -> `Phase 3` idempotent batch resume or local mock WebSocket resilience suite), outputting a concise file tree, copy-pasteable verification command, and explicit failure/escalation triggers on every delivery.

## Repository Layout

```text
.
├── LICENSE                                      # MIT License
├── README.md
├── SKILL.md                                     # Core rules: escalation ladder, anti-hallucination, IdentityProfile/RawSnapshot contracts, routing & phase gates
├── assets/
│   └── logo.png                                 # Project banner logo
└── references/
    ├── transport-and-stealth.md                 # Layer 2A — curl_cffi TLS/H2 parity, hybrid token harvesting, Camoufox/Patchright stealth, WAF matrix & ChallengeSolver
    ├── js-signing-and-rpc.md                    # Layer 2B Add-on — Call-stack tracing, Webpack/Babel AST cleanup, 3-tier signing ladder (Python/Node Proxy/Browser RPC) & Gate 1A
    ├── realtime-and-binary.md                   # Layer 2C — Wire-format classification (compression/Protobuf/MsgPack), resilient async WS/SSE/gRPC-Web & mock stream Gate 3
    └── etl-and-storage.md                       # Layer 3 (Mandatory) — Offline RawSnapshot parsing, HTML/PDF extraction, Pydantic v2 QuarantineEntry, SQLite WAL & atomic Parquet
```

## Installation

Repository: `https://github.com/Rockywei1/web-acquisition`

Each one-command installer clones (or fast-forward updates) the skill into `~/.agents/skills/web-acquisition` and installs it across **Claude Code**, **OpenAI Codex CLI**, **Google Gemini CLI**, **Google Antigravity (IDE / App / CLI)**, **Cursor CLI**, and **OpenCode CLI** (symlinks on macOS/Linux; mirrored directories via `robocopy` on Windows).

### macOS & Linux (One-Command Install)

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
  "$HOME/.cursor/skills/web-acquisition" \
  "$HOME/.config/opencode/skills/web-acquisition" \
  "$HOME/.gemini/antigravity/skills/web-acquisition" \
  "$HOME/.gemini/antigravity-cli/skills/web-acquisition" \
  "$HOME/.gemini/config/skills/web-acquisition" \
  "$HOME/.codex/skills/web-acquisition"
do
  mkdir -p "$(dirname "$dst")"
  if [ -L "$dst" ]; then
    rm "$dst"
  elif [ -e "$dst" ]; then
    rm -rf "$dst"
  fi
  ln -s "$src" "$dst"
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
    & robocopy $src $dst /MIR /XD .git /NFL /NDL /NJH /NJS /NC /NS | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "robocopy failed for $dst with exit code $LASTEXITCODE"
    }
    Write-Host "[OK] $dst <= $src"
}
```

## Single-Default Tech Stack & Extending

- **Pinned baseline (`Python 3.11+`, full Type Hints, `ruff` + `pyright` clean)**:
  - *HTTP & TLS/H2 parity*: `curl_cffi` (`AsyncSession`) + `tenacity`
  - *Hardened browser automation*: `camoufox` (primary, zero CDP leak), `patchright` (Chromium-only fallback)
  - *Real-time & binary streaming*: `websockets` (or `curl_cffi` WebSocket when HTTP Upgrade requires TLS parity)
  - *Parsing & schema validation*: `selectolax` (HTML), `pdfplumber` + `pymupdf` (PDF), `pydantic` v2 (schema & quarantine gate)
  - *Idempotent storage*: Built-in `sqlite3` (WAL mode) + `polars` (atomic Parquet exports)
  - *JS signing & AST cleanup (Add-on only)*: Node.js LTS + `@babel/parser`, `@babel/traverse`, `@babel/generator`
- **Extending**: Add a new acquisition protocol, signing strategy, or storage playbook as a standalone file under `references/` and register its routing trigger in **Section 4** of [SKILL.md](SKILL.md). Keep every new reference aligned with the canonical `IdentityProfile` and `RawSnapshot` contracts so phases compose without field drift.

## License

Released under the [MIT License](LICENSE).
