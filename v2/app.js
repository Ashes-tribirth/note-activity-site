import { CATEGORIES, METRIC_LABELS, validateApi, formatNumber, signed, safeDateTime, snapshotFreshness, dateGaps, dashboardDaily, comparePeriods, categoryPerformance, followerDelta, oldArticleDelta, addDays, escapeHtml } from "./analysis.js";

const API = "https://sora-note-log.ashestribirth.chatgpt.site/api/data";
const $ = (selector, root = document) => root.querySelector(selector);
const esc = escapeHtml;
const nf = new Intl.NumberFormat("ja-JP");
const state = { raw: null, daily: [], metric: "impressions", stale: false, articlePage: 1 };
const officialRange = 30;

function safeNoteUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" && (url.hostname === "note.com" || url.hostname.endsWith(".note.com")) ? url.href : "https://note.com/"; }
  catch { return "https://note.com/"; }
}
function noteTimestamp(day) { return day ? safeDateTime(day.collectedAt) : "取得日時不明"; }
function health(validation) {
  const box = $("#health"), latest = state.raw.latest, officialLatest = state.daily.at(-1);
  const recentStart = addDays(latest?.date || "2026-01-01", -6);
  const legacyGaps = dateGaps(state.raw.summaries, recentStart, latest?.date || recentStart);
  const funnelGaps = officialLatest ? dateGaps(state.raw.funnelHistory, addDays(officialLatest.date, -6), officialLatest.date) : [];
  const latestFollower = [...state.raw.followers].filter(row => row.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const followerGaps = latestFollower ? dateGaps(state.raw.followers, addDays(latestFollower.date,-6), latestFollower.date) : [];
  const warnings = [...validation.warnings];
  for (const [label, time] of [["旧統計", latest?.collectedAt], ["公式指標", officialLatest?.collectedAt]]) {
    const freshness = snapshotFreshness(time);
    if (freshness === "old") warnings.push(`${label}の取得から48時間以上経過しています。`);
    if (freshness === "unknown") warnings.push(`${label}の取得日時を確認できません。`);
    if (freshness === "future") warnings.push(`${label}の取得日時が現在時刻より未来です。`);
  }
  if (legacyGaps.length) warnings.push(`旧統計の欠測日 ${legacyGaps.join("、")}`);
  if (funnelGaps.length) warnings.push(`公式指標の欠測日 ${funnelGaps.join("、")}`);
  if (followerGaps.length) warnings.push(`フォロワー履歴の欠測日 ${followerGaps.join("、")}`);
  const status = validation.errors.length ? "error" : warnings.length ? "warning" : "good";
  const title = state.stale ? "APIに接続できないため、前回読み込んだデータを表示中" : status === "good" ? "最新の保存データを読み込みました" : status === "warning" ? "一部のデータに欠測・注意があります" : "データを正しく読み込めませんでした";
  const detail = state.stale ? `保存済みデータ（${safeDateTime(state.cachedAt)}）を表示しています。` : status === "good" ? `旧統計 ${latest.date} / 公式指標 ${officialLatest?.date || "未取得"}` : [...validation.errors, ...warnings].join("　・　");
  box.className = `health ${state.stale ? "warning" : status}`;
  box.innerHTML = `<span class="health-dot"></span><div><strong>${esc(title)}</strong><p>${esc(detail)}</p><small>旧統計: ${esc(noteTimestamp({ collectedAt: latest?.collectedAt }))} ／ 公式指標: ${esc(noteTimestamp(officialLatest))}。取得処理の成否は確認できません。</small></div><button id="reload" class="quiet-button" type="button">再読み込み</button>`;
  $("#reload").addEventListener("click", load);
  $("#updatedAt").textContent = `最終更新 ${latest?.date || "—"}`;
  $("#snapshotLabel").textContent = officialLatest ? `${officialLatest.date} 単日データ ／ ${officialLatest.articleCount}記事分を取得` : "公式指標は未取得";
}

function renderKpis() {
  const latest = state.raw.latest, official = state.daily.at(-1), follows = state.raw.followers.filter(x => x.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const officialMetric = key => official ? official.totals[key] : null;
  const entries = [
    { label: "公開記事", value: formatNumber(latest.articleCount), meta: "記事一覧の現在値", tone: "blue" },
    { label: "インプレッション", value: formatNumber(officialMetric("impressions")), meta: `${official?.date || "—"} の単日・公式指標`, tone: "purple" },
    { label: "ページビュー", value: formatNumber(officialMetric("pageviews")), meta: `${official?.date || "—"} の単日・公式指標`, tone: "blue" },
    { label: "スキ", value: formatNumber(officialMetric("likes")), meta: `${official?.date || "—"} に付いた件数`, tone: "green" },
    { label: "コメント", value: formatNumber(officialMetric("comments")), meta: `${official?.date || "—"} に付いた件数`, tone: "amber" },
    { label: "フォロワー", value: formatNumber(follows?.followerCount ?? null), meta: `${follows?.date || "—"} 時点`, tone: "green" }
  ];
  $("#kpis").innerHTML = entries.map(item => `<article class="kpi ${item.tone}"><span>${esc(item.label)}</span><strong>${esc(item.value)}</strong><small>${esc(item.meta)}</small></article>`).join("");
  const pv = formatNumber(latest.totalPv), likes = formatNumber(latest.totalLikes), comments = formatNumber(latest.totalComments);
  $(".footnote").textContent = `旧統計の「ビュー」は現行のページビューと別系列です。記事ページに表示される累計は、旧ビュー ${pv}・スキ ${likes}・コメント ${comments}。新しい公式指標とは合算していません。`;
}

function renderDecision() {
  const latest = state.daily.at(-1);
  if (!latest) { $("#decisionLead").textContent = "公式指標の記録がありません。"; return; }
  const items = categoryPerformance(state.raw, latest.date, 7);
  const lead = items[0];
  const week = comparePeriods(state.daily, latest.date, 7, day => day.totals.pageviews);
  const confidence = week.comparable ? "限定的" : "不足";
  $("#decisionConfidence").textContent = `7日比較の根拠：${confidence}`;
  const leadText = lead?.category === "要確認" ? `「要確認」の記事は最新日に ${lead.recentPV == null ? "PV集計が不完全" : `${nf.format(lead.recentPV)} PV`}、${lead.recentArticleCount}本分の記録があります。分類が済むまで、テーマ別の傾向判断には使いません。` : lead ? `${lead.category}の記事は最新日に ${lead.recentPV == null ? "PV集計が不完全" : `${nf.format(lead.recentPV)} PV`}、${lead.recentArticleCount}本分の記録があります。` : `最新の公式集計日（${latest.date}）に分類できるPV記録はありません。`;
  $("#decisionLead").innerHTML = `${esc(leadText)}<span>単日の動きです。期間比較は${week.comparable ? "可能です。" : `記録中です（欠測: ${week.current.missingDates.concat(week.previous.missingDates).join("、")}）。`}</span>`;
  $("#categoryTable").innerHTML = `<div class="table-scroll"><table><thead><tr><th>分類</th><th>最新日のPV</th><th>記録記事数</th><th>公開記事数</th></tr></thead><tbody>${items.map(item => `<tr><th scope="row">${esc(item.category)}${item.category === "要確認" ? '<span class="tag pending">分類確認</span>' : ""}</th><td class="num">${formatNumber(item.recentPV)}</td><td class="num">${item.recentArticleCount}本</td><td class="num">${item.articleCount}本</td></tr>`).join("")}</tbody></table></div>`;
  $("#decisionBasis").textContent = `${latest.date}の公式応答は${latest.articleCount}記事分。記事分類は現在の一覧を使用しています。最新日の順位だけでは、分類の継続的な強さや投稿テーマの有効性は判断できません。`;
}

function rangeLabel(from, to) { return `${from.slice(5).replace("-", "/")} – ${to.slice(5).replace("-", "/")}`; }
function displayPeriod(metric, days, endDate) {
  const comparison = comparePeriods(state.daily, endDate, days, row => row.totals[metric]);
  const current = comparison.current, previous = comparison.previous;
  const currentCaption = `${current.presentDays}/${days}日取得`;
  const deltaText = comparison.comparable ? signed(comparison.delta) : "記録中";
  const gapText = current.missingDates.length || previous.missingDates.length ? `欠測: ${[...current.missingDates, ...previous.missingDates].join("、")}` : "比較期間のデータを確認中";
  return `<article class="period-card"><div class="period-top"><strong>${days}日間</strong><span>${rangeLabel(current.startDate,current.endDate)}</span></div><div class="period-value">${formatNumber(current.sum)} <small>${METRIC_LABELS[metric]}・取得済み日分</small></div><div class="period-compare"><span>前の${days}日間との差</span><b class="${comparison.comparable && comparison.delta > 0 ? "positive" : ""}">${deltaText}</b></div><small class="period-status">${currentCaption}。${comparison.comparable ? `${previous.presentDays}/${days}日取得。` : gapText}</small></article>`;
}

function chartSvg(points, label, unit, color = "#6258c7") {
  const width = 820, height = 260, pad = { l: 58, r: 20, t: 18, b: 38 }, innerW = width - pad.l - pad.r, innerH = height - pad.t - pad.b;
  const values = points.map(p => p.value).filter(v => v != null), max = Math.max(1, ...values), min = 0;
  const x = i => pad.l + i * innerW / Math.max(1, points.length - 1), y = v => pad.t + innerH - (v - min) * innerH / (max - min || 1);
  const paths = []; let segment = [];
  points.forEach((p,i) => { if (p.value == null) { if (segment.length) paths.push(segment); segment = []; } else segment.push([x(i),y(p.value)]); }); if (segment.length) paths.push(segment);
  const pathMarkup = paths.map(seg => `<path d="${seg.map(([px,py],i)=>`${i?"L":"M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
  const ticks = [0, .5, 1].map(f => { const val = Math.round(max*f), py = pad.t + innerH - innerH*f; return `<line x1="${pad.l}" y1="${py}" x2="${width-pad.r}" y2="${py}" stroke="#e6e9e6"/><text x="${pad.l-10}" y="${py+4}" text-anchor="end">${nf.format(val)}</text>`; }).join("");
  const labels = [0, Math.floor((points.length-1)/2), points.length-1].filter((v,i,a)=>a.indexOf(v)===i && points[v]).map(i=>`<text x="${x(i)}" y="${height-10}" text-anchor="${i===0?"start":i===points.length-1?"end":"middle"}">${esc(points[i].date.slice(5).replace("-","/"))}</text>`).join("");
  const circles = points.map((p,i)=>p.value == null ? "" : `<circle cx="${x(i)}" cy="${y(p.value)}" r="2.7" fill="${color}"><title>${esc(p.date)}: ${nf.format(p.value)} ${esc(unit)}</title></circle>`).join("");
  const gaps = points.map((p,i)=>p.value == null ? `<rect x="${x(i)-4}" y="${pad.t}" width="8" height="${innerH}" fill="#e9a52b" opacity=".10"><title>${esc(p.date)}: 欠測</title></rect>` : "").join("");
  return `<svg class="line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}、${esc(points[0]?.date||"")}から${esc(points.at(-1)?.date||"")}。縦軸 ${esc(unit)}">${ticks}${gaps}${pathMarkup}${circles}${labels}<text class="axis-unit" x="${pad.l}" y="12">${esc(unit)}</text></svg>`;
}

function renderTrend() {
  const last = state.daily.at(-1); if (!last) return;
  const metric = state.metric, points = [];
  const start = addDays(last.date, -(officialRange - 1)), dayMap = new Map(state.daily.map(day => [day.date,day]));
  for (let d = start; d <= last.date; d = addDays(d,1)) points.push({ date:d, value:dayMap.get(d)?.totals[metric] ?? null });
  $("#trendDates").textContent = `${rangeLabel(start,last.date)} ／ ${points.filter(p=>p.value!==null).length}/${officialRange}日取得`;
  const known = points.filter(p=>p.value!==null), total = known.reduce((s,p)=>s+p.value,0), gaps = points.filter(p=>p.value===null).map(p=>p.date);
  $("#trendSummary").innerHTML = `<strong>${nf.format(total)}</strong><span>${METRIC_LABELS[metric]}の取得済み日分合計</span><small>${known.length}日分。${gaps.length ? `欠測日はグラフに表示しています: ${gaps.join("、")}` : "対象日の記録があります。"}</small>`;
  $("#trendChart").innerHTML = chartSvg(points, `${METRIC_LABELS[metric]}の日別推移`, metric === "likes" || metric === "comments" ? "件 / 日" : "回 / 日");
  $("#periodGrid").innerHTML = displayPeriod(metric,7,last.date)+displayPeriod(metric,30,last.date);
}

function renderArticles() {
  const categorySelect=$("#categoryFilter"), selectedCategory=categorySelect.value;
  const categories=[...CATEGORIES,"要確認",...[...new Set(state.raw.articles.map(a=>a.category).filter(Boolean))].filter(c=>!CATEGORIES.includes(c)&&c!=="要確認").sort((a,b)=>a.localeCompare(b,"ja"))];
  categorySelect.innerHTML='<option value="">すべて</option>'+categories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
  if(categories.includes(selectedCategory))categorySelect.value=selectedCategory;
  const q = $("#articleSearch").value.trim().toLocaleLowerCase("ja"), category = $("#categoryFilter").value, sort = $("#articleSort").value;
  const articles = state.raw.articles.filter(a => (!q || a.title.toLocaleLowerCase("ja").includes(q)) && (!category || (a.category || "要確認") === category));
  articles.sort((a,b)=>sort === "recent" ? String(b.publishedAt||"").localeCompare(String(a.publishedAt||"")) : (Number(b[sort]||0)-Number(a[sort]||0)) || String(a.title).localeCompare(String(b.title),"ja"));
  $("#articleCount").textContent = `${articles.length} / ${state.raw.articles.length} 記事`;
  const pageSize=25, pageCount=Math.max(1,Math.ceil(articles.length/pageSize));
  state.articlePage=Math.min(state.articlePage,pageCount);
  const start=(state.articlePage-1)*pageSize, visible=articles.slice(start,start+pageSize);
  const latest = state.daily.at(-1), latestRows = new Map((latest?.rows||[]).map(r=>[r.key,r]));
  $("#articleRows").innerHTML = visible.map(a=>{
    const row=latestRows.get(a.key), official=row ? `${formatNumber(row.impressions)} IMP / ${formatNumber(row.pageviews)} PV` : "取得対象外";
    return `<tr><td class="title-cell"><button class="article-open" type="button" data-key="${esc(a.key)}">${esc(a.title)}</button><a class="external" href="${esc(safeNoteUrl(a.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(a.title)}をnoteで開く">↗</a></td><td>${esc(a.category||"要確認")}</td><td>${esc(String(a.publishedAt||"").slice(0,10)||"不明")}</td><td class="num">${formatNumber(a.pv)}</td><td class="num">${formatNumber(a.likes)}</td><td class="num">${formatNumber(a.comments)}</td><td>${official}</td></tr>`;
  }).join("") || '<tr><td colspan="7" class="empty-row">該当する記事はありません。</td></tr>';
  const end=Math.min(start+pageSize,articles.length);
  $("#articlePagination").innerHTML=`<span>${articles.length?`${start+1}–${end} / ${articles.length}件`:"0件"}</span><div><button type="button" data-page="prev" ${state.articlePage<=1?"disabled":""}>前へ</button><button type="button" data-page="next" ${state.articlePage>=pageCount?"disabled":""}>次へ</button></div>`;
  for(const button of $("#articlePagination").querySelectorAll("[data-page]"))button.addEventListener("click",()=>{state.articlePage+=button.dataset.page==="next"?1:-1;renderArticles();$("#articlePagination").scrollIntoView({block:"nearest",behavior:"smooth"});});
  for (const button of $("#articleRows").querySelectorAll("[data-key]")) button.addEventListener("click",()=>showArticle(button.dataset.key));
}

function showArticle(key) {
  const article=state.raw.articles.find(a=>a.key===key); if(!article)return;
  const dialog=$("#articleDialog"), history=state.raw.articleHistory.filter(r=>r.key===key).sort((a,b)=>a.date.localeCompare(b.date));
  const oldDelta=oldArticleDelta(state.raw.articleHistory,key,state.raw.latest.date,7);
  const official=state.daily.at(-1)?.rows.find(r=>r.key===key);
  const recentRows=history.slice(-10);
  $("#articleDetail").innerHTML=`<p class="eyebrow">ARTICLE DETAIL</p><h2>${esc(article.title)}</h2><p class="detail-category">${esc(article.category||"要確認")} ／ 公開 ${esc(String(article.publishedAt||"不明").slice(0,10))}</p><a class="detail-link" href="${esc(safeNoteUrl(article.url))}" target="_blank" rel="noopener noreferrer">noteで記事を読む ↗</a><div class="detail-kpis"><div><small>旧ビュー累計</small><strong>${formatNumber(article.pv)}</strong></div><div><small>スキ累計</small><strong>${formatNumber(article.likes)}</strong></div><div><small>コメント累計</small><strong>${formatNumber(article.comments)}</strong></div><div><small>旧ビュー 7日差</small><strong>${signed(oldDelta)}</strong></div></div><h3>最新の公式単日データ${state.daily.at(-1)?.date?` · ${esc(state.daily.at(-1).date)}`:""}</h3><p>${official ? `${formatNumber(official.impressions)} IMP ／ ${formatNumber(official.pageviews)} PV ／ ${formatNumber(official.likes)} スキ ／ ${formatNumber(official.comments)} コメント` : "この日の公式取得対象ではありません。0として扱っていません。"}</p><h3>旧統計の履歴</h3><div class="detail-history">${recentRows.map(r=>`<div><time>${esc(r.date)}</time><span>ビュー ${formatNumber(r.pv)}</span><span>スキ ${formatNumber(r.likes)}</span><span>コメント ${formatNumber(r.comments)}</span></div>`).join("")||"履歴がありません。"}</div><p class="footnote">旧統計の履歴は現行公式ページビューの履歴とは別系列です。7日差は両端の日付がそろう場合のみ表示しています。</p>`;
  dialog.showModal();
}

function renderFollowers() {
  const rows = [...state.raw.followers].filter(r=>r.date).sort((a,b)=>a.date.localeCompare(b.date)), latest=rows.at(-1), delta=followerDelta(rows,latest?.date,7);
  $("#followerNow").textContent=latest?`現在 ${formatNumber(latest.followerCount)}人 ／ 7日差 ${signed(delta.followerDelta)}人`:"記録なし";
  const start=latest?addDays(latest.date,-29):"", map=new Map(rows.map(r=>[r.date,r]));
  const points=[]; if(latest)for(let d=start;d<=latest.date;d=addDays(d,1)){ const value=map.get(d)?.followerCount; points.push({date:d,value:Number.isFinite(value)?value:null}); }
  $("#followerChart").innerHTML=latest?chartSvg(points,"フォロワー数の推移","人","#22846c"):"フォロワー履歴はありません。";
}

function wire() {
  $("#articleSearch").addEventListener("input",()=>{state.articlePage=1;renderArticles();});
  $("#categoryFilter").addEventListener("change",()=>{state.articlePage=1;renderArticles();});
  $("#articleSort").addEventListener("change",()=>{state.articlePage=1;renderArticles();});
  for (const tab of document.querySelectorAll(".metric-tab")) tab.addEventListener("click",()=>{ state.metric=tab.dataset.metric; document.querySelectorAll(".metric-tab").forEach(x=>x.classList.toggle("active",x===tab)); renderTrend(); });
  $("#articleDialog").addEventListener("click",event=>{ if(event.target===$("#articleDialog"))$("#articleDialog").close(); });
  const themeButton=$("#themeToggle");
  let savedTheme=null;
  try{savedTheme=localStorage.getItem("note-pulse-v2-theme");}catch{}
  const setTheme=dark=>{ document.body.dataset.theme=dark?"dark":"light"; themeButton.setAttribute("aria-pressed",String(dark)); themeButton.textContent=dark?"ライト表示":"ダーク表示"; };
  setTheme(savedTheme==="dark");
  themeButton.addEventListener("click",()=>{ const dark=document.body.dataset.theme!=="dark"; setTheme(dark); try{localStorage.setItem("note-pulse-v2-theme",dark?"dark":"light");}catch{} });
}
function render(raw, validation, stale = false, cachedAt = null) {
  state.raw=raw; state.daily=dashboardDaily(raw.funnelHistory); state.stale=stale; state.cachedAt=cachedAt;
  health(validation); renderKpis(); renderDecision(); renderTrend(); renderArticles(); renderFollowers();
}
async function load() {
  $("#health").className="health loading";
  $("#health").innerHTML='<span class="health-dot"></span><div><strong>データを取得しています</strong><p>保存済みの実績を確認中です。</p></div>';
  try {
    const response=await fetch(API,{cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(20_000)});
    if(!response.ok)throw new Error(`API HTTP ${response.status}`);
    const raw=await response.json(), validation=validateApi(raw);
    if(!validation.ok)throw new Error(validation.errors.join(" / "));
    const fetchedAt=new Date().toISOString();
    try { localStorage.setItem("note-pulse-v2-cache",JSON.stringify({fetchedAt,raw})); } catch { /* Storage may be unavailable or full. */ }
    render(raw,validation);
  } catch(error) {
    let cached=null;
    try { cached=JSON.parse(localStorage.getItem("note-pulse-v2-cache")||"null"); } catch { cached=null; }
    const validation=cached?.raw?validateApi(cached.raw):null;
    if(validation?.ok)render(cached.raw,validation,true,cached.fetchedAt);
    else { const box=$("#health"); box.className="health error"; box.innerHTML=`<span class="health-dot"></span><div><strong>データを読み込めませんでした</strong><p>${esc(error instanceof Error?error.message:"API応答を確認できません")}</p></div><button id="reload" class="quiet-button" type="button">再読み込み</button>`; $("#reload").addEventListener("click",load); }
  }
}
wire(); load();

