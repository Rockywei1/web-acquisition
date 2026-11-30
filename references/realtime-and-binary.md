# Reference: Real-Time Streaming & Binary Protocol Decoding (Layer 2C)

Use this manual for WebSocket (`ws://` / `wss://`), Server-Sent Events (SSE), gRPC-Web, or endpoints streaming compressed/binary-serialized payloads. Pair with `references/transport-and-stealth.md` when the WebSocket HTTP Upgrade handshake requires browser-aligned TLS parameters or session cookies managed by `IdentityProfile`.

## 1. Wire-Format Inspection Pipeline (Artifact-First)
Never guess wire layouts. Require 2–3 captured raw frames (Hex or Base64) from DevTools (Network -> WS -> Messages) in Phase 0 and classify strictly in order:

1. **Framing / Sub-Protocol Prefix**:
   - Check for standard text or framing wrappers such as Socket.IO (`42[...]`), SignalR (`\x1e` record separator), STOMP, SSE (`data: ...\n\n`), or gRPC-Web 5-byte frame headers (`[1-byte flags][4-byte big-endian length]`).
2. **Compression Magic Bytes**:
   - `1f 8b` -> `gzip.decompress`
   - `78 9c` / `78 da` / `78 01` -> `zlib.decompress`
   - Raw Deflate (RFC 7692 `permessage-deflate` / custom WS feeds) -> `zlib.decompress(payload, -zlib.MAX_WBITS)`
   - `28 b5 2f fd` -> `zstandard.ZstdDecompressor().decompress`
   - Brotli -> `brotli.decompress`
3. **Serialization Format**:
   - **Length-Prefixed / Struct Framing**: Inspect leading 2/4/8 bytes for endianness, payload length, and opcode headers using `struct.unpack`.
   - **Protobuf (without `.proto`)**: Inspect wire fields with `protoc --decode_raw` or `blackboxprotobuf`, cross-referencing field names against documented schemas or frontend type definitions where available. Annotate every unconfirmed field tag `# UNVERIFIED`.
   - **MessagePack / CBOR / BSON**: Decode via `msgpack`, `cbor2`, or `bson` and dump full key types before defining Pydantic models in Phase 2.
   - **JSON**: Decode UTF-8 and hand off to `references/etl-and-storage.md` for strict Pydantic v2 validation.

## 2. Resilient Async Stream Architecture (`websockets` Default)
Never ship a bare `while True: await ws.recv()` loop. Every production stream client MUST implement:

- **Handshake Alignment & Redaction**:
  - Pass required `Origin`, `User-Agent`, sub-protocols, and authorized cookies loaded from `IdentityProfile.cookies_path` during the HTTP Upgrade handshake.
  - Default to `websockets`; switch to `curl_cffi` WebSocket support only when the upgrade endpoint enforces TLS/HTTP2 handshake alignment.
  - Apply `SKILL.md` Section 2 redaction rules before writing upgrade headers or connection diagnostics to logs or `RawSnapshot` `.meta.json` files.
- **Dual Keepalive & Stale Feed Watchdog**:
  - Enable RFC 6455 control Ping/Pong (`ping_interval`, `ping_timeout`) AND support application-level heartbeats (e.g., periodic JSON ping frames) when specified by the feed.
  - Track `last_message_monotonic` on every received frame; if silence exceeds `stale_timeout_s`, force-close and trigger reconnect rather than hanging silently on a half-open TCP socket.
- **Bounded Backoff & Subscription Replay**:
  - Maintain an immutable `subscriptions` registry in memory.
  - On disconnect, reconnect using bounded exponential backoff with randomized jitter (`1s -> 2s -> 4s ... max 60s`). If `IdentityProfile.expires_at_utc` has passed, refresh the profile via `session.py` before re-subscribing, then replay all registered channels cleanly.
- **Sequence & Gap Recovery**:
  - Track monotonic `seq` IDs or fixed-interval timestamps per channel (`last_seq[channel]`).
  - When `received_seq > expected_seq`, emit structured gap diagnostics `(channel, expected_seq, received_seq, detected_at_utc)` and invoke an optional asynchronous REST backfill callback (implemented via `references/transport-and-stealth.md`) if a historical endpoint exists.
- **Producer-Consumer Isolation & Backpressure**:
  - The socket reader coroutine MUST do minimal work: stamp `fetched_at_utc` and push raw frames into a bounded `asyncio.Queue(maxsize=1000)`.
  - Decoding, `pydantic` validation, and SQLite/Parquet writes run in a separate consumer coroutine so disk I/O never stalls heartbeats.
  - Define an explicit overflow policy (`QueueFull` increments a logged drop/backpressure counter and emits an alert)—never allow unbounded queue growth.

## 3. Stream Verification Gates (Overrides Batch Gate 1B & Gate 3)
Because live streams cannot replay identical historical windows on demand, substitute these gates for Mode Stream:

- **Gate 1B (Live Capture Probe)**:
  - Establish a clean connection, capture at least 3 valid decoded frames persisted as raw bytes plus redacted `RawSnapshot` `.meta.json` envelopes in `data/raw/<source>/`, and confirm at least one keepalive Ping/Pong cycle completes cleanly.
- **Gate 3 (Local Mock Resilience Suite)**:
  - Provide deterministic `pytest` tests (`tests/test_stream.py`) running against a local mock WebSocket server verifying all three behaviors:
    1. Forced server drop triggers bounded backoff reconnect and automatic subscription replay;
    2. Injected `seq` jump emits structured gap diagnostics and invokes the backfill hook;
    3. Artificially slow consumer fills the bounded `asyncio.Queue` and triggers explicit backpressure logging without starving Ping/Pong heartbeats.