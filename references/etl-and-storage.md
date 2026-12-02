# Reference: Domain-Agnostic ETL, Parsing & Storage (Layer 3 — Mandatory)

All acquisition tracks route captured `RawSnapshot` artifacts through this layer before persistence or downstream consumption.

## 1. Offline Snapshot Consumption & Pack Storage Modes

- `parser.py` MUST NOT import networking or browser packages (`curl_cffi`, `httpx`, `requests`, `websockets`, `playwright`, `camoufox`, `patchright`).
- Every parser entry point accepts a `RawSnapshot` envelope and reads unmodified payload bytes from `snapshot.payload_path` (reading the full file when `snapshot.payload_offset is None`, or seeking to `snapshot.payload_offset` and reading `snapshot.payload_length` bytes in Append-Only Pack Mode), verifying `snapshot.payload_sha256` before returning `(list[TargetModel], list[QuarantineEntry])`.
- Use **Standalone File Mode** (`data/raw/<source>/<snapshot_id>.bin` + `.meta.json`) for `< 1,000` artifacts or standalone PDFs. Use **Append-Only Pack Mode** (`data/raw/<source>/<YYYY-MM-DD>/pack-<NNNN>.bin` rolled at 128 MB + `.meta.jsonl`) for `>= 1,000` records or streaming feeds to prevent NTFS/inode small-file exhaustion.
- Derive `ingested_at_utc` / `available_ts_utc` strictly from `snapshot.fetched_at_utc` so offline parser replays remain 100% deterministic.

## 2. Static HTML & Document Extraction Rules

- **Embedded JSON State First**: On SSR or hybrid HTML snapshots, extract structured JSON from `<script>` blocks (`__NEXT_DATA__`, `__NUXT__`, `window.__INITIAL_STATE__`, `application/ld+json`) before writing DOM selectors.
- **Semantic HTML Parsing (`selectolax`)**: Anchor CSS selectors to stable semantic attributes (`id`, `data-*`, `itemprop`, ARIA roles, semantic table structure) rather than generated utility or CSS-in-JS hash classes.
- **PDF & Structured Documents (`pdfplumber` + `pymupdf`)**:
  - Use `pdfplumber` with explicit coordinate/line `table_settings` for structured financial, statistical, or catalog tables rather than whitespace splitting.
  - Use `pymupdf` (`fitz`) for fast native text extraction, page metadata, and embedded attachment inspection.
  - Handle multi-page table continuations by detecting repeated header rows and forward-filling merged group cells.
  - Reconcile row sums whenever `Total` / `Subtotal` rows exist; route checksum mismatches or textless scanned PDFs to `QuarantineEntry` rather than polluting target tables.

## 3. Schema Drift, Validation & Quarantine Gate (Pydantic v2)

- Define strict `pydantic` v2 models with `model_config = ConfigDict(extra="ignore")` and `@field_validator` / `@model_validator` (never use legacy v1 `.dict()`, `.parse_obj()`, or `@validator`).
- Use `model_validate_json()` or `TypeAdapter` on raw JSON bytes to run on the `pydantic-core` fast path; avoid untyped `Any` fields.
- **Fail Loudly on Drift**: When upstream responses drop required keys, flip types, or emit unexpected `null`/`NaN` values, never coerce silently to `0` or `""`. Route invalid records to `data/quarantine/<source>/<YYYY-MM-DD>/<snapshot_id>.jsonl` using this exact schema:

```python
from pydantic import BaseModel

class QuarantineEntry(BaseModel):
    snapshot_id: str
    source: str
    endpoint_key: str
    fetched_at_utc: str
    validation_error: str
    raw_record_excerpt: str
```

- Truncate `raw_record_excerpt` to at most 1000 characters with all secrets redacted per `SKILL.md` Section 2.
- **Numeric & Time Normalization**:
  - Strip currency symbols and thousands separators; convert parenthesized negatives `(12.5)` to `-12.5`; expand unit suffixes (`K`/`M`/`B`) explicitly into base units.
  - Use `Decimal` (or scaled integers) for monetary amounts, rates, and quantities where binary float drift causes precision loss.
  - Normalize every timestamp to **UTC** (ISO-8601 `Z` string or integer Unix milliseconds). Bind an explicit source timezone constant before converting timezone-naive strings to UTC.

## 4. Pluggable Storage Profiles

Select the profile matching the target domain in Phase 0:

### Profile A — Entity & Catalog Records (Listings, Catalogs, Directory Metadata)
- **Engine**: SQLite (WAL mode) with `PRIMARY KEY (source, entity_id)` and `INSERT ... ON CONFLICT DO UPDATE` upserts.
- **Change Tracking**: Persist `content_sha256`, `first_seen_utc`, and `last_updated_utc` to track incremental diffs without duplicate rows.

### Profile B — Time-Series & Quantitative Data (Markets, Metrics, Telemetry)
- **Point-in-Time Discipline**: Record dual UTC timestamps whenever publication lag exists:
  - `event_ts_utc`: Underlying event or reporting period timestamp.
  - `available_ts_utc`: Bound to `snapshot.fetched_at_utc` to prevent look-ahead bias in backtests.
- **Engines**:
  - Live incremental writes: SQLite WAL with `PRIMARY KEY (source, symbol, event_ts_utc)`.
  - Analytical archive: Partitioned Parquet (`data/parquet/<source>/<symbol>/year=YYYY/month=MM/part.parquet`) written via `polars` (2.x strict schema) using a temporary file plus atomic `os.replace()`.

### Profile C — Document & Text Archives (Reports, Filings, Articles)
- **Deduplication**: Content-addressed by `payload_sha256` with metadata indexed in SQLite and immutable extracted artifacts committed via atomic rename.

## 5. SQLite Baseline, Cursor Checkpoints & Two-Stage Frontier Queue

Initialize every SQLite connection with:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
```

Use `pipeline_checkpoints` for linear cursor/page endpoints, and `crawl_frontier` for multi-stage `list -> detail` fan-out so failed or gate-blocked detail URLs retry or pause independently without rolling back list cursors:

```sql
CREATE TABLE IF NOT EXISTS pipeline_checkpoints (
    source TEXT NOT NULL,
    endpoint_key TEXT NOT NULL,
    cursor TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL,
    PRIMARY KEY (source, endpoint_key)
);

CREATE TABLE IF NOT EXISTS crawl_frontier (
    source TEXT NOT NULL,
    task_key TEXT NOT NULL,
    stage TEXT NOT NULL,
    parent_key TEXT,
    target_url TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'leased', 'done', 'failed', 'blocked')),
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    updated_at_utc TEXT NOT NULL,
    PRIMARY KEY (source, task_key)
);

CREATE INDEX IF NOT EXISTS idx_frontier_poll ON crawl_frontier (source, state, stage);
```
