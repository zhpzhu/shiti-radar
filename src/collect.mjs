import {collectHn} from './sources/hn.mjs';
import {collectV2ex} from './sources/v2ex.mjs';

export async function getJson(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !['www.v2ex.com', 'hn.algolia.com'].includes(u.host)) {
    throw new Error('不支持的数据源');
  }
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/json', 'User-Agent': 'ProjectRadar/1.0 (local reader)' }
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error('HTTP ' + response.status), {status: response.status});
  }
  const parts = [];
  let bytes = 0;
  for await (const part of response.body) {
    bytes += part.length;
    if (bytes > 4 * 1024 * 1024) throw new Error('单次响应超过 4 MiB');
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new Error('返回的内容无法解析');
  }
}

export async function collect(now = Date.now(), reader = getJson) {
  const [v2ex, hn] = await Promise.all([collectV2ex, collectHn].map(async fn => {
    const data = await fn({getJson: reader, now});
    if (!data.items.length && !data.warnings.length) data.warnings.push('本次没有读到帖子');
    return data;
  }));
  return {now, v2ex, hn};
}
