# Reference: Domain-Agnostic ETL, Parsing & Storage (Layer 3 — Mandatory)

All acquisition modes route captured `RawSnapshot` artifacts through this layer before persistence or downstream consumption.

## 1. Offline Snapshot Consumption
- `parser.py` MUST NEVER import networking or browser libraries (`curl_cffi`, `httpx`, `websockets`, `playwright`, `camoufox`, `patchright`).
- Every parser entry point accepts a `RawSnapshot` metadata object (plus unmodified bytes read from `snapshot.payload_path`) and returns `(list[TargetModel], list[QuarantineEntry])`.
- Derive `ingested_at_utc` / `available_ts_utc` strictly from `snapshot.fetched_at_utc` so re-running offline parsers is 100% deterministic.

## 2. Static HTML & Document Extraction Rules
- **Embedded JSON State First**: On SSR/hybrid HTML snapshots, extract structured JSON from `<script>` tags (`__NEXT_DATA__`, `__NUXT__`, `window.__INITIAL_STATE__`, `application/ld+json`) before writing CSS selectors.
- **Resilient HTML Parsing (`selectolax`)**: Anchor selectors to semantic attributes (`id`, `data-*`, `itemprop`, ARIA roles) rather than generated utility or CSS-in-JS hash classes (e.g., `.css-1a2b3c`).
- **PDF & Structured Documents (`pdfplumber` + `pymupdf`)**:
  - Use `pdfplumber` with explicit coordinate/line `table_settings` for structured financial, statistical, or catalog tables rather than naive whitespace splitting.
  - Use `pymupdf` (`fitz`) for fast native text extraction, page metadata, and embedded attachment discovery.
  - Handle multi-page table continuations explicitly by detecting repeated header rows and forward-filling merged group cells.
  - Run automated checksum reconciliation whenever a table contains `Total` / `Subtotal` rows; route mismatches or textless scanned PDFs to quarantine instead of polluting target tables.

## 3. Schema Drift, Validation & Quarantine Gate (Pydantic v2)
- Define strict `pydantic` v2 models using `model_config = ConfigDict(extra="ignore")` with `@field_validator` / `@model_validator` (ban legacy v1 `.dict()`, `.parse_obj()`, and `@validator`).
- Prefer `model_validate_json()` or `TypeAdapter` when parsing raw JSON bytes directly to leverage the Rust `pydantic-core` fast path; avoid untyped `Any` fields.
- **Fail Loudly on Drift**: When upstream changes drop mandatory keys, flip types, or introduce unexpected `null`/`NaN` values, NEVER coerce silently to `0` or `""`. Route invalid records to `data/quarantine/<source>/<YYYY-MM-DD>/<snapshot_id>.jsonl` using this exact envelope:

```python
from pydantic import BaseModel

class QuarantineEntry(BaseModel):
    snapshot_id: str
    source: str
    endpoint_key: str
    fetched_at_utc: str
    validation_error: str
    raw_record_excerpt: str   # Truncated (max 1000 chars), secrets redacted
```

- **Numeric & Time Normalization**:
  - Strip currency symbols and thousands separators; convert parenthesized negatives `(12.5)` -> `-12.5`; expand unit suffixes (`K`/`M`/`B`) explicitly into base units.
  - Preserve `Decimal` (or scaled integers) for monetary prices, rates, and quantities where binary float drift causes downstream errors.
  - Normalize every timestamp to **UTC** (ISO-8601 `Z` string or integer Unix milliseconds). Never persist timezone-naive local timestamps; bind an explicit source timezone constant before UTC conversion.

## 4. Pluggable Storage Profiles
Select the profile matching the target domain in Phase 0:

### Profile A — Entity & Catalog Records (E-commerce, Listings, Profiles, Metadata)
- **Engine**: SQLite (WAL mode) with `PRIMARY KEY (source, entity_id)` and `INSERT ... ON CONFLICT DO UPDATE` (Upsert).
- **Change Tracking**: Maintain `content_sha256`, `first_seen_utc`, and `last_updated_utc` to track incremental diffs cleanly without row duplication.

### Profile B — Time-Series & Quantitative Data (Markets, Metrics, Telemetry)
- **Point-in-Time Discipline**: Record dual UTC timestamps whenever publication lag exists:
  - `event_ts_utc`: Underlying period or event timestamp.
  - `available_ts_utc`: Bound to `snapshot.fetched_at_utc` (eliminates look-ahead bias in backtesting).
- **Engines**:
  - Live/incremental ingestion: SQLite WAL with `PRIMARY KEY (source, symbol, event_ts_utc)`.
  - Historical archive & wide analytical reads: Partitioned Parquet (`data/parquet/<source>/<symbol>/year=YYYY/month=MM/part.parquet`) written via `polars` (2.x strict schema mode) using **temp file + atomic `os.replace()`** to prevent partial-write corruption.

### Profile C — Document & Text Archives (Reports, Articles, Media Metadata)
- **Deduplication**: Content-addressed via `payload_sha256`; store metadata index in SQLite and immutable raw/extracted files via atomic rename.

## 5. SQLite Baseline & Checkpointing
Initialize every SQLite connection with:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
```

Maintain a dedicated checkpoint table so interrupted batch jobs resume cleanly from the last committed page/cursor:

```sql
CREATE TABLE IF NOT EXISTS pipeline_checkpoints (
    source TEXT NOT NULL,
    endpoint_key TEXT NOT NULL,
    cursor TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL,
    PRIMARY KEY (source, endpoint_key)
);
```