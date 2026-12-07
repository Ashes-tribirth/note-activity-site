import test from "node:test";
import assert from "node:assert/strict";
import { addDays, aggregatePeriod, comparePeriods, dateGaps, dateKey, dashboardDaily, escapeHtml, followerDelta, oldArticleDelta, relativeRatio, snapshotFreshness, validateApi } from "../analysis.js";

test("snapshot freshness detects stale, missing and future timestamps", () => {
  const now = Date.parse("2026-12-07T03:00:00Z");
  assert.equal(snapshotFreshness("2026-12-05T03:00:00Z", now), "recent");
  assert.equal(snapshotFreshness("2026-12-05T02:59:59Z", now), "old");
  assert.equal(snapshotFreshness(null, now), "unknown");
  assert.equal(snapshotFreshness("invalid", now), "unknown");
  assert.equal(snapshotFreshness("2026-12-07T03:06:00Z", now), "future");
});

const day = (date, values = {}) => ({ date, ...values });

test("calendar helpers validate dates and cross month boundaries", () => {
  assert.equal(dateKey("2026-12-04"), "2026-12-04");
  assert.equal(dateKey("2026-02-30"), null);
  assert.equal(addDays("2026-12-01", -1), "2026-11-30");
});

test("period aggregation reports missing dates and never fills them", () => {
  const rows = [day("2026-12-01", { value: 2 }), day("2026-12-03", { value: 4 })];
  const period = aggregatePeriod(rows, "2026-12-03", 3, row => row.value);
  assert.equal(period.sum, 6);
  assert.equal(period.presentDays, 2);
  assert.deepEqual(period.missingDates, ["2026-12-02"]);
  assert.equal(period.complete, false);
});

test("period comparison is withheld if either window is incomplete", () => {
  const rows = Array.from({ length: 14 }, (_, i) => day(addDays("2026-11-20", i), { value: i + 1 })).filter(r => r.date !== "2026-11-24");
  const result = comparePeriods(rows, "2026-12-03", 7, row => row.value);
  assert.equal(result.comparable, false);
  assert.equal(result.delta, null);
});

test("period comparison uses exact adjacent calendar windows", () => {
  const rows = Array.from({ length: 14 }, (_, i) => day(addDays("2026-11-20", i), { value: i + 1 }));
  const result = comparePeriods(rows, "2026-12-03", 7, row => row.value);
  assert.equal(result.comparable, true);
  assert.equal(result.current.sum, 77);
  assert.equal(result.previous.sum, 28);
  assert.equal(result.delta, 49);
});

test("API validation catches duplicate articles and flags inconsistent totals", () => {
  const raw = { ready: true, summaries: [{ date: "2026-12-04", totalPv: 5, totalLikes: 1, totalComments: 0 }], followers: [], articles: [{ key: "a", pv: 3, likes: 1, comments: 0 }, { key: "a", pv: 1, likes: 0, comments: 0 }], articleHistory: [], funnelHistory: [] };
  const result = validateApi(raw);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(x => x.includes("重複記事キー")));
});

test("daily dashboard aggregation preserves actual zero and treats missing day as absent", () => {
  const daily = dashboardDaily([{ date: "2026-12-03", coverage: { status: "complete" }, articles: [{ key: "a", impressions: 0, pageviews: 0, likes: 0, comments: 0 }] }]);
  assert.equal(daily[0].totals.impressions, 0);
  assert.deepEqual(dateGaps(daily, "2026-12-02", "2026-12-03"), ["2026-12-02"]);
});

test("partial official metrics remain missing instead of becoming zero", () => {
  const daily = dashboardDaily([{ date: "2026-12-03", coverage: { status: "complete" }, articles: [{ key: "a", impressions: 10, pageviews: null, likes: 0, comments: 0 }] }]);
  assert.equal(daily[0].totals.impressions, null);
  assert.equal(daily[0].totals.pageviews, null);
});

test("zero denominator is not represented as zero percent", () => {
  assert.equal(relativeRatio(0, 0), null);
  assert.equal(relativeRatio(2, 0), null);
  assert.equal(relativeRatio(3, 12), 0.25);
});

test("external article text is escaped before rendering", () => {
  assert.equal(escapeHtml(`<img src=x onerror='run()'>`), "&lt;img src=x onerror=&#39;run()&#39;&gt;");
});

test("article and follower changes require the exact comparison date", () => {
  const history = [day("2026-11-26", { key: "a", pv: 10 }), day("2026-12-04", { key: "a", pv: 16 })];
  assert.equal(oldArticleDelta(history, "a", "2026-12-04", 7), null);
  const followers = [day("2026-11-27", { followerCount: 100, followingCount: 20 }), day("2026-12-04", { followerCount: 103, followingCount: 21 })];
  assert.equal(followerDelta(followers, "2026-12-04", 7).followerDelta, 3);
});
