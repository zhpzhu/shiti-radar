import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { analyze, merge } from '../src/model.mjs';
import { render } from '../src/render.mjs';

// All titles and activity numbers are fictional. The two snapshots are one day apart.
// source, kind, age in hours, replies, increase since the earlier snapshot, title
const examples = [
  ['v2ex', 'ask', 3, 12, 0, '剩余额度够写测试，还是应该先整理文档？'],
  ['hn', 'ask', 28, 8, 3, 'How do you plan a weekly AI token budget for small projects?'],
  ['v2ex', 'ask', 40, 5, 1, '额度怎么分给几个同时维护的插件？'],
  ['hn', 'ask', 82, 2, 0, 'Can I prioritize review tasks around unused credits?'],
  ['hn', 'show', 29, 4, 1, 'A paper-style token budget planner for one sprint'],
  ['v2ex', 'ask', 7, 5, 0, '怎么找到愿意试用桌面工具的第一批用户？'],
  ['hn', 'ask', 36, 6, 2, 'Which launch channels brought back returning readers?'],
  ['v2ex', 'show', 58, 3, 0, '为独立产品做了个展示日历'],
  ['hn', 'ask', 10, 3, 0, 'How do you organize dormant Git repositories?'],
  ['v2ex', 'other', 92, 2, 1, '个人项目太多，怎样记住每个项目下次要做什么？'],
  ['hn', 'show', 66, 6, 0, 'A tiny repository catalog with handwritten notes'],
  ['v2ex', 'ask', 26, 2, 0, '怎么发现助手未经允许修改了手册里的例外条款？'],
  ['hn', 'show', 75, 1, 0, 'Review AI edits paragraph by paragraph'],
  ['v2ex', 'ask', 49, 0, 0, '有没有办法暂时屏蔽首页重复出现的话题？'],
  ['v2ex', 'show', 120, 4, 1, '可撤销的话题过滤面板'],
  ['hn', 'ask', 104, 2, 0, 'What does your local LLM setup look like on a small laptop?'],
  ['hn', 'show', 81, 8, 0, 'A local LLM benchmark for short summaries'],
  ['v2ex', 'ask', 2, 1, 0, '有没有能在断网时给录音加书签的工具？'],
  ['hn', 'ask', 5, 0, 0, 'Is there an alternative to printing paper labels for storage boxes?'],
  ['v2ex', 'ask', 39, 7, 3, '怎样批量导出照片上的手写备注？'],
];

function sample() {
  const now = Date.UTC(2026, 4, 20, 2);
  function batch(hours) {
    const result = { now: now - hours * 3600000, v2ex: { items: [], warnings: [] }, hn: { items: [], warnings: [] } };
    examples.forEach(([source, kind, age, replies, delta, title], index) => {
      if (age < hours) return;
      result[source].items.push({
        id: source + ':' + (index + 1), kind, title, comments: hours ? replies - delta : replies,
        createdAt: new Date(now - age * 3600000).toISOString()
      });
    });
    return result;
  }
  const state = merge(merge(null, batch(24)), batch(0));
  // Drop the canonical links and numeric IDs produced by merge before analysis or export.
  state.items = state.items.map(({ id, url, ...item }) => ({ ...item, id: 'demo-' + id.split(':')[1] }));
  return analyze(state);
}

function demoReport(data) {
  const titles = new Map(data.items.map(p => [p.id, p.title]));
  return [
    '# 拾题 · 离线演示简报', '', '全部讨论、产品和回复数均为虚构，仅供体验工作流。', '',
    ...data.topics.flatMap(t => [
      '## ' + t.title + ' · ' + t.score + ' 分', '', t.pitch, '',
      ...t.asks.map(id => '- 讨论示例　' + titles.get(id)),
      ...t.shows.map(id => '- 展示示例　' + titles.get(id)),
      '', '**验证方法**　' + t.test, '', '**继续条件**　' + t.pass, '', '**风险**　' + t.risk, ''
    ])
  ].join('\n');
}

export async function demoHtml() {
  const data = sample();
  const html = await render(data, demoReport(data));
  // The normal reader builds links from validated community IDs. Render plain
  // titles in the demo instead, including in exported cards and task drafts.
  const demo = html
    .replace('<title>拾题', '<title>拾题 · 离线演示')
    .replace('<div class="wrap" id="notice"></div>',
      '<div class="wrap" id="notice"><div class="warning"><strong>离线演示</strong>　帖子、时间与回复数均为虚构。试试收藏一个选题，或把验证任务加入余量计划。</div></div>')
    .replace('shiti.workbench.v1', 'shiti.demo.v1')
    .replace(/(function post\(p,add=false\) \{)[\s\S]*?<div class="post-meta">/,
      '$1\n  return `<div class="post">${source(p)}<div><strong>${esc(p.title)}</strong>\n    <div class="post-meta">')
    .replace(/const refs=ids=>[^\n]+/, "const refs=ids=>ids.map(id=>'- '+md(posts.get(id).title));")
    .replace("'# '+t.title", "'# 演示验证卡 · '+t.title")
    .replace("+' '+posts.get(id).url", '')
    .replace('核对原帖并提炼一个可验证的问题', '从示例提炼一个可验证的问题')
    .replace('打开原帖核对实际困难，或用加号把它加入计划。', '用加号把想验证的问题加入计划。')
    .replace('查看采到的原帖，点击标题回到社区，', '在虚构的中英文标题中搜索，')
    .replace('讨论原帖', '讨论示例')
    .replace('快照更新', '模拟快照')
    .replace(/<h3>采集范围<\/h3><p>.*?<\/p>/, '<h3>离线演示</h3><p>此页只含虚构示例，两轮模拟采集相隔一天。来源标签仅用于体验筛选，不提供原帖链接。</p>')
    .replace(/<h3>怎样更新<\/h3><p>.*?<\/p>/, '<h3>怎样更新</h3><p>演示页内容固定。要采集公开数据，请在项目根目录运行 node radar.mjs update，打开根目录的 index.html。</p>');
  if (/https?:\/\/|target="_blank"|posts\.get\(id\)\.url|shiti\.workbench\.v1/.test(demo)) {
    throw new Error('演示页仍含有外部链接或正式版存储引用，请检查模板。');
  }
  return demo;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const html = await demoHtml();
  const dir = new URL('../demo/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('index.html', dir), html);
  console.log('已生成 demo/index.html');
}
