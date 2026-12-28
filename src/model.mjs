import {topics, matches} from './topics.mjs';

const DAY = 86400000;
const sources = ['v2ex', 'hn'];

function normalized(item, source, now) {
  if (typeof item?.id !== 'string' || typeof item.title !== 'string' || typeof item.createdAt !== 'string') return;
  const id = item.id.split(':');
  if (!id || id.length !== 2 || id[0] !== source || !/^[1-9]\d*$/.test(id[1])) return;
  const stamp = Date.parse(item.createdAt);
  if (!Number.isFinite(stamp) || stamp < now - 14 * DAY || stamp > now + 3600000) return;
  const title = item.title?.trim().slice(0, 300);
  if (!title || !['ask', 'other', 'show'].includes(item.kind)) return;
  const comments = Number.isSafeInteger(item.comments) && item.comments > 0 ? item.comments : 0;
  return {
    id: item.id, source, kind: item.kind, title, comments, createdAt: new Date(stamp).toISOString(),
    url: source === 'hn' ? 'https://news.ycombinator.com/item?id=' + id[1] : 'https://www.v2ex.com/t/' + id[1],
    // Keep a few classification hints instead of storing the post or author.
    hints: typeof item.body === 'string'
      ? topics.filter(t => t.body?.test(item.body)).map(t => t.id)
      : topics.filter(t => Array.isArray(item.hints) && item.hints.includes(t.id)).map(t => t.id)
  };
}

export function merge(old, batch) {
  const {now} = batch;
  if (old && (old.version !== 1 || !Array.isArray(old.items) || !Number.isFinite(old.now))) {
    throw new Error('未识别的缓存版本，请检查 data/state.json');
  }
  if (!Number.isFinite(now) || (old && old.now > now)) throw new Error('请检查系统时间');
  const previous = old?.now ?? null;
  const warnings = [], items = new Map(), reads = {};
  for (const source of sources) {
    const rows = batch[source].items.map(t => normalized(t, source, now)).filter(Boolean);
    const fresh = [...new Map(rows.map(t=>[t.id,t])).values()];
    const last = old?.reads?.[source]?.asOf;
    reads[source] = {count: fresh.length, asOf: fresh.length ? now : (last ?? null)};
    warnings.push(...batch[source].warnings);
    if (!fresh.length) {
      warnings.push((source === 'hn' ? 'Hacker News' : 'V2EX') + ' 本次无有效记录' + (last ? '，保留窗口内旧数据。' : '。'));
    }
    for (const t of fresh) items.set(t.id, t);
  }
  if (!items.size) throw new Error('本次全部采集失败，已有页面与缓存保持不变。' + warnings.join(' '));
  const prev = new Map();
  for (const item of old?.items ?? []) {
    if (!sources.includes(item?.source)) continue;
    const t = normalized(item, item.source, now);
    if (!t) continue;
    prev.set(t.id, t);
    if (!items.has(t.id)) items.set(t.id, t);
  }
  const list = [...items.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  if (list.length > 3000) warnings.push('超过容量，仅展示最近的 3000 条帖子。');
  const retained = list.slice(0, 3000).map(t => {
      const prior = prev.get(t.id);
      return {...t, fresh: !!previous && !prior, delta: prior ? Math.max(0, t.comments - prior.comments) : 0};
  });
  const entry = {now, total:retained.length, added:previous ? retained.filter(i=>i.fresh).length : null,
    rising:previous ? retained.filter(i=>i.delta>0).length : null, partial:warnings.length>0};
  const previousRuns = old?.runs ?? (old ? [{now:previous,total:old.items.length,added:null,rising:null,partial:false}] : []);
  return {version:1,now,previous,warnings,reads,items:retained,runs:[...previousRuns.slice(-59),entry]};
}

// Surface explicit requests even when they fall outside every existing brief.
const needs = [
  ['找工具', /(?:有[没木]有|求|推荐|寻找|想找).{0,14}(?:软件|插件|工具|系统|应用|app|网站|服务)|\b(?:looking for|need|recommend|is there).{0,24}\b(?:app|tool|service|software|extension|library|platform|plugin)\b/i],
  ['找替代', /替代品|平替|有没有替代|替代方案|\b(?:alternatives? (?:for|to)|replacement for|migrat\w+ (?:off|from))\b/i],
  ['找方法', /(?:怎样|怎么|如何).{0,22}(?:批量|自动|同步|整合|管理|导出|转换|备份)|\b(?:how (?:do|can|to|are)|any way to).{0,25}\b(?:sync|organize|automate|convert|find|export|backup|manage|track|migrate|store|reduce|test|monitor|keep|recover|share|split|deploy|create|build|maintain)\b/i]
];

export function analyze(state) {
  const {items, now} = state;
  const active = [];
  for (const topic of topics) {
    const rows = items.filter(t => matches(topic, t) || (t.kind !== 'show' && t.hints.includes(topic.id)));
    const requests = rows.filter(t => t.kind !== 'show');
    if (!requests.length) continue;
    const shows = rows.filter(t => t.kind === 'show').map(t => t.id);
    const asks = requests.map(t => t.id);
    const cross = new Set(requests.map(t => t.source)).size > 1;
    const recent = requests.filter(t => now - Date.parse(t.createdAt) <= 3 * DAY).length;
    const parts = [
      ['相关讨论', Math.min(asks.length, 4) * 10, 40],
      ['跨社区', cross ? 20 : 0, 20],
      ['近 72 小时', Math.min(recent, 3) * 5, 15],
      ['有回复的讨论', Math.min(requests.filter(t => t.comments > 0).length, 3) * 5, 15],
      ['有展示可参考', shows.length ? 10 : 0, 10]
    ];
    const {ask, show, body, ...concept} = topic;
    active.push({...concept, asks, shows, cross, recent, parts,
      score: parts.reduce((n, p) => n + p[1], 0)});
  }
  active.sort((a,b) => b.score - a.score || b.recent - a.recent || b.asks.length - a.asks.length);
  const known = new Set(active.flatMap(t=>t.asks));
  const leads = [];
  for (const t of items) {
    if (known.has(t.id) || t.kind === 'show') continue;
    const group = needs.find(([,pattern])=>pattern.test(t.title));
    if (group) leads.push({id:t.id, label:group[0]});
  }
  return {...state, items: items.map(({hints, ...rest}) => rest), topics: active, leads};
}
