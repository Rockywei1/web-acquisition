---
name: web-acquisition
description: >-
  Explicit-invocation workflow (/web-acquisition or $web-acquisition) for authorized web data
  acquisition, HTTP/2 session consistency, browser network capture, request serialization
  reproduction, WebSocket/binary stream decoding, and offline-testable ETL pipelines. Load ONLY
  when explicitly invoked by the user.
disable-model-invocation: true
user-invocable: true
license: MIT
metadata:
  version: "2.0.0"
  short-description: Deterministic web data acquisition, protocol clients, stream consumers, and offline ETL
  slash-command: /web-acquisition
---

# Universal Web Data Acquisition & Protocol Engineering (Core)

## 1. Explicit Slash Command Routing, Scope & Escalation Model

This skill disables implicit background auto-invocation (`disable-model-invocation: true` and `allow_implicit_invocation: false`). Activate it explicitly via `/web-acquisition` (Claude Code, Google Antigravity, Gemini CLI, Cursor, OpenCode) or `$web-acquisition` (OpenAI Codex CLI).

- **Slash Command Mode Routing (`/web-acquisition [mode] [target]`)**:
  When invoked with a leading mode keyword, route directly to the matching track after Phase 0 verification:
  - `triage <target>` — Run Phase 0 surface discovery, execute at most one read-only probe for unauthenticated public URLs, and lock acquisition plus storage profiles.
  - `http <target>` — Load [http-and-session.md](./references/http-and-session.md) for `curl_cffi` HTTP/2 consistency, `SessionProvider` lifecycle, or managed browser network capture.
  - `sign <artifact>` — Load [js-signing-and-rpc.md](./references/js-signing-and-rpc.md) for AST cleanup, `RequestMiddleware` reproduction, and Gate 1A golden-vector parity.
  - `stream <target>` — Load [realtime-and-binary.md](./references/realtime-and-binary.md) for WebSocket, SSE, gRPC-Web, and binary/compressed frame consumers.
  - `etl <snapshot_or_doc>` — Load [etl-and-storage.md](./references/etl-and-storage.md) for network-free HTML/JSON/PDF parsing, Pydantic v2 quarantine, and SQLite WAL / Parquet storage.
  - `oneshot <public_url_or_doc>` — Execute Fast-Track combined delivery (`Phase 0 + Phase 1B + Phase 2` in a single pass) strictly for unauthenticated single-endpoint static HTML, JSON, or local PDF targets.
- **Authorized Scope & Hard Gate-Stop Boundary**:
  - Build deterministic, maintainable, decoupled acquisition pipelines for public web endpoints, self-hosted staging testbeds, and user-authorized data sources.
  - **Mandatory Stop-on-Gate**: Never attempt to compute, click through, wait out, or invoke external solvers for CAPTCHA, interactive human-verification widgets, proof-of-work challenges, MFA prompts, or unauthorized access controls. On `401`/`403`, login redirects, or verification interstitials, raise `GateBlockedError`, pause the profile, and delegate authentication to `SessionProvider` (external pre-authenticated session injection or visible-UI manual human completion).
- **Surface Discovery & 2-Attempt Auto-Escalation**:
  - Inspect lowest-overhead structured surfaces first in Phase 0: embedded SSR state (`__NEXT_DATA__`, `__NUXT__`, `application/ld+json`), Sitemap/RSS feeds, and direct JSON/GraphQL endpoints before full browser rendering or RPC sidecars.
  - **2-Attempt Auto-Escalation**: If a tier fails Gate 1A or Gate 1B after **2 targeted fix attempts**, stop patching that tier and escalate cleanly to the next tier:
    - Transport ladder: `Direct curl_cffi` -> `SessionProvider Bootstrap + Engine-Matched curl_cffi` -> `Managed Browser Response Capture`.
    - Serialization ladder: `Pure Python Port` -> `Isolated Node.js Sidecar` -> `Live Browser RPC Bridge`.

## 2. Anti-Hallucination & Operational Invariants

1. **Artifact-First**: Never invent endpoints, query parameters, JSON keys, CSS selectors, cryptographic constants, or binary offsets. Require at least one concrete artifact (`cURL`, HAR excerpt, raw JSON/HTML, WS hex/base64 frames, JS call-stack snippet, or local PDF), or run one bounded read-only probe when given an unauthenticated public URL.
2. **Explicit Uncertainty (`[UNVERIFIED]`)**: Report any inferred field mapping, pagination bound, session TTL, or wire field tag not directly confirmed in artifacts as `[UNVERIFIED]` in the phase delivery notes alongside the minimal sample required to confirm it.
3. **Flat Module Topology**: Keep generated modules flat (`client.py`, `session.py`, `signer.py`, `models.py`, `parser.py`, `storage.py`). Avoid speculative factory hierarchies and unused wrapper layers.
4. **Global Rate Limiting**: Every client MUST enforce per-identity concurrency caps, request pacing (`max_rps`) with randomized jitter, split connect/read timeouts, and bounded exponential backoff on transient failures (`429`, `500`, `502`, `503`, `504`) while honoring `Retry-After`.
5. **Mandatory Secret Redaction**: Never write raw `Authorization`, `Cookie`, `Set-Cookie`, API tokens, or proxy `user:pass@` credentials to logs, `RawSnapshot` metadata, or `data/quarantine/`. Scrub secret values to `"[REDACTED]"` and strip proxy userinfo before disk write or log emission.
6. **Zero Silent Failures**: Never swallow exceptions silently. Emit structured diagnostics (`timestamp_utc`, `source`, `endpoint_key`, `profile_id`, `status_code`, `error_type`, `sanitized_excerpt`).

## 3. Canonical Data Contracts

All references and generated modules MUST use these exact Pydantic v2 contracts so modules compose without field drift or cross-engine protocol mismatch:

```python
import re
from pydantic import BaseModel, Field, model_validator

class IdentityProfile(BaseModel):
    profile_id: str
    source: str
    proxy_url_env: str | None = None
    tls_impersonate: str
    user_agent: str
    sec_ch_ua: str | None = None
    locale: str = "en-US"
    timezone_id: str = "UTC"
    headers: dict[str, str] = Field(default_factory=dict)
    cookies_path: str | None = None
    expires_at_utc: str | None = None
    max_rps: float = 1.0
    jitter_s: tuple[float, float] = (0.15, 0.6)

    @model_validator(mode="after")
    def validate_protocol_consistency(self) -> "IdentityProfile":
        imp = self.tls_impersonate.lower()
        ua = self.user_agent
        if imp.startswith("firefox"):
            if "Firefox/" not in ua or "Chrome/" in ua:
                raise ValueError("Firefox tls_impersonate requires a Firefox User-Agent")
            if self.sec_ch_ua is not None:
                raise ValueError("Firefox does not emit Sec-CH-UA; sec_ch_ua must be None")
            ver_match, ua_match = re.match(r"^firefox(\d+)", imp), re.search(r"Firefox/(\d+)", ua)
        elif imp.startswith("chrome"):
            if "Chrome/" not in ua or "Firefox/" in ua or "Edg/" in ua:
                raise ValueError("Chrome tls_impersonate requires a standard Chrome User-Agent")
            ver_match, ua_match = re.match(r"^chrome(\d+)", imp), re.search(r"Chrome/(\d+)", ua)
        else:
            ver_match = ua_match = None
        if ver_match and ua_match and ver_match.group(1) != ua_match.group(1):
            raise ValueError(
                f"Major version mismatch: tls_impersonate={self.tls_impersonate} vs UA={ua_match.group(1)}"
            )
        return self

class RawSnapshot(BaseModel):
    snapshot_id: str
    source: str
    endpoint_key: str
    request_url: str
    fetched_at_utc: str
    status_code: int
    content_type: str
    headers_redacted: dict[str, str]
    payload_path: str
    payload_offset: int | None = None
    payload_length: int | None = None
    payload_sha256: str
```

## 4. Three-Layer Composable Routing Architecture

Combine layers explicitly per task without loading unrelated manuals into context:

- **Layer 1 (Core — Active Upon `/web-acquisition` Invocation)**: `SKILL.md`.
- **Layer 2 (Acquisition & Protocol — Select 1 Primary + Optional Add-on at Phase 0/1)**:
  - **Primary A — HTTP / SPA / Session Lifecycle**: Load [http-and-session.md](./references/http-and-session.md) for `curl_cffi` HTTP/2 consistency, `SessionProvider` injection, `GateBlockedError` handling, and browser network capture.
  - **Primary B — Real-Time & Binary Streams**: Load [realtime-and-binary.md](./references/realtime-and-binary.md) for WS/WSS, SSE, gRPC-Web, and compressed/binary framing; pair with [http-and-session.md](./references/http-and-session.md) when WebSocket Upgrade requires session cookies or aligned TLS parameters.
  - **Optional Add-on — Request Serialization & Browser RPC**: Load [js-signing-and-rpc.md](./references/js-signing-and-rpc.md) whenever requests require computed digests, serialized tokens, or encoded payloads (`RequestMiddleware`).
- **Layer 3 (ETL, HTML/PDF Parsing & Storage — Mandatory at Phase 2 & 3)**:
  - Always load [etl-and-storage.md](./references/etl-and-storage.md) before writing `models.py`, `parser.py`, or `storage.py`.

## 5. Single-Default Tech Stack Baseline

Pin one default library per responsibility (Python 3.11+, strict type annotations, `ruff` + `pyright` clean):
- **HTTP & TLS/H2 Consistency**: `curl_cffi` (`AsyncSession`) + `tenacity`
- **Browser Automation & Network Capture**: `camoufox` (`AsyncCamoufox`) or `patchright` (when Chromium engine alignment with `chrome*` `curl_cffi` workers or Chromium-only APIs is required)
- **Streaming**: `websockets` (or `curl_cffi` `AsyncSession.ws_connect` when Upgrade requires TLS/session alignment)
- **Parsing & Validation**: `selectolax` (HTML), `pdfplumber` + `pymupdf` (PDF), `pydantic` v2
- **Storage**: Built-in `sqlite3` (WAL mode) + `polars` (atomic Parquet exports)
- **AST & Sidecar Helpers (Add-on only)**: Node.js LTS + `@babel/parser`, `@babel/traverse`, `@babel/generator`, `@babel/types` via [ast_cleanup.mjs](./scripts/ast_cleanup.mjs) and [env_proxy_tracer.mjs](./scripts/env_proxy_tracer.mjs)

## 6. Phased Execution & Track-Aware Verification Gates

Advance one Phase per turn by default so unverified assumptions never cascade into downstream modules. Exception: `oneshot` mode (or single-endpoint unauthenticated static HTML/JSON/PDF tasks) may combine `Phase 0 + Phase 1B + Phase 2` once the initial sample is verified.

- **Phase 0: Surface Discovery, Triage & Stack Selection**
  - *Action*: Inspect available surfaces (SSR state, feeds, direct JSON), run at most one bounded read-only probe if given an unauthenticated public URL without samples, select Layer 2 Primary (+ Add-on if needed) and Layer 3 Storage Profile, and define business primary keys.
  - *Gate 0*: Layers locked and core endpoints grounded in real artifacts with zero invented fields.
- **Phase 1A (Conditional — Active ONLY with [js-signing-and-rpc.md](./references/js-signing-and-rpc.md)): Serialization Parity Gate**
  - *Action*: Implement `signer.py` (`RequestMiddleware`) via pure Python, Node sidecar, or Browser RPC.
  - *Gate 1A*: Offline `pytest` asserts byte-for-byte parity against captured HAR golden vectors (or single-request HTTP 200 semantic check for randomized IVs/nonces).
- **Phase 1B: Live Acquisition Probe & `RawSnapshot` Capture**
  - *Action*: Implement `client.py` (and `session.py` `SessionProvider` if session state is required) with `IdentityProfile`, rate pacing, `GateBlockedError` circuit breaking, and secret redaction. Persist raw bytes + `RawSnapshot` metadata (standalone files for `< 1,000` items; append-only pack segments for high-volume/stream runs).
  - *Gate 1B (HTTP / SPA / Doc)*: Returns HTTP 2xx AND passes a **semantic non-empty assertion** (expected `Content-Type`, domain sentinel key present, record count > 0, zero login/interstitial markers).
  - *Gate 1B (Stream)*: Connects cleanly, persists at least 3 valid decoded frames as `RawSnapshot` entries, and completes at least one Ping/Pong cycle.
- **Phase 2: Pure Offline ETL & Quarantine Validation (Load [etl-and-storage.md](./references/etl-and-storage.md))**
  - *Action*: Implement network-free `models.py` and `parser.py` reading `RawSnapshot` artifacts from disk.
  - *Gate 2*: Offline `pytest` suite passes against saved snapshots, verifying UTC timestamp normalization, `Decimal` numeric fidelity, and `QuarantineEntry` routing on at least one malformed fixture.
- **Phase 3: Resilience, Frontier Scheduling & Idempotent Storage**
  - *Action*: Implement `storage.py`, `pipeline_checkpoints` / `crawl_frontier` scheduling, `SessionProvider.on_blocked` rotation/halt hooks, and CLI runner.
  - *Gate 3 (Batch / HTTP / SPA / Doc)*: Two consecutive runs over the same window produce zero duplicate rows and clean checkpoint/frontier resume.
  - *Gate 3 (Stream)*: Local mock WebSocket `pytest` suite verifies disconnect backoff + subscription replay, sequence gap diagnostics, and bounded `asyncio.Queue` backpressure without heartbeat starvation.

## 7. Output Contract

Every phase delivery MUST include:
1. Concise file tree of modules created or modified in the current phase;
2. One copy-pasteable local verification command (`pytest` or bounded probe CLI);
3. Explicit failure modes (session expiry, `GateBlockedError` triggers, schema drift) and recovery/escalation paths.
