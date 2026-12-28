import test from 'node:test';
import assert from 'node:assert/strict';
import { collectV2ex } from '../src/sources/v2ex.mjs';

const now = Date.parse('2025-06-30T12:00:00Z');
const topic = { id: 42, created: now / 1000, replies: 3, title: '  找一个\n工具 ', content: '<p>示例</p> 文本' };

test('V2EX maps node feeds, ignores profile data, and canonicalizes links', async () => {
  const seen = [];
  const { items, warnings } = await collectV2ex({
    now,
    getJson: async url => {
      seen.push(new URL(url).searchParams.get('node_name'));
      return [{ ...topic, id: 41 + seen.length, member: { username: 'example' }, url: 'https://example.org' }];
    },
  });
  assert.deepEqual(seen, ['qna', 'create', 'ideas']);
  assert.deepEqual(warnings, []);
  assert.deepEqual(items.map(item => item.kind), ['ask', 'show', 'other']);
  assert.deepEqual(items[0], {
    id: 'v2ex:42', source: 'v2ex', kind: 'ask', title: '找一个 工具', body: '示例 文本',
    url: 'https://www.v2ex.com/t/42', createdAt: '2025-06-30T12:00:00.000Z',
    comments: 3, points: null, tags: ['问与答'],
  });
});

test('V2EX skips invalid or deleted rows, deduplicates, and truncates at Unicode boundaries', async () => {
  const { items, warnings } = await collectV2ex({
    now,
    getJson: async () => [
      null, { ...topic, id: -1 }, { ...topic, title: ' ' }, { ...topic, deleted: 1 },
      { ...topic, created: now }, { ...topic, created: 'bad' },
      { ...topic, content: 'a' + '📚'.repeat(1100), replies: -1 },
      { ...topic, id: 43, content: null, content_rendered: 'ignore' },
    ],
  });
  assert.deepEqual(warnings, []);
  assert.equal(items.length, 2);
  assert.equal(items[0].body, 'a' + '📚'.repeat(999));
  assert.equal(items[0].comments, 0);
  assert.equal(items[1].body, '');
});

test('V2EX preserves partial results on malformed responses and network errors', async () => {
  const { items, warnings } = await collectV2ex({
    now,
    getJson: async url => {
      if (url.endsWith('qna')) throw new Error('timeout');
      if (url.endsWith('create')) return { message: 'unavailable' };
      return [topic];
    },
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'other');
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /timeout/);
});

test('V2EX stops on rate limits without discarding prior nodes', async () => {
  let calls = 0;
  const { items, warnings } = await collectV2ex({
    now,
    getJson: async () => {
      if (++calls === 1) return [topic];
      throw new Error('HTTP 429');
    },
  });
  assert.equal(calls, 2);
  assert.equal(items.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /受限/);
});
