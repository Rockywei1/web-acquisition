---
name: web-acquisition
description: Domain-agnostic, production-grade engineering suite for web data acquisition, TLS/HTTP2 protocol parity, hardened browser automation, JavaScript request-signing reproduction, real-time binary streaming, and offline-testable ETL pipelines.
---

# Universal Web Data Acquisition & Protocol Engineering (Core)

## 1. Scope & Escalation Engineering Model
- **Objective**: Build resilient, maintainable, decoupled data acquisition pipelines for arbitrary web targets (REST/GraphQL, protected SPAs, JS-signed endpoints, real-time WebSocket/binary streams, and documents) where official APIs are absent or cost-prohibitive.
- **Technical Framing**: Treat every task strictly as **network protocol parity, browser runtime consistency, JavaScript static/dynamic reproduction, and deterministic ETL engineering**.
- **Deterministic Escalation Ladder (Anti-Loop Rule)**:
  - Always start at the lowest-overhead layer that retrieves valid data (`curl_cffi` direct HTTP before full browser automation).
  - **2-Attempt Auto-Escalation**: Never trap the workflow in endless AI debugging loops. If a layer fails to clear a block or match a signing vector after **2 targeted fix attempts**, STOP patching that tier and escalate cleanly to the next tier:
    - Transport escalation: `Direct curl_cffi` -> `Hybrid Browser Token Harvester + Sticky Proxy` -> `Full Hardened Browser (Camoufox / Patchright)`.
    - Signing escalation: `Pure Python Port` -> `Isolated Node.js Proxy Sandbox` -> `Live Browser RPC Bridge`.

## 2. Anti-Hallucination & Operational Invariants
1. **Artifact-First**: Never invent endpoints, query parameters, JSON keys, CSS selectors, cryptographic constants, or binary offsets. Require at least one concrete artifact before coding (`cURL`, HAR excerpt, raw JSON/HTML, WS hex/base64 frames, JS call-stack snippet, or local PDF).
2. **Explicit Uncertainty**: Annotate any inferred field mapping, pagination bound, cookie TTL, or enum not directly verified in artifacts with `# UNVERIFIED` and specify the exact minimal sample needed.
3. **Zero Vibe-Coding Bloat**: Keep modules flat (`client.py`, `session.py`, `signer.py`, `models.py`, `parser.py`, `storage.py`). Reject speculative factories and unnecessary wrapper hierarchies.
4. **Global Rate Limiting (Mandatory Across ALL Modes)**: Every client MUST enforce per-identity concurrency caps, request pacing (`max_rps`) with randomized jitter, split connect/read timeouts, and bounded exponential backoff on transient failures (`429`, `500`, `502`, `503`, `504`).
5. **Mandatory Secret Redaction**: Never write raw `Authorization`, `Cookie`, `Set-Cookie`, API tokens, or proxy `user:pass@` credentials to logs, `RawSnapshot` metadata, or `data/quarantine/`. Redact secret header values to `"[REDACTED]"` and strip proxy userinfo before disk write or log emission.
6. **Zero Silent Failures**: Ban bare `except Exception: pass`. Emit structured diagnostics (`timestamp_utc`, `source`, `endpoint_key`, `profile_id`, `status_code`, `error_type`, `sanitized_excerpt`).

## 3. Canonical Data Contracts (Shared Across All Files)
All references and generated modules MUST use these exact schemas so modules compose without field drift:

```python
from pydantic import BaseModel

# Atomic binding of network identity, TLS profile, and session state
class IdentityProfile(BaseModel):
    profile_id: str
    source: str
    proxy_url_env: str | None = None          # Env var name holding proxy URL (never raw secret)
    tls_impersonate: str = "chrome"           # curl_cffi profile identifier (latest stable Chrome)
    user_agent: str
    sec_ch_ua: str | None = None
    locale: str = "en-US"
    timezone_id: str = "UTC"
    headers: dict[str, str] = {}              # Non-secret static headers preserving browser order
    cookies_path: str | None = None           # Local gitignored JSON cookie jar path
    expires_at_utc: str | None = None         # ISO-8601 UTC TTL for harvested sessions/tokens
    max_rps: float = 1.0
    jitter_s: tuple[float, float] = (0.15, 0.6)

# Canonical Phase 1 -> Phase 2 handoff envelope stored in data/raw/<source>/<snapshot_id>.meta.json
class RawSnapshot(BaseModel):
    snapshot_id: str
    source: str
    endpoint_key: str
    request_url: str                          # Query secrets redacted
    fetched_at_utc: str                       # ISO-8601 UTC with 'Z' suffix
    status_code: int
    content_type: str
    headers_redacted: dict[str, str]
    payload_path: str                         # Relative path to unmodified raw bytes
    payload_sha256: str
```

## 4. Three-Layer Composable Routing Architecture
Combine layers explicitly per task instead of forcing one isolated track:

- **Layer 1 (Core — Always Active)**: `SKILL.md` (this file).
- **Layer 2 (Acquisition & Protocol — Select 1 Primary + Optional Add-on at Phase 0/1)**:
  - **Primary A — HTTP / WAF / SPA**: Load `references/transport-and-stealth.md` (covers direct HTTP, TLS/H2 parity, session harvesting, Camoufox/Patchright interception, and proxy pools).
  - **Primary B — Real-Time & Binary Streams**: Load `references/realtime-and-binary.md` (covers WS/WSS, SSE, gRPC-Web, compressed/binary framing; pair with `transport-and-stealth.md` if WS upgrade enforces TLS fingerprints or harvested cookies).
  - **Optional Add-on — Dynamic Request Signing / Payload Encryption**: Also load `references/js-signing-and-rpc.md` whenever requests require computed tokens/signatures (`sign`, `x-bogus`, encrypted POST bodies) or return encrypted payloads.
- **Layer 3 (ETL, HTML/PDF Parsing & Storage — MANDATORY for ALL tasks at Phase 2 & 3)**:
  - Always load `references/etl-and-storage.md` before writing `models.py`, `parser.py`, or `storage.py` (also serves as the primary parser guide for static HTML and PDF/document repositories).

## 5. Single-Default Tech Stack Baseline
Pin one default library per responsibility to eliminate API hallucination and dependency bloat (Python 3.11+, full Type Hints, `ruff` + `pyright` clean):
- **HTTP & TLS/H2 Parity**: `curl_cffi` (`AsyncSession`, handles both plain REST and browser-impersonated TLS/H2 uniformly) + `tenacity` (retries)
- **Hardened Browser**: `camoufox` (primary, C++-patched Firefox, zero CDP leak); fallback strictly to `patchright` only when target requires Chromium-specific APIs
- **Streaming**: `websockets` (or `curl_cffi` WebSocket when TLS parity is required on HTTP Upgrade)
- **Parsing & Validation**: `selectolax` (HTML), `pdfplumber` + `pymupdf` (PDF), `pydantic` v2 (schema gate)
- **Storage**: Built-in `sqlite3` (WAL mode) + `polars` (atomic Parquet exports)
- **JS Signing / AST (Add-on only)**: Node.js LTS + `@babel/parser`, `@babel/traverse`, `@babel/generator`

## 6. Phased Execution & Track-Aware Verification Gates
Advance **strictly one Phase per turn**. Do not dump an entire unverified codebase in a single response.

- **Phase 0: Triage & Stack Selection**
  - *Input*: Target description + concrete artifact(s).
  - *Action*: Identify protection layers, select Layer 2 Primary (+ Signing Add-on if needed), choose Layer 3 Storage Profile, define Pydantic fields, business primary key, and missing artifacts.
  - *Gate 0*: Layers locked, all core endpoints/artifacts grounded with zero unverified guesses.
- **Phase 1A (Conditional — Active ONLY when `js-signing-and-rpc.md` is loaded): Signing Parity Gate**
  - *Action*: Reproduce signing/decryption logic in `signer.py` (or Node sidecar / Browser RPC).
  - *Gate 1A*: Offline test asserts byte-for-byte parity against captured HAR golden vectors (or live single-request HTTP 200 verification for non-deterministic IVs).
- **Phase 1B: Live Acquisition Probe & `RawSnapshot` Capture**
  - *Action*: Implement `client.py` (and `session.py` if harvesting cookies/tokens) using `IdentityProfile`, global pacing, and redaction. Persist raw bytes + `.meta.json` (`RawSnapshot`) to `data/raw/`.
  - *Gate 1B (HTTP / SPA / Doc)*: Returns HTTP 2xx AND passes a **semantic non-empty assertion** (expected domain key present, record count greater than 0) to reject HTTP 200 soft blocks / empty shells.
  - *Gate 1B (Stream)*: Connects cleanly, saves at least 3 valid decoded frames as `RawSnapshot` files, and verifies keepalive Ping/Pong stability.
- **Phase 2: Pure Offline ETL & Schema Validation (Load `references/etl-and-storage.md`)**
  - *Action*: Build network-free `models.py` and `parser.py` consuming `RawSnapshot` files from disk.
  - *Gate 2*: `pytest` passes completely offline against saved snapshots, verifying UTC normalization and quarantine routing on at least one intentionally malformed fixture.
- **Phase 3: Resilience, Identity Rotation & Idempotent Storage**
  - *Action*: Implement `storage.py`, cursor checkpointing, atomic `IdentityProfile` quarantine/rotation on block signals, and runner entrypoint.
  - *Gate 3 (Batch / HTTP / SPA / Doc)*: Two consecutive runs over the same window yield zero duplicate records and clean checkpoint resume.
  - *Gate 3 (Stream)*: Local mock WebSocket tests confirm disconnect -> backoff reconnect -> resubscription, sequence gap alerting, and bounded queue backpressure without heartbeat starvation.

## 7. Output Contract
Every code delivery MUST include:
1. Concise file tree of modules created/modified in the current Phase;
2. One copy-pasteable local verification command (`pytest` or probe CLI);
3. Explicit failure modes (TTL expiry, block indicators, schema drift) and escalation/recovery triggers.