# Reference: Request Serialization, AST Cleanup & Browser RPC (Layer 2B Add-on)

Load this manual in Phase 0 whenever target requests require dynamically computed digests, serialized headers/parameters, or encoded request/response payloads produced in frontend JavaScript or WebAssembly. Executes as **Phase 1A** on the Stepwise Full Track before Phase 1B live probing.

## 1. Artifact Collection & Call-Stack Localization

Never guess serialization formulas, parameter ordering, or key derivation. Ground Phase 1A in real browser DevTools artifacts:
1. **Call-Stack Localization**: Trace the request via Network -> `Initiator`, or set an **XHR/fetch Breakpoint** on the URL path to inspect the exact stack frame assembling headers and body parameters.
2. **Serialization Boundary Inspection**: When call stacks cross async queues, inspect inputs immediately prior to encoding and outputs immediately after at serialization boundaries (`XMLHttpRequest.prototype.setRequestHeader`, `window.fetch`, `JSON.stringify`, `crypto.subtle`, or typed-array encoders) in a local diagnostic tab.
3. **Golden Test Vectors**: Capture at least **two real input/output pairs** from HAR logs (with private credentials scrubbed per `SKILL.md` Section 2):
   - Frozen inputs: `(method, URL, query params, request body, fixed timestamp, fixed nonce)`
   - Observed outputs: `(exact computed header/parameter or decoded response bytes)`

## 2. Deterministic Bundle Extraction & AST Cleanup

Do not feed raw 500KB+ minified bundles directly into model context:
- **Module Extraction**: Isolate the specific bundler module (`webpackChunk*`, ESM chunk, or standalone closure) and its minimal helper dependency tree.
- **Pre-Built Babel AST Pass**:
  - If `@babel/parser` is not already installed in the target workspace or skill `scripts/` directory, install pinned dependencies once via `npm --prefix <skill_dir>/scripts install` (backed by [package.json](../scripts/package.json)).
  - Run [ast_cleanup.mjs](../scripts/ast_cleanup.mjs) (`node <skill_dir>/scripts/ast_cleanup.mjs raw_module.js clean_module.js`) to decode hex/unicode literals, fold static binary/unary constants, normalize computed member properties, and prune dead constant branches without executing untrusted code.
- **Bytecode Dispatcher / WebAssembly Detection**: When serialization executes inside a large virtualized switch-loop dispatcher or `.wasm` binary, skip manual line-by-line Python translation and route directly to Tier 2 or Tier 3.

## 3. Stateful `RequestMiddleware` Contract & Three-Tier Ladder

Standardize all three tiers behind a single async `RequestMiddleware` interface in `signer.py` supporting both outbound signing and inbound state synchronization (for endpoints that rotate nonces, sequence counters, or dynamic tokens in response headers):

```python
from typing import Protocol

class RequestMiddleware(Protocol):
    async def sign_request(
        self, method: str, url: str, headers: dict[str, str], body: bytes | None
    ) -> tuple[str, dict[str, str], bytes | None]: ...

    async def on_response(self, status_code: int, response_headers: dict[str, str]) -> None: ...
```

Obey the **2-Attempt Auto-Escalation Rule** across tiers:

### Tier 1 — Pure Python Implementation (Zero Sidecar Overhead)
- **Use when**: The logic uses standard hashing, MAC, cipher, or canonicalization primitives (`MD5`, `SHA-256`, `HMAC`, `AES-CBC/GCM`, `RSA`, `SM2/SM3/SM4`, Base64, deterministic query sorting) with verified constants.
- **Implementation**: Implement `RequestMiddleware` directly in `signer.py` using `hashlib`, `hmac`, or `cryptography`.

### Tier 2 — Isolated Node.js Sidecar & Proxy Dependency Tracing
- **Use when**: Extracted JS bundles or standalone `.wasm` modules depend on a bounded set of runtime globals (`window`, `navigator`, `location`, `crypto`, `URL`, `TextEncoder`).
- **Implementation**:
  1. Run or import `createTrackedEnv` from [env_proxy_tracer.mjs](../scripts/env_proxy_tracer.mjs) (zero npm dependencies required) to record every global property path read by the module instead of guessing stubs.
  2. Populate deterministic stub values strictly aligned with the active `IdentityProfile` (`user_agent`, `locale`, `timezone_id`, target origin).
  3. Serve signing and `on_response` state updates over a **long-lived local Node.js sidecar** (newline-delimited JSON over `stdin`/`stdout` or `127.0.0.1` HTTP) rather than spawning a fresh `node` process per request.
- **Hard Stop-Loss**: If **2 focused rounds** of stub refinement fail to match the golden test vectors, stop patching Tier 2 and escalate immediately to Tier 3.

### Tier 3 — Live Browser RPC Bridge
- **Use when**: Serialization is tightly coupled to live DOM/WASM state or Tier 2 hits the 2-round stop-loss.
- **Implementation**:
  1. Keep one managed browser page open on the target origin bound to the active `IdentityProfile` (configured per [http-and-session.md](./http-and-session.md)).
  2. Expose the page's serialization call over a lightweight `127.0.0.1` RPC bridge (`page.evaluate`) and feed rolling response headers back via `on_response` when state synchronization is required, keeping bulk HTTP data transfer in external `curl_cffi` workers.
  3. Track rejection statuses (`401`/`403`) and recycle or halt via `GateBlockedError` if rejections exceed a configured threshold.

## 4. Mandatory Phase 1A Verification Gate

`signer.py` MUST pass `tests/test_signer.py` before advancing to Phase 1B:
- Supply the frozen inputs (including fixed timestamp and nonce) from the captured HAR golden vectors into `sign_request`.
- Assert `generated_output == captured_har_output` **byte-for-byte** in `pytest`.
- When per-call randomized IVs or nonces prevent static byte comparison, verify round-trip decode identity locally or confirm a single bounded live probe passes the Gate 1B semantic non-empty assertion.
