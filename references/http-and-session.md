# Reference: HTTP/2 Client Consistency, Session Lifecycle & Browser Capture (Layer 2A)

Use this manual for HTTP/HTTPS endpoints, session-authenticated workflows, and client-rendered SPAs. Start at Tier 1 and escalate after 2 targeted fix attempts fail Gate 1B.

## 1. Tier 1 — Protocol-Consistent HTTP Client (`curl_cffi` Default)

Use `curl_cffi.requests.AsyncSession` as the unified async HTTP client for standard REST, GraphQL, and HTTP/2 endpoints.

- **Engine, TLS & Protocol-Aware Header Consistency**:
  - Instantiate one long-lived `AsyncSession(impersonate=profile.tls_impersonate)` per `IdentityProfile` to reuse TLS sessions, HTTP/2 connections, and ALPN negotiation cleanly.
  - Pin explicit `tls_impersonate` identifiers verified against the installed `curl_cffi` build across `chrome*`, `edge*`, `firefox*`, or `safari*`, relying on `IdentityProfile.validate_protocol_consistency` to enforce browser family, major version, mobile suffix (`_android` / `_ios`), and `sec_ch_ua` alignment.
  - **Protocol-Split Header Discipline**:
    - On **HTTP/2 and HTTP/3** (RFC 9113 / RFC 9114), header field names are strictly lowercase on the wire; align **pseudo-header ordering** (`:method, :authority, :scheme, :path` for Chromium/Edge vs `:method, :path, :authority, :scheme` for Firefox/Safari) and regular header relative ordering rather than attempting uppercase header names.
    - On **HTTP/1.1 endpoints and HTTP/1.1 WebSocket Upgrade handshakes** (RFC 6455), preserve both observed header name casing and relative header ordering from HAR artifacts.
  - Advertise only `Accept-Encoding` codecs supported by the active `curl_cffi` build.
- **Proxy, Timeout & Redaction Discipline**:
  - Resolve proxy URLs exclusively from `os.environ.get(profile.proxy_url_env)` at runtime and strip `user:pass@` credentials before emitting logs or error records.
  - Enforce explicit split `(connect_timeout, read_timeout)` tuples on every request.
  - Persist unmodified response bytes and redacted `RawSnapshot` metadata (`Authorization`, `Cookie`, `Set-Cookie`, and secret query parameters replaced with `"[REDACTED]"`).
- **Pacing, Retries & Gate 1B Semantic Sentinel**:
  - Enforce per-profile `profile.max_rps` plus `random.uniform(*profile.jitter_s)` via an async token limiter.
  - Configure `tenacity` strictly for transient transport errors and retryable statuses (`429`, `500`, `502`, `503`, `504`), honoring `Retry-After` headers up to a configured ceiling. Do not auto-retry `400`, `401`, `403`, or `404`.
  - **Semantic Sentinel Check**: Never treat HTTP `200` alone as success. Assert (1) expected `Content-Type`, (2) expected domain key presence with record count > 0, and (3) absence of login redirects or interactive challenge pages. If an authentication or verification gate is detected, raise `GateBlockedError` immediately.

## 2. Tier 2 — Pluggable `SessionProvider` & Engine-Matched Handoff

Decouple credential/session acquisition from bulk HTTP transport behind a clean `SessionProvider` boundary in `session.py`.

```python
from typing import Protocol

class GateBlockedError(RuntimeError):
    def __init__(self, source: str, url: str, status_code: int, reason: str) -> None:
        super().__init__(f"[{source}] Access or verification gate ({status_code}) at {url}: {reason}")
        self.source = source
        self.url = url
        self.status_code = status_code
        self.reason = reason

class SessionProvider(Protocol):
    async def acquire(self, source: str) -> IdentityProfile: ...
    async def on_blocked(self, profile: IdentityProfile, error: GateBlockedError) -> IdentityProfile | None: ...
```

- **Strict Cross-Engine Handoff Parity**:
  - When exporting cookies from a browser session for reuse in `curl_cffi` workers, the browser engine family and major version MUST match `profile.tls_impersonate`:
    - Pair Chromium (`patchright` / installed Chrome or Edge channel) sessions strictly with matching `chrome*` or `edge*` `curl_cffi` profiles and matching `sec_ch_ua` major versions.
    - Pair Firefox (`camoufox`) sessions strictly with matching `firefox*` `curl_cffi` profiles (`sec_ch_ua=None`). Never pass cookies minted in Firefox into a `chrome*`, `edge*`, or `safari*` `curl_cffi` session.
- **Atomic `IdentityProfile` Affinity**:
  - Bind `(proxy_url_env, tls_impersonate, user_agent, sec_ch_ua, cookies_path, locale, timezone_id)` as an indivisible unit. Never reuse session cookies across mismatched proxy exit IPs or different `tls_impersonate` profiles.
- **Gate-Stop & Human-in-the-Loop Handoff**:
  - Default `SessionProvider` implementations load pre-authorized cookie jars from `profile.cookies_path` or pause for manual user login/verification inside a local visible browser window (`headless=False`) when explicitly permitted by the operator, persisting updated cookies and `expires_at_utc` upon completion.
  - When running unattended and `on_blocked` returns `None`, mark the active `crawl_frontier` task as `'blocked'`, emit a structured alert, and halt cleanly without attempting automated challenge solving.

## 3. Tier 3 — Managed Browser Automation & Network Response Capture

Escalate to full browser execution when the target is a stateful client-rendered SPA, streams data into `<canvas>`/WebGL views without standalone REST calls, or maintains per-view browser state.

- **Runtime Selection & Concurrency Locking**:
  - Use `AsyncCamoufox` (`camoufox.async_api`) for isolated Firefox execution with `geoip=True` when aligning `locale` and `timezone_id` to an authorized proxy exit, or `patchright` (`channel="chrome"`) when Chromium-specific web APIs or Chromium session handoff is required.
  - **Concurrency Serialization**: Guard `browser.new_context()` and `browser.new_page()` calls on a shared `AsyncCamoufox` instance with a module-level `asyncio.Lock()`, or isolate one browser process per worker to prevent concurrent initialization hangs.
  - Avoid runtime `navigator` or `Function.prototype.toString` monkey-patching shims that corrupt standard DOM and WebWorker consistency.
- **Network Interception First**:
  - Register `page.on("response", ...)` filtered by URL pattern and `Content-Type` to capture clean underlying JSON or binary payloads directly into `RawSnapshot` before falling back to serialized DOM snapshots.
- **Deterministic Waits & Process Hygiene**:
  - Never use fixed `time.sleep()` calls; await `page.expect_response(...)` or explicit element locators with bounded timeouts.
  - Manage browser, context, and page lifecycles inside `async with` / `try...finally` blocks so worker exits never leak orphan browser processes.
