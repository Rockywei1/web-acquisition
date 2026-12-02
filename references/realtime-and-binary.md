# Reference: Real-Time Streaming & Binary Protocol Decoding (Layer 2C)

Use this manual for WebSocket (`ws://` / `wss://`), Server-Sent Events (SSE), gRPC-Web, or endpoints streaming compressed and binary-serialized frames. Pair with [http-and-session.md](./http-and-session.md) when the HTTP Upgrade handshake requires session cookies or aligned TLS parameters from `IdentityProfile`.

## 1. Wire-Format Inspection Pipeline (Artifact-First)

Never guess binary frame layouts. Require 2–3 captured raw frames (Hex or Base64 from DevTools Network -> WS -> Messages) in Phase 0 and classify strictly in order:

1. **Framing / Sub-Protocol Prefix**:
   - Inspect text or binary wrappers first: Socket.IO (`42[...]`), SignalR (`\x1e` record separator), STOMP, SSE (`data: ...\n\n`), or gRPC-Web 5-byte frame headers (`[1-byte flags][4-byte big-endian length]`).
2. **Compression Magic Bytes**:
   - `1f 8b` -> `gzip.decompress`
   - `78 9c` / `78 da` / `78 01` -> `zlib.decompress`
   - Raw Deflate (RFC 7692 `permessage-deflate`) -> `zlib.decompress(payload, -zlib.MAX_WBITS)`
   - `28 b5 2f fd` -> `zstandard.ZstdDecompressor().decompress`
   - Brotli -> `brotli.decompress`
3. **Serialization Format**:
   - **Length-Prefixed / Struct Framing**: Inspect leading 2/4/8 bytes for endianness, frame length, and opcode fields via `struct.unpack`.
   - **Protobuf (without `.proto`)**: Decode raw wire tags with `protoc --decode_raw` or `blackboxprotobuf`, cross-referencing field semantics against frontend type definitions where available. Report unconfirmed field tags as `[UNVERIFIED]`.
   - **MessagePack / CBOR / BSON**: Decode via `msgpack`, `cbor2`, or `bson` and inspect concrete value types before locking Pydantic models in Phase 2.
   - **JSON**: Decode UTF-8 and hand off to [etl-and-storage.md](./etl-and-storage.md) for strict Pydantic v2 validation.

## 2. Resilient Async Stream Architecture (`websockets` Default)

Every production stream consumer MUST implement these five reliability controls rather than a bare `while True: await ws.recv()` loop:

- **Handshake Alignment, Redaction & Single-Writer Pack Storage**:
  - Supply required `Origin`, `User-Agent`, sub-protocols, and cookies from `IdentityProfile.cookies_path` during the RFC 6455 HTTP/1.1 Upgrade handshake, preserving both observed header name casing and header ordering (or lowercase pseudo-header ordering on RFC 8441 HTTP/2 extended CONNECT).
  - Default to `websockets`; switch to `curl_cffi` `AsyncSession.ws_connect` when the Upgrade handshake requires TLS/ALPN alignment with `IdentityProfile.tls_impersonate`.
  - Redact secrets per `SKILL.md` Section 2 and route raw frames through a **single dedicated pack-writer coroutine** writing `pack-<NNNN>.bin` + `.meta.jsonl` (`payload_offset` + `payload_length`, defined in [etl-and-storage.md](./etl-and-storage.md)) so concurrent channels never interleave byte offsets or create millions of tiny files.
- **Dual Keepalive & Stale Feed Watchdog**:
  - Enable RFC 6455 Ping/Pong (`ping_interval`, `ping_timeout`) AND handle application-level heartbeat frames (such as JSON ping/pong messages) when required by the protocol.
  - Record `last_message_monotonic` on every frame; force-close and reconnect if silence exceeds `stale_timeout_s` so half-open TCP sockets never hang silently.
- **Bounded Backoff & Subscription Replay**:
  - Maintain an explicit `subscriptions` registry in memory.
  - Reconnect on disconnect with bounded exponential backoff plus jitter (`1s -> 2s -> 4s ... max 60s`). Refresh expired profiles via `SessionProvider.acquire` before replaying channel subscriptions; halt cleanly via `GateBlockedError` if authentication is rejected (`401`/`403`).
- **Sequence Tracking & Gap Recovery**:
  - Track per-channel monotonic `seq` IDs or interval timestamps (`last_seq[channel]`).
  - When `received_seq > expected_seq`, emit structured gap diagnostics `(channel, expected_seq, received_seq, detected_at_utc)` and trigger an optional async REST backfill callback if historical endpoints exist.
- **Producer-Consumer Isolation & Backpressure**:
  - Keep the socket reader coroutine minimal: stamp `fetched_at_utc` and push raw frames into a bounded `asyncio.Queue(maxsize=1000)`.
  - Run pack-file serialization, decompression, Pydantic validation, and SQLite/Parquet persistence in downstream consumer/writer coroutines so disk I/O never starves WebSocket heartbeats.
  - Handle `QueueFull` explicitly with a structured drop/backpressure counter and alert threshold rather than unbounded memory growth.

## 3. Stream Verification Gates (Substitutes Batch Gate 1B & Gate 3)

- **Gate 1B (Live Capture Probe)**:
  - Connect cleanly, persist at least 3 valid decoded frames via the single-writer `RawSnapshot` pack queue under `data/raw/<source>/`, and verify at least one keepalive Ping/Pong cycle succeeds.
- **Gate 3 (Local Mock Resilience Suite)**:
  - Provide deterministic `pytest` tests (`tests/test_stream.py`) against a local `127.0.0.1` mock WebSocket server verifying:
    1. Forced server disconnect triggers bounded backoff reconnect and automatic subscription replay;
    2. Injected `seq` jump emits structured gap diagnostics and invokes the backfill callback;
    3. Slow consumer fills the bounded `asyncio.Queue` and triggers explicit backpressure logging without starving Ping/Pong heartbeats.
