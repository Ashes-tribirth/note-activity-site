export const CATEGORIES = ["音楽・曲", "エッセイ・日常", "note・ツール", "孫子・思考", "ゲーム・趣味", "その他"];
export const METRICS = ["impressions", "pageviews", "likes", "comments"];
export const METRIC_LABELS = { impressions: "インプレッション", pageviews: "ページビュー", likes: "スキ", comments: "コメント" };
export function dateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toISOString().slice(0, 10) === value ? value : null;
}
export function addDays(day, amount) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}
export function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
export function formatNumber(value) {
  return value == null ? "—" : new Intl.NumberFormat("ja-JP").format(value);
}
export function signed(value) {
  if (value == null) return "記録中";
  return `${value > 0 ? "+" : ""}${formatNumber(value)}`;
}
export function safeDateTime(value) {
  if (!value || Number.isNaN(Date.parse(value))) return "取得日時不明";
  return new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) + " JST";
}
export function snapshotFreshness(value, now = Date.now()) {
  const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return "unknown";
  if (timestamp > now + 5 * 60 * 1000) return "future";
  return now - timestamp > 48 * 60 * 60 * 1000 ? "old" : "recent";
}
function uniqueRows(rows, key) {
  const seen = new Set(), duplicates = [];
  for (const row of rows) {
    const id = row?.[key];
    if (id == null || id === "") continue;
    if (seen.has(id)) duplicates.push(id); else seen.add(id);
  }
  return duplicates;
}

export function validateApi(raw) {
  const errors = [], warnings = [];
  if (!raw || raw.ready !== true) errors.push("APIがready状態ではありません。");
  for (const key of ["summaries", "followers", "articles", "articleHistory", "funnelHistory"]) {
    if (!Array.isArray(raw?.[key])) errors.push(`${key}が配列ではありません。`);
  }
  if (errors.length) return { ok: false, errors, warnings, raw: null };
  if (raw.articles.some(a => !a.key)) errors.push("記事キーがない行があります。");
  const duplicateArticles = uniqueRows(raw.articles, "key");
  if (duplicateArticles.length) errors.push(`重複記事キーが${duplicateArticles.length}件あります。`);
  const duplicateSummaryDates = uniqueRows(raw.summaries, "date");
  const duplicateFunnelDates = uniqueRows(raw.funnelHistory, "date");
  if (duplicateSummaryDates.length) errors.push("日次サマリーに重複日があります。");
  if (duplicateFunnelDates.length) errors.push("公式指標履歴に重複日があります。");
  if (!raw.summaries.length || !raw.articles.length) errors.push("日次サマリーまたは記事一覧が空です。");
  const apiKeys = new Set(raw.articles.map(a => a.key));
  const orphanMetricRows = raw.funnelHistory.flatMap(d => d.articles || []).filter(a => !a.key);
  if (orphanMetricRows.length) errors.push("公式指標に記事キーのない行があります。");
  if (raw.funnelHistory.some(d => d.coverage?.status !== "complete")) warnings.push("一部の公式指標日に取得未完了があります。");
  if (raw.funnelHistory.flatMap(d => d.articles || []).some(a => a.key && !apiKeys.has(a.key))) warnings.push("現在の記事一覧にない記事の公式履歴があります。過去記事として保持します。");
  const latest = [...raw.summaries].sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
  if (raw.latest?.date !== latest?.date) warnings.push("APIの最新日と日次サマリーの最新日が一致しません。");
  for (const row of [...raw.summaries, ...raw.articles, ...raw.followers]) {
    for (const [key, value] of Object.entries(row)) {
      if (/(^total|^pv$|^likes$|^comments$|Count$|^articleCount$)/.test(key) && value != null && (!Number.isInteger(value) || value < 0)) warnings.push(`${key}に整数ではない値があります。`);
    }
  }
  const totals = { totalPv: "pv", totalLikes: "likes", totalComments: "comments" };
  for (const [summaryKey, articleKey] of Object.entries(totals)) {
    const values = raw.articles.map(a => num(a[articleKey]));
    if (values.some(value => value == null)) warnings.push(`記事一覧の${articleKey}に欠損があり、合計を照合できません。`);
    else if (num(latest?.[summaryKey]) != null && latest[summaryKey] !== values.reduce((sum, value) => sum + value, 0)) warnings.push(`最新サマリーと記事一覧の${summaryKey}合計が一致しません。`);
  }
  return { ok: errors.length === 0, errors, warnings, raw, latest };
}

export function rowsByDate(rows) {
  return new Map([...rows].filter(r => dateKey(r.date)).map(r => [r.date, r]));
}
export function dateGaps(rows, from, to) {
  const map = rowsByDate(rows), missing = [];
  for (let day = from; day <= to; day = addDays(day, 1)) if (!map.has(day)) missing.push(day);
  return missing;
}
export function aggregatePeriod(rows, endDate, length, valueFn) {
  const startDate = addDays(endDate, -(length - 1));
  const map = rowsByDate(rows), values = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    const row = map.get(date);
    const value = row ? num(valueFn(row)) : null;
    values.push({ date, value, collected: !!row && value != null });
  }
  const present = values.filter(x => x.collected);
  const sum = present.reduce((total, x) => total + (num(x.value) ?? 0), 0);
  return { startDate, endDate, length, values, presentDays: present.length, missingDates: values.filter(x => !x.collected).map(x => x.date), complete: present.length === length, sum };
}
export function comparePeriods(rows, endDate, length, valueFn) {
  const current = aggregatePeriod(rows, endDate, length, valueFn);
  const previous = aggregatePeriod(rows, addDays(current.startDate, -1), length, valueFn);
  const comparable = current.complete && previous.complete;
  return { current, previous, delta: comparable ? current.sum - previous.sum : null, comparable };
}
export function dashboardDaily(funnelHistory) {
  return [...funnelHistory].filter(day => dateKey(day.date)).sort((a, b) => a.date.localeCompare(b.date)).map(day => {
    const rows = Array.isArray(day.articles) ? day.articles : [];
    const completeRows = day.coverage?.status === "complete" && rows.length > 0 && rows.every(row => row.coverageStatus !== "partial" && METRICS.every(metric => num(row[metric]) != null));
    const totals = Object.fromEntries(METRICS.map(metric => [metric, completeRows ? rows.reduce((sum, row) => sum + num(row[metric]), 0) : null]));
    return { date: day.date, collectedAt: day.collectedAt, coverage: day.coverage?.status || "unknown", articleCount: rows.length, totals, rows };
  });
}
export function categoryPerformance(raw, endDate, length) {
  const days = dashboardDaily(raw.funnelHistory), dayMap = new Map(days.map(d => [d.date, d]));
  const categories = [...CATEGORIES, "要確認"];
  const articleMap = new Map(raw.articles.map(a => [a.key, a]));
  const result = categories.map(category => {
    const period = aggregatePeriod(days, endDate, length, day => day.rows.filter(r => (articleMap.get(r.key)?.category || "要確認") === category).reduce((s, r) => s + (num(r.pageviews) ?? 0), 0));
    const recentRows = (dayMap.get(endDate)?.rows || []).filter(r => (articleMap.get(r.key)?.category || "要確認") === category);
    const recentPV = recentRows.length && recentRows.every(r => num(r.pageviews) != null) ? recentRows.reduce((s, r) => s + num(r.pageviews), 0) : null;
    const recentArticleCount = new Set(recentRows.map(r => r.key)).size;
    const articleCount = raw.articles.filter(a => (a.category || "要確認") === category).length;
    return { category, articleCount, recentArticleCount, recentPV, pvSum: period.sum, periodComplete: period.complete, missingDates: period.missingDates };
  });
  return result.filter(r => r.articleCount || r.recentArticleCount || (r.recentPV ?? 0) > 0).sort((a, b) => (b.recentPV ?? -Infinity) - (a.recentPV ?? -Infinity) || a.category.localeCompare(b.category, "ja"));
}
export function followerDelta(followers, endDate, days = 7) {
  const map = rowsByDate(followers), latest = map.get(endDate), beforeDate = addDays(endDate, -days), before = map.get(beforeDate);
  const missingDates = dateGaps(followers, beforeDate, endDate);
  const followingDelta = latest && before && num(latest.followingCount) != null && num(before.followingCount) != null ? num(latest.followingCount) - num(before.followingCount) : null;
  const followerChange = latest && before && num(latest.followerCount) != null && num(before.followerCount) != null ? num(latest.followerCount) - num(before.followerCount) : null;
  return { latest, before, beforeDate, missingDates, followingDelta, followerDelta: followerChange };
}
export function oldArticleDelta(history, articleKey, latestDate, days = 7) {
  const rows = history.filter(r => r.key === articleKey), map = rowsByDate(rows), latest = map.get(latestDate), before = map.get(addDays(latestDate, -days));
  return latest && before && num(latest.pv) != null && num(before.pv) != null ? latest.pv - before.pv : null;
}
export function relativeRatio(numerator, denominator) {
  return num(numerator) == null || num(denominator) == null || denominator === 0 ? null : numerator / denominator;
}
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

