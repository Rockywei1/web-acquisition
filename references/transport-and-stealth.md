# Reference: Transport Parity, Anti-Bot Mitigation & Browser Stealth (Layer 2A)

Use this manual for all HTTP/HTTPS endpoints, WAF-protected sites, and client-rendered SPAs. Always start at Tier 1 and escalate automatically after 2 targeted fix attempts fail Gate 1B.

## 1. Tier 1 — Browser-Parity HTTP Client (`curl_cffi` Default)
Use `curl_cffi.requests.AsyncSession` as the single default HTTP client for both standard REST and TLS-checked endpoints.

- **TLS & HTTP/2 Alignment**:
  - Instantiate one long-lived `AsyncSession(impersonate=profile.tls_impersonate)` per `IdentityProfile` to reuse TLS sessions and match browser JA3/JA4 cipher suites, GREASE, ALPN, HTTP/2 `SETTINGS`, and pseudo-header ordering.
  - Prefer generic latest profile identifiers (e.g., `"chrome"`) or pin a version verified against the locally installed `curl_cffi` build—never invent unverified version tags.
  - Strictly align `profile.user_agent`, `profile.sec_ch_ua`, and `Accept-Language` with `profile.tls_impersonate`. Never pair a Firefox UA with a Chrome TLS profile.
  - Preserve exact header casing and relative ordering captured from HAR samples. Only advertise `Accept-Encoding` codecs supported by `curl_cffi`.
- **Proxy, Timeout & Redaction Discipline**:
  - Resolve proxy URLs exclusively from `os.environ.get(profile.proxy_url_env)` at runtime. Strip `user:pass@` before logging or emitting error telemetry.
  - Configure explicit split connect/read timeouts; never rely on unbounded defaults.
  - Persist raw unmodified response bytes and a redacted `.meta.json` (`RawSnapshot`) into `data/raw/<source>/`, redacting `Authorization`, `Cookie`, `Set-Cookie`, and API token query params to `"[REDACTED]"`.
- **Pacing, Retries & Soft-Block Gate (Gate 1B)**:
  - Enforce per-profile `profile.max_rps` + `random.uniform(*profile.jitter_s)` via an async rate limiter.
  - Use `tenacity` ONLY for network exceptions and retryable statuses (`429`, `500`, `502`, `503`, `504`). Strictly honor `Retry-After` headers up to a configured ceiling. Fail fast on `400`, `401`, `403`, `404`.
  - **Semantic Sentinel Check**: Never treat HTTP `200` as automatic success. Before accepting a `RawSnapshot`, assert (1) expected `Content-Type` (e.g., `application/json`, not HTML interstitial), (2) expected domain sentinel key is present with record count > 0, and (3) absence of login-redirect or challenge markers.

## 2. Tier 2 — Hybrid Token Harvester & Identity Affinity
Do not run heavy browsers for thousands of requests when protection only gates initial session minting.

- **Harvester Pattern (`session.py`)**:
  1. Launch one Tier 3 hardened browser pinned to `profile.proxy_url_env` strictly to clear the initial interstitial and capture `{cookies, user_agent, sec_ch_ua}`.
  2. Persist the cookie jar to `profile.cookies_path` (gitignored) and stamp `profile.expires_at_utc` (ISO-8601 UTC).
  3. Hand that exact `IdentityProfile` to high-concurrency `curl_cffi` workers pinned to the **exact same sticky proxy IP**.
  4. On `403`, challenge interstitial, or `now >= expires_at_utc`, quarantine the profile, pause bound workers, and re-harvest or rotate atomically.
- **Immutable `IdentityProfile` Binding**:
  - **Hard Rule**: Never reuse cookies minted under Proxy IP-A or TLS Profile-X on Proxy IP-B or TLS Profile-Y. Rotate `(proxy_url_env, tls_impersonate, user_agent, sec_ch_ua, cookies_path, locale, timezone_id)` as an indivisible unit.
- **Proxy Tiering**:
  - *Datacenter*: Unprotected APIs only; flagged immediately by Tier-1 WAFs.
  - *Static ISP*: Best ROI for sticky sessions, account-bound scraping, and Cloudflare/medium WAFs.
  - *Residential / Mobile*: Required for DataDome, PerimeterX, Akamai, and strict geo-fencing.

## 3. Tier 3 — Hardened Browser Automation & Network Interception
Escalate here when the target requires live JS execution, continuous telemetry cookies, or renders SPA/Canvas views without directly callable endpoints.

- **Primary Runtime (`camoufox`)**: C++-patched Firefox runtime with native WebGL/Canvas/Audio/Font/WebRTC parity and **zero Chrome DevTools Protocol (CDP) surface**. Launch via `AsyncCamoufox(headless=True, proxy=..., geoip=True)` so `timezone_id`, `locale`, and geolocation auto-align with the proxy exit IP.
- **Chromium Fallback (`patchright`)**: Use strictly when the target requires Chromium-specific APIs or extensions; eliminates `Runtime.enable` CDP leaks. Launch with real installed Chrome (`channel="chrome"`) when available.
- **Ban Fragile JS Shims**: Do NOT use legacy `playwright-stealth` prototype monkey-patches that fail `Function.prototype.toString` and cross-iframe consistency audits.
- **Network Interception First**: Attach `page.on("response", ...)` filtered by URL pattern and `Content-Type` to capture clean underlying JSON/binary payloads directly into `RawSnapshot`—even for `<canvas>` charts. Fall back to rendered HTML snapshot capture only when no underlying data response exists.
- **Wait & Lifecycle Hygiene**:
  - Ban blind `time.sleep()`; use `page.expect_response(...)` or explicit locator waits with hard timeouts.
  - On WAF-protected pages, avoid aggressively aborting CSS/images via `page.route()` until verified not to trigger missing-asset bot heuristics.
  - Always manage browser lifecycles inside `async with` / `try...finally` blocks with hard timeouts to prevent orphan browser processes.

## 4. WAF Triage Matrix & Challenge Adapters
Inspect response headers and cookies in Phase 0 before selecting countermeasures:

| WAF / Protection | Diagnostic Signals | Recommended Mitigation |
| :--- | :--- | :--- |
| **Cloudflare** | `cf-ray`, `cf_clearance`, `__cf_bm`, Turnstile widget | Mint `cf_clearance` via Camoufox or external Turnstile adapter over a sticky ISP/residential proxy, then hand off `IdentityProfile` to `curl_cffi`. |
| **Akamai Bot Manager** | `_abck`, `bm_sz`, `ak_bmsc`, telemetry sensor POSTs | Warm a persistent Camoufox/Patchright profile with realistic navigation to promote valid `_abck`, then reuse cookies over the exact same sticky IP. |
| **DataDome** | `datadome` cookie, `x-datadome`, slider interstitial | Mandate clean residential/ISP proxy + Camoufox (zero CDP leak) + curved pointer trajectories, or route through a DataDome-capable solver adapter. |
| **PerimeterX / HUMAN** | `_px3`, `_pxvid`, `_pxde`, press-and-hold widget | Clean residential/ISP ASN + Camoufox/Patchright + non-linear pointer hold timing + strict fingerprint consistency. |

- **Pluggable Challenge Adapter (`ChallengeSolver` Protocol)**:
  - Abstract external challenge solving behind a clean async protocol (`solve_turnstile`, `solve_captcha`) reading provider API keys strictly from environment variables (with hard timeouts and cost/balance logging).
  - Always include an optional **Local Headed Fallback** (`headless=False` pause + cookie persistence to `profile.cookies_path`) so rare interactive challenges can be cleared manually at zero solver cost.

```python
from typing import Protocol

class ChallengeSolver(Protocol):
    async def solve_turnstile(self, sitekey: str, page_url: str, proxy_url: str | None = None) -> str: ...
    async def solve_captcha(self, challenge_type: str, params: dict[str, str]) -> str: ...
```