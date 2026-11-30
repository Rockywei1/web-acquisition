# Reference: JS Request Signing, Module Analysis & Browser RPC (Layer 2B Add-on)

Load this manual in Phase 0 whenever target requests require dynamically generated parameters (`sign`, `signature`, `token`, `nonce`, serialized/encrypted POST bodies) or return encoded response payloads computed in frontend JavaScript / WebAssembly. Executes as **Phase 1A** before Phase 1B live probing.

## 1. Artifact Collection & Call-Stack Localization
Never guess signing formulas or encoding schemes. Require these artifacts from browser DevTools in Phase 0:
1. **Call-Stack Trace**: Locate the target request via Network -> `Initiator`, or set an **XHR/fetch Breakpoint** on the target URL substring to inspect the call stack where parameters are assembled.
2. **Diagnostic Runtime Inspection (DevTools Snippets)**: When call stacks are deeply asynchronous, inspect serialization boundaries at `document_start` by tracing `XMLHttpRequest.prototype.setRequestHeader`, `XMLHttpRequest.prototype.send`, `window.fetch`, `JSON.stringify`/`JSON.parse`, `atob`/`btoa`, or `crypto.subtle` calls to capture the exact inputs right before signing and outputs right after.
3. **Golden Test Vectors (Mandatory)**: Capture at least **two complete real pairs** from HAR logs (with private credentials redacted per `SKILL.md` Section 2):
   - Frozen inputs: `(URL, query params, request body, timestamp, nonce)`
   - Observed outputs: `(exact request signature header/param or decoded response payload)`

## 2. Programmatic Bundle & AST Cleanup (Before LLM Analysis)
Do not feed raw 500KB+ minified or bundled JavaScript files directly into an LLM:
- **Webpack / Bundler Extraction**: Locate the module loader (`webpackChunk*`, `__webpack_require__`, or ESM chunk graph) and extract only the specific signing module ID plus its minimal dependency subtree.
- **AST Readability Pass (`@babel/parser` + `@babel/traverse` + `@babel/generator`)**: For heavily minified or transformed bundles (string-array tables, hex/unicode escape literals, dead branches), run a small Node.js Babel AST pass to fold constants, inline literal strings, and simplify control flow before analysis.
- **Compiled VM / WebAssembly Recognition**: If the signing routine executes inside a large custom bytecode dispatcher (`while`/`switch` loop) or compiled `.wasm` module, **do not attempt manual line-by-line Python translation**—route directly to Tier 2 or Tier 3.

## 3. Three-Tier Reproduction Ladder (With 2-Round Auto-Escalation)
Always start at the lowest viable tier, and strictly obey the **2-Attempt Auto-Escalation Rule** to prevent endless environment-debugging loops:

### Tier 1 — Pure Python Port (Zero Sidecar Overhead)
- **Use when**: The signing/encoding logic uses standard cryptographic or encoding primitives (`MD5`, `SHA-256`, `HMAC`, `AES-CBC/GCM`, `RSA`, `SM2/SM3/SM4`, Base64, URL canonicalization) with verifiable key/salt derivation.
- **Implementation**: Implement `signer.py` directly in Python using `hashlib`, `hmac`, `cryptography`, or `gmssl`.

### Tier 2 — Isolated Node.js Sidecar & Proxy Dependency Logging
- **Use when**: Extracted Webpack modules, complex JS bundles, or standalone `.wasm` modules depend on a bounded set of browser globals (`window`, `navigator`, `document`, `location`, `crypto`, `URL`).
- **Implementation**:
  1. Save the minimal self-contained module to `signer/bundle.js`.
  2. During local development, wrap required runtime globals in an ES6 `Proxy` logger (`get`/`set`/`apply`) to systematically record missing properties accessed by the module instead of guessing dependencies.
  3. Supply deterministic stub values aligned with the active `IdentityProfile` (`user_agent`, `locale`, `timezone_id`, target origin). Keep stubs minimal and self-contained rather than pulling in heavy DOM emulators unless strictly required.
  4. Expose the signer to Python via a **long-lived local Node.js sidecar** (localhost HTTP on `127.0.0.1` or newline-delimited JSON over `stdin`/`stdout`)—never spawn a fresh `node` process per request.
- **Hard Stop-Loss**: If **2 focused rounds** of dependency stubbing still fail to match the golden test vectors, **immediately stop patching Tier 2 and escalate to Tier 3**.

### Tier 3 — Live Browser RPC Bridge
- **Use when**: Deeply coupled browser runtime state, heavy compiled bytecode/WASM modules, or Tier 2 hits the 2-round stop-loss.
- **Implementation**:
  1. Keep one lightweight browser page open on the target origin bound to the active `IdentityProfile` (configured via `references/transport-and-stealth.md`).
  2. Expose the page's signing/decoding function over a minimal localhost RPC bridge (`page.evaluate` or a localhost WebSocket handler) so external Python `curl_cffi` workers request ONLY signed parameters while executing all bulk HTTP data transfer outside the browser.
  3. Monitor signature rejection rates (`401`/`403`/invalid-sign responses) and reload the signer page cleanly if rejections exceed a configured threshold.

## 4. Mandatory Phase 1A Verification Gate
`signer.py` (or the Tier 2/3 bridge) MUST pass this offline gate before advancing to Phase 1B:
- Feed the exact frozen inputs (including fixed timestamp and nonce) from the captured HAR golden vectors into the reproduced signer.
- Assert `generated_output == captured_har_output` **byte-for-byte** in `pytest` (`tests/test_signer.py`).
- For non-deterministic outputs (random IV/nonce per call), validate via a single live probe request returning HTTP 200 and passing the Gate 1B semantic non-empty assertion.