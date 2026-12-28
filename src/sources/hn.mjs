const WEEK = 7 * 24 * 60 * 60 * 1000;
const entities = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
}));

// HN story_text is HTML. Decode once, after removing markup, so escaped
// examples such as &lt;input&gt; survive as literal text.
function plainText(value, limit) {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, 16_000)
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
    .replace(/&(#[0-9]{1,7}|#x[\da-f]{1,6}|[a-z]{2,8});/gi, (entity, key) => {
      if (!key.startsWith('#')) return entities.get(key.toLowerCase()) ?? entity;
      const code = key[1].toLowerCase() === 'x'
        ? Number.parseInt(key.slice(2), 16)
        : Number(key.slice(1));
      if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�';
      return String.fromCodePoint(code);
    })
    .replace(/[\u0000-\u001f\u007f\s]+/gu, ' ')
    .trim();
  return [...text].slice(0, limit).join('');
}

function normalize(hit, kind, since, now) {
  const id = String(hit?.objectID ?? '');
  const title = plainText(hit?.title, 300);
  if (!/^[1-9]\d*$/.test(id) || !title || !Number.isInteger(hit.created_at_i)) return null;
  const timestamp = hit.created_at_i * 1000;
  if (timestamp < since || timestamp > now) return null;
  return {
    id: 'hn:' + id,
    source: 'hn',
    kind,
    title,
    body: plainText(hit.story_text, 1000),
    url: 'https://news.ycombinator.com/item?id=' + id,
    createdAt: new Date(timestamp).toISOString(),
    comments: Number.isSafeInteger(hit.num_comments) && hit.num_comments >= 0 ? hit.num_comments : 0,
    points: Number.isSafeInteger(hit.points) ? hit.points : null,
    tags: [kind + '_hn'],
  };
}

export async function collectHn({ getJson, now = Date.now() }) {
  const since = now - WEEK;
  // Search by relevance for active threads, then by date to give new posts a chance.
  // The two result sets usually overlap. Even without overlap, keep at most 250.
  const feeds = ['ask', 'show'].flatMap(kind => [
    { kind, path: 'search', count: 70, label: '讨论' },
    { kind, path: 'search_by_date', count: 55, label: '最新' },
  ]);
  const batches = await Promise.all(feeds.map(async ({ kind, path, count, label }) => {
    const url = new URL('https://hn.algolia.com/api/v1/' + path);
    url.searchParams.set('tags', kind + '_hn');
    const after = 'created_at_i>=' + Math.ceil(since / 1000);
    url.searchParams.set('numericFilters', path === 'search' ? after + ',num_comments>0' : after);
    url.searchParams.set('hitsPerPage', String(count));
    try {
      const data = await getJson(url.href);
      if (!Array.isArray(data?.hits)) throw new Error('返回结构异常');
      const items = data.hits.slice(0, count)
        .map(hit => normalize(hit, kind, since, now)).filter(Boolean);
      return { items };
    } catch (error) {
      const name = kind === 'ask' ? 'Ask HN' : 'Show HN';
      return { items: [], warning: name + '（' + label + '）读取失败，' + (error?.message || '请求异常') };
    }
  }));
  const unique = new Map();
  const warnings = [];
  for (const batch of batches) {
    if (batch.warning) warnings.push(batch.warning);
    for (const item of batch.items) unique.set(item.id, item);
  }
  const items = [...unique.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { items, warnings };
}
