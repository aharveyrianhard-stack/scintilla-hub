// 23 Dec 2026 (coordinator). DESK STORIES FROM OUR OWN COLLECTOR.
// FMP's global "latest" list tags each article with ONE symbol. When that symbol is not one of ours, the scout dropped the story:
// oil stories tagged BNO (we follow USO), gold tagged AAAU (GLD), Japan tagged BBJP (EWJ), the S&P 500 tagged VOO (SPY), the Capital One deal
// tagged Cars.com. 120 of 618 desk stories on our names were lost that way in 14-21 Dec (found 21 Dec; Alan, 23 Dec: "make things live, of course, always").
// Our per-company collector (public.news, FMP's per-symbol feed, cron news-feed-1m) files the same article under each of our companies it is about,
// so its desk stories are read here as one more list. Desk sites only: press releases and wires keep their own rules.
// It holds a desk story a median 23 min after publication (p90 40 min, p99 2 h; 7 days to 23 Dec), hence the longer window than the FMP lists.
// Switch: app_config news_desk_fill = '1' (anything else: off, and the scout runs exactly as before).
export const DESK_WINDOW_S = 90 * 60;
// A story the collector has held for under 5 minutes waits: when FMP's own list carries it too (it did within 4 minutes for 69 of 180 stories in the
// 16-22 Dec replay), FMP's card goes first, with FMP's longer summary, and nothing changes for it. The collector stamps updated_ts when it first files a row.
export const DESK_GRACE_S = 5 * 60;
// the publisher names FMP itself gives these sites in the latest lists (read from our own cards, 15-23 Dec)
export const DESK_NAME: Record<string, string> = {
  "reuters.com": "Reuters", "cnbc.com": "CNBC", "wsj.com": "WSJ", "barrons.com": "Barrons", "marketwatch.com": "Market Watch",
  "benzinga.com": "Benzinga", "businessinsider.com": "Business Insider", "techcrunch.com": "TechCrunch", "investors.com": "Investors Business Daily",
  "nytimes.com": "NYTimes", "foxbusiness.com": "Fox Business", "news.sky.com": "Skynews", "ft.com": "Financial Times", "bloomberg.com": "Bloomberg",
  "theguardian.com": "The Guardian", "apnews.com": "AP", "axios.com": "Axios", "theinformation.com": "The Information",
};
export type NewsRow = { ticker: string; url: string; title: string; site: string; snippet: string | null; published_ts: number | string };
export type DeskArticle = { symbol: string; title: string; url: string; site: string; publisher: string; text: string; t: number };
// one row per (company, article) -> the article shape the FMP lists use; only our companies, only rows with a title and an address
export function deskArticles(rows: NewsRow[], universe: { has(x: string): boolean }): DeskArticle[] {
  const out: DeskArticle[] = [];
  for (const r of rows || []) {
    const site = String(r.site || "").toLowerCase().replace(/^www\./, "");
    if (!r.title || !r.url || !universe.has(String(r.ticker))) continue;
    out.push({ symbol: String(r.ticker), title: String(r.title), url: String(r.url), site, publisher: DESK_NAME[site] || site, text: String(r.snippet || ""), t: Number(r.published_ts) || 0 });
  }
  return out;
}
// the collector query: desk sites, FMP feed, published inside the window
export function deskQuery(sites: Iterable<string>, now: number) {
  const list = [...sites].map((s) => '"' + s + '"').join(",");
  return "news?select=ticker,url,title,site,snippet,published_ts&feed=eq.fmp&published_ts=gte." + (now - DESK_WINDOW_S) + "&updated_ts=lte." + (now - DESK_GRACE_S) + "&site=in.(" + encodeURIComponent(list) + ")&order=published_ts.desc&limit=1000";
}
