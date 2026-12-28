function localTime(value) {
  const t = new Date(value);
  const pad = n => String(n).padStart(2, '0');
  return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate())
    + ' ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
}

// Titles and upstream warnings must remain a single line of literal text.
function literal(value) {
  return String(value)
    .replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\`*_{}\[\]()!|~$]|^[-#+=]/g, '\\$&').replace(/^(\d+)\./, '$1\\.')
    .replace(/:(?=\/\/)/g, '&#58;').replace(/\bwww\./gi, 'www&#46;').replace(/@/g, '&#64;');
}

function link(post) {
  const title = literal(post.title);
  const parts = /^(hn|v2ex):([1-9]\d*)$/.exec(post.id);
  if (!parts || parts[1] !== post.source) return title;
  const expected = post.source === 'hn'
    ? 'https://news.ycombinator.com/item?id=' + parts[2]
    : 'https://www.v2ex.com/t/' + parts[2];
  return post.url === expected ? '[' + title + '](' + expected + ')' : title;
}

function reference(post, change = false) {
  const source = post.source === 'hn' ? 'HN' : 'V2EX';
  const date = localTime(post.createdAt).slice(5, 10);
  const delta = change ? '，增加 ' + post.delta + ' 条' : '';
  return link(post) + '（' + source + ' · ' + date + ' · ' + post.comments + ' 条回复' + delta + '）';
}

export function report({ now, previous, items, topics, warnings, leads = [] }) {
  const byId = new Map(items.map(post => [post.id, post]));
  const find = ids => ids.map(id => byId.get(id)).filter(Boolean);
  const lines = [
    '# 项目选型 · 需求雷达简报',
    '',
    '采集于 ' + localTime(now) + '（本机时间）。近 14 天内共采到 ' + items.length
      + ' 条帖子，其中 V2EX ' + items.filter(post => post.source === 'v2ex').length
      + ' 条，Hacker News ' + items.filter(post => post.source === 'hn').length
      + ' 条。这是部分样本，未覆盖全部帖子。',
    '',
  ];

  if (previous == null) {
    lines.push('本轮首次采集，作为后续比较的基线。', '');
  } else {
    const asks = new Set(topics.flatMap(topic => topic.asks));
    const fresh = items.filter(post => post.fresh)
      .sort((a, b) => Number(asks.has(b.id)) - Number(asks.has(a.id)) || b.comments - a.comments);
    const active = items.filter(post => !post.fresh && post.delta > 0)
      .sort((a, b) => b.delta - a.delta || b.comments - a.comments);
    lines.push('与上次成功采集（' + localTime(previous) + '）相比，首次采到 ' + fresh.length
      + ' 条帖子，另有 ' + active.length + ' 条旧帖的回复数上升。首次采到的帖子可能早已发布。', '');
    if (fresh.length) {
      lines.push('## 首次采到，优先读与选题有关的问题', '',
        ...fresh.slice(0, 3).map(post => '- ' + reference(post)), '');
    }
    if (active.length) {
      lines.push('## 回复增长最多的旧帖', '',
        ...active.slice(0, 3).map(post => '- ' + reference(post, true)), '');
    }
  }

  if (warnings.length) lines.push('## 采集提示', '', ...warnings.map(w => '- ' + literal(w)), '');
  if (leads.length) {
    lines.push('## 预设选题之外的求助', '',
      '按标题查找明确提问。先核对原帖中试过的办法和遇到的阻碍，再判断是否值得单独立项。', '',
      ...leads.slice(0,4).map(({id,label})=>'- ' + literal(label) + '　' + reference(byId.get(id))), '');
  }
  if (!topics.length) {
    lines.push('本次没有匹配到候选选题的问题帖。可检查采集状态或调整匹配词。');
    return lines.join('\n') + '\n';
  }
  lines.push('## 优先验证的选题', '',
    '共 ' + topics.length + ' 个方向。分数仅用于安排线索的阅读顺序，不能衡量市场需求。请打开原帖核对问题，再决定是否试做。', '');
  for (const [index, topic] of topics.slice(0, 3).entries()) {
    const questions = find(topic.asks);
    const products = find(topic.shows);
    lines.push('### ' + (index + 1) + '. ' + topic.title + ' · ' + topic.category + ' · ' + topic.score + ' 分', '',
      '**假设**　' + topic.pitch, '',
      '匹配到 ' + questions.length + ' 条问题线索和 ' + products.length + ' 条产品展示。', '',
      ...questions.slice(0, 4).map(post => '- 讨论　' + reference(post)),
      ...products.slice(0, 1).map(post => '- 产品参考　' + reference(post)), '',
      '- **首版范围**　' + topic.limit,
      '- **验证方法**　' + topic.test,
      '- **通过条件**　' + topic.pass,
      '- **风险**　' + topic.risk, '');
  }
  if (topics.length > 3) {
    lines.push('## 其他候选', '');
    for (const topic of topics.slice(3)) {
      const [post] = find(topic.asks);
      lines.push('- **' + topic.title + '**（' + topic.score + ' 分）' + (post ? '　' + reference(post) : ''));
    }
  }
  return lines.join('\n');
}
