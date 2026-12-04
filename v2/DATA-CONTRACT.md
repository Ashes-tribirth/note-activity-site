# note Pulse 2.0 data contract

## Source

The read-only dashboard consumes `https://sora-note-log.ashestribirth.chatgpt.site/api/data`. The current API is the sanitized output of the existing collection pipeline. Its shape is adapted in `analysis.js`; the site does not read private repository files, cookies, or collection credentials.

## Current API mapping

| API field | Meaning in 2.0 | Handling |
| --- | --- | --- |
| `latest`, `summaries` | Daily snapshot totals and article count from the older note stats endpoint | Display the latest snapshot timestamp. Values named `totalPv` are explicitly labelled legacy views and are never joined to current pageviews. |
| `articles` | Current public article list, cumulative legacy views, likes, comments, publication date and reviewed category | Current article list only; a missing historical article is not called deleted. Unknown category is shown as `要確認`. |
| `articleHistory` | Per article daily cumulative legacy view / like / comment snapshots | A change is calculated only when the exact two dates exist. No interpolation. |
| `followers` | Observed following and follower counts | Exact-date changes only. Missing dates break the chart. |
| `funnelHistory` | Daily dashboard observations for impressions, pageviews, likes and comments | Sum only values returned for that date. A date absent from the history remains a gap. An article absent from one response is not assigned zero. |
| `funnel` | Latest official dashboard observation | The latest date and number of returned article rows are shown alongside its metrics. |

The legacy `pv`/`totalPv` fields originate from `read_count`; they are not the current dashboard's `pageViewCount`. Current dashboard metrics are per selected day. Likes and comments are counts added during the selected period; they are not article-page cumulative totals.

## Time and comparisons

Dates are calendar dates in Japan Standard Time, while `collectedAt` is an ISO timestamp. Charts retain gaps. A 7-day or 30-day comparison is shown only when both adjacent calendar windows contain every required date. A partial sum is labelled as the sum of recorded days and is never presented as a full-period total. The latest official dashboard day can differ from the latest legacy snapshot day.

## Metric interpretation

note describes impressions as appearances of articles across note surfaces and pageviews as article page openings. note also states that their aggregation scopes differ, so impressions-to-pageviews is not a strict conversion rate and the two values cannot be added to reproduce the old Views metric. Pageviews include the creator's own article opens; comments include the creator's own comments. The interface therefore labels counts and dates, and does not assign a target rate or quality score.

## Known data limits at initial integration

- API snapshot checked 2026-12-04 JST: latest legacy summary is 2026-12-04; latest official daily observation is 2026-12-03.
- The official history includes 62 dates from 2026-10-02 through 2026-12-03 and is missing 2026-12-01.
- The latest official response contains 57 article rows while the current article list has 120. Unreturned article rows are treated as unknown, not zero.
- The follower and legacy series also contain missing dates; the screen surfaces recent gaps.
- The API does not expose the collection workflow's last-run status, so the UI reports API response and snapshot timestamps, not a claim that every scheduled collection stage succeeded.
