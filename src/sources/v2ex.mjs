const nodes = [
  { slug: 'qna', label: '问与答', kind: 'ask' },
  { slug: 'create', label: '分享创造', kind: 'show' },
  { slug: 'ideas', label: '奇思妙想', kind: 'other' },
];

function plain(value, limit) {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
    .replace(/[\s\u0000-\u001F\u007F]+/gu, ' ')
    .trim();
  return Array.from(text).slice(0, limit).join('');
}

function normalize(topic, node, now) {
  if (!topic || topic.deleted || !Number.isSafeInteger(topic.id) || topic.id <= 0) return;
  const title = plain(topic.title, 300);
  // The public v1 API reports Unix seconds. Allow a little clock skew.
  if (!title || !Number.isSafeInteger(topic.created) || topic.created <= 0 ||
      topic.created * 1000 > now + 3600_000) return;

  return {
    id: `v2ex:${topic.id}`,
    source: 'v2ex',
    kind: node.kind,
    title,
    // Only read the unrendered post. Never copy profile data or rendered HTML.
    body: plain(topic.content, 1000),
    url: `https://www.v2ex.com/t/${topic.id}`,
    createdAt: new Date(topic.created * 1000).toISOString(),
    comments: Number.isSafeInteger(topic.replies) && topic.replies >= 0 ? topic.replies : 0,
    points: null,
    tags: [node.label],
  };
}

export async function collectV2ex({ getJson, now = Date.now() }) {
  const unique = new Map();
  const warnings = [];
  for (const node of nodes) {
    try {
      const topics = await getJson(`https://www.v2ex.com/api/topics/show.json?node_name=${node.slug}`);
      if (!Array.isArray(topics)) throw new Error('接口返回格式异常');
      let valid = 0;
      for (const topic of topics) {
        const item = normalize(topic, node, now);
        if (!item) continue;
        valid++;
        if (!unique.has(item.id)) unique.set(item.id, item);
      }
      if (!valid) warnings.push(`V2EX · ${node.label} 没有可用话题`);
    } catch (error) {
      const reason = error?.message || '读取失败';
      if (Number(error?.status) === 429 || /\b429\b|rate limit/i.test(reason)) {
        warnings.push(`V2EX · ${node.label} 请求受限，已停止本轮 V2EX 采集`);
        break;
      }
      warnings.push(`V2EX · ${node.label} ${reason}`);
    }
  }
  return { items: [...unique.values()], warnings };
}
