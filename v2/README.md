# note Pulse 2.0

## Goal
Enable evidence-based editorial decisions with a concise mobile-first dashboard. Existing implementation is a reference, not a dependency.

## Architecture
- Preserve original history and category mappings. Never overwrite source history during migration.
- Collector, validation, versioned data contract, analysis functions, and presentation are separate layers.
- One stylesheet and modular JavaScript; no legacy CSS cascade or duplicate rankings.
- Read-only dashboard; never expose credentials or collection internals.

## First release
1. Data health and last successful observation.
2. Current totals and actual observation-to-observation differences.
3. Exact-date 7/30-day comparisons only with comparable observations; otherwise 記録中.
4. Category-level changes with article counts and evidence limitations.
5. IMP/PV/reactions, with missing and zero-denominator values distinguished.
6. Searchable article detail, growth charts and follower history.

## Release gates
- Audit raw history and contract before connecting live data.
- No inferred historical values or synthetic production data.
- Verify calculation fixtures, missing values, stale observations, negative changes, article disappearance, and duplicate IDs.
- Verify narrow mobile and desktop layouts, accessibility and external links.
- Publish preview independently; retain main until acceptance and rollback plan are ready.
- Prototype data must be visibly labeled and isolated from production.
