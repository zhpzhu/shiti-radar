import assert from 'node:assert/strict';
import test from 'node:test';
import { collectHn } from '../src/sources/hn.mjs';

const now = Date.parse('2026-01-10T12:00:00.000Z');
const seconds = now / 1000;
const week = 7 * 24 * 60 * 60;
const hit = (id, fields) => ({
  objectID: String(id),
  title: 'Ask HN: A &amp; B?',
  created_at_i: seconds - 10,
  ...fields,
});

test('reads the two kinds and both rankings, merging duplicates by HN ID', async () => {
  const calls = [];
  const { items, warnings } = await collectHn({ now, getJson: async url => {
    const { pathname, searchParams } = new URL(url);
    const tag = searchParams.get('tags');
    calls.push([pathname, tag, searchParams.get('numericFilters')]);
    if (tag === 'show_hn') return { hits: [hit(72, {
      title: 'Show HN: Example',
      url: 'https://example.org/',
      created_at_i: seconds - 3,
    })] };
    return { hits: [hit(71, {
      story_text: "<p>I&#x27;m here.</p><a href='https://example.org/'>A &amp; B</a> &#47; &lt;input&gt;",
      points: 12, num_comments: 5,
    })] };
  } });
  for (const tag of ['ask_hn', 'show_hn']) {
    const after = 'created_at_i>=' + (seconds - week);
    assert.deepEqual(calls.filter(call => call[1] === tag), [
      ['/api/v1/search', tag, after + ',num_comments>0'],
      ['/api/v1/search_by_date', tag, after],
    ]);
  }
  assert.deepEqual(warnings, []);
  assert.deepEqual(items, [
    {
      id: 'hn:72', source: 'hn', kind: 'show', title: 'Show HN: Example', body: '',
      url: 'https://news.ycombinator.com/item?id=72', createdAt: '2026-01-10T11:59:57.000Z',
      comments: 0, points: null, tags: ['show_hn'],
    },
    {
      id: 'hn:71', source: 'hn', kind: 'ask', title: 'Ask HN: A & B?',
      body: "I'm here. A & B / <input>",
      url: 'https://news.ycombinator.com/item?id=71', createdAt: '2026-01-10T11:59:50.000Z',
      comments: 5, points: 12, tags: ['ask_hn'],
    },
  ]);
});

test('skips malformed, expired or future posts and truncates without splitting Unicode', async () => {
  const { items, warnings } = await collectHn({ now, getJson: async () => ({
    hits: [
      null, {}, hit('1&x=1'), hit(2, { title: '  ' }), hit(3, { created_at_i: null }),
      hit(4, { created_at_i: seconds - week - 1 }), hit(5, { created_at_i: seconds + 1 }),
      hit(6, { created_at_i: seconds - week, story_text: 'a'.repeat(999) + '😀b' }),
    ],
  }) });
  assert.deepEqual(warnings, []);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'hn:6');
  assert.equal(items[0].body, 'a'.repeat(999) + '😀');
});

test('keeps results from working feeds while surfacing network and schema errors', async () => {
  const { items, warnings } = await collectHn({ now, getJson: async url => {
    if (url.includes('show_hn')) throw new Error('HTTP 503');
    if (url.includes('search_by_date')) return {};
    return { hits: [hit(42)] };
  } });
  assert.equal(warnings.length, 3);
  assert.match(warnings[0], /Ask HN.*返回结构异常/);
  assert.match(warnings[1], /Show HN.*HTTP 503/);
  assert.deepEqual(items.map(item => item.id), ['hn:42']);
});

test('never exceeds 250 records even when all result sets are disjoint', async () => {
  let id = 0;
  const { items } = await collectHn({ now, getJson: async () => ({
    hits: Array.from({ length: 100 }, () => hit(++id)),
  }) });
  assert.equal(items.length, 250);
});
