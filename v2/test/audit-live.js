import assert from "node:assert/strict";
import { dashboardDaily, validateApi, dateGaps } from "../analysis.js";

const endpoint = "https://sora-note-log.ashestribirth.chatgpt.site/api/data";
const response = await fetch(endpoint, { headers: { accept: "application/json" }, cache: "no-store" });
assert.equal(response.status, 200, "production data API should respond successfully");
const raw = await response.json();
const check = validateApi(raw);
assert.equal(check.ok, true, check.errors.join("; "));
const daily = dashboardDaily(raw.funnelHistory);
assert.ok(daily.length > 0, "official daily history exists");
const articleKeys = raw.articles.map(a => a.key);
assert.equal(new Set(articleKeys).size, articleKeys.length, "no duplicate current article keys");
const latest = raw.latest;
assert.equal(latest.articleCount, raw.articles.length, "published article count matches article list");
const sum = (key) => raw.articles.reduce((n, a) => n + (typeof a[key] === "number" ? a[key] : 0), 0);
for (const [summary, article] of [["totalPv", "pv"], ["totalLikes", "likes"], ["totalComments", "comments"]]) assert.equal(latest[summary], sum(article), `${summary} reconciles to the current article list`);
const lastOfficial = daily.at(-1);
console.log(JSON.stringify({
  status: response.status,
  latestSummaryDate: latest.date,
  latestOfficialDate: lastOfficial.date,
  latestOfficialArticleRows: lastOfficial.articleCount,
  publishedArticles: raw.articles.length,
  officialHistoryDays: daily.length,
  missingOfficialDates: dateGaps(daily, daily[0].date, daily.at(-1).date),
  legacyCumulativeTotalsReconcile: true,
}, null, 2));
