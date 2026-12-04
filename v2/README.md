# note Pulse 2.0

## Goal
Enable evidence-based editorial decisions with a concise dashboard. Existing implementation is a reference, not a dependency.

## Architecture
- Preserve original history and category mappings. Never overwrite source history during migration.
- Preserve the already-running collector and sanitized API while replacing the presentation and calculation layer. The existing collector uses private GitHub Secrets and appends the source history; the new read-only client does not modify it.
- API adapter, validation, date-window analysis, and presentation are separate layers.
- One stylesheet and modular JavaScript; no legacy CSS cascade or duplicate rankings.
- Read-only dashboard; never expose credentials or collection internals.

## Release
1. API/data integrity state with source timestamps and visible recent gaps.
2. Current published article count, follower count, and latest official day's IMP/PV/likes/comments.
3. Legacy cumulative view totals remain separately and explicitly labelled; they are never joined to current pageviews.
4. Exact-date 7/30-day comparisons only with complete adjacent windows; partial sums show observed-day coverage and are not described as full periods.
5. Category view of the latest official day with returned article counts and sample limitations.
6. Searchable article table, article detail, daily official metric chart and follower history.

## Release gates
- Contract and migration audit: [`DATA-CONTRACT.md`](./DATA-CONTRACT.md).
- Audit stored totals against the live API before connecting the dashboard.
- No inferred historical values or synthetic production data.
- Verify calculation fixtures, missing values, stale observations, negative changes, article disappearance, and duplicate IDs.
- Verify narrow mobile and desktop layouts, accessibility and external links.
- Stable entry: the repository root routes to `./v2/`; the hosted page is `/note-activity-site/v2/`.
- The root page and not-found page contain no collector code or credentials.
- Prototype data must be visibly labeled and isolated from production.

## Development checks

Run `npm test` from this directory. `npm run audit:live` performs a read-only production API reconciliation; it is intentionally not part of CI because it requires a live external API. `python -m pip install -r test/requirements-browser.txt && python test/browser_smoke.py` runs live-data browser checks at desktop and mobile widths and saves screenshots under `artifacts/`.

## Rollback

The release is committed on `main` through the root-cutover pull request. To restore the former root implementation, revert that merge commit. The new dashboard remains at `/v2/` until the revert; the old implementation and its tests are recoverable from the commit immediately before the cutover. The private collector and its append-only history are independent of this rollback.
