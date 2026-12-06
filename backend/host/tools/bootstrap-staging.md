# Bootstrap ZIP candidate staging (development only)

This slice is **not a production migration or import API**. It stages the seven audited quota/resource catalog CSVs and records metadata for every file in the verified ZIP, without changing the active pricing catalog. The remaining rule CSVs are not mapped or activated.

The existing pinned inventory is the independent trust anchor. The ZIP is verified and parsed once; the staging writer consumes that same checked content. Candidate identity is tenant + package format + explicit version, with exact source revision, inventory SHA-256, canonical manifest SHA-256 and counts. Different ZIP compression can be retried if the manifest is unchanged. Same-version different content is rejected. Exact raw text, source path, record ordinal, composite source keys and SHA-256 are retained; no decimal coercion or silent deduplication.

The staging transaction writes metadata and catalog rows in bounded SQL batches and reads back every stored row against the expected rows before commit. A same-version replay verifies rather than repairs stored data. The database probe uses synthetic data only; tests cover ZIP reassembly, conflict, cross-tenant separation, database-triggered rollback, and corruption rejection. The storage receipt does not authorize calculation.

`bootstrap-stage.py` currently supports only an explicitly labelled disposable local MySQL container and the isolated `wcp_bootstrap_staging_probe` schema, created by applying `bootstrap-staging-candidate.sql` to an empty database. It is not an instruction to run against a production database. The real-source CLI is disabled in CI; no source rows or SQL are printed. Real data needs authorized local bytes and a private test host. No production access, persistence, activation, fee mapping, search API, or project adoption is claimed.

The disposable smoke also creates a full-scale authored catalog with 97,866 records and repeats the complete readback; matching record counts do not prove native source pricing correctness.

Synthetic checks: `python3 backend/host/tools/test-bootstrap-stage.py`; real disposable DB smoke runs inside the existing foundation runtime script.
