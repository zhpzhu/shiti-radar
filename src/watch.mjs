import {randomUUID} from 'node:crypto';
import {mkdir, readFile, readdir, rename, rmdir, stat, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const hour = 3600000;
const inactive = '未检测到在运行的连续采集。';
const alreadyRunning = '已有采集窗口在运行。';
const stamp = value => value ? new Date(value).toLocaleString('zh-CN',{hour12:false}) : '未设定';

function missing(error) {
  if (error.code !== 'ENOENT') throw error;
}

export function createWatcher({dir, update, log = console.log, now = Date.now, wait = sleep}) {
  const lock = join(dir,'watch.lock');
  const file = join(dir,'watch.json');
  const marker = token => join(lock,token);

  async function owner() {
    const entries = await readdir(lock).catch(missing);
    if (!entries?.length) return;
    const [token] = entries;
    if (entries.length !== 1 || !/^[1-9]\d*-[a-f0-9-]{36}$/.test(token)) {
      throw new Error('采集锁目录内容异常，请检查 data/watch.lock。');
    }
    // A laptop may have slept through many heartbeats. Never evict a live process.
    try { process.kill(Number(token.split('-')[0]),0); }
    catch (error) {
      if (error.code === 'ESRCH') return {token,alive:false};
      if (error.code !== 'EPERM') throw error;
    }
    return {token,alive:true};
  }

  async function release(token) {
    // Only remove our own token. A racing successor's nonempty directory is safe.
    if (token) await unlink(marker(token)).catch(missing);
    await rmdir(lock).catch(error => {
      if (!['ENOENT','ENOTEMPTY','EEXIST'].includes(error.code)) throw error;
    });
  }

  async function claim() {
    await mkdir(dir,{recursive:true});
    const previous = await owner();
    if (previous?.alive) throw new Error(alreadyRunning);
    await release(previous?.token);
    const token = process.pid + '-' + randomUUID();
    const stage = join(dir,'watch.' + token);
    // Publish the complete, nonempty lock in one rename. Two launches cannot both win.
    await mkdir(stage);
    try {
      await writeFile(join(stage,token),'');
      await rename(stage,lock);
      return token;
    } catch (error) {
      await unlink(join(stage,token)).catch(missing);
      await rmdir(stage);
      if ((await owner())?.alive) throw new Error(alreadyRunning);
      throw error;
    }
  }

  async function control(stop) {
    const current = await owner();
    if (!current?.alive) return log(inactive);
    const path = marker(current.token);
    try {
      if (stop) {
        // Only touch this session's existing marker, never rewrite the worker's status.
        await writeFile(path,'1',{flag:'r+'});
        return log('已通知本项目采集器停止，将在 30 秒内或本轮采集结束后停止。');
      }
      const info = JSON.parse(await readFile(file,'utf8').catch(missing) ?? 'null');
      if ((await stat(path)).size) return log('正在停止采集。');
      if (info?.token !== current.token) return log('正在启动采集。');
      return log((info.collecting ? '本轮采集中' : '采集运行中') +
        (now() - info.heartbeat > 90000 ? '（心跳延迟）' : '') +
        ' · 已完成 ' + info.runs + ' 轮 · 失败 ' + info.failures + ' 轮 · 下次 ' + stamp(info.next) +
        ' · 结束 ' + stamp(info.until) + (info.error ? ' · ' + info.error : ''));
    } catch (error) {
      missing(error);
      return log(inactive);
    }
  }

  async function resume() {
    const previous = JSON.parse(await readFile(file,'utf8').catch(missing) ?? 'null');
    const ownerInfo = await owner();
    if (ownerInfo?.alive) throw new Error(alreadyRunning);
    if (!previous?.active || !Number.isSafeInteger(previous.until) || previous.until <= now()
        || previous.until > now() + 168 * hour || previous.token !== ownerInfo?.token
        || (await stat(marker(previous.token))).size) {
      throw new Error('没有可恢复的限时采集。');
    }
    return watch(null,previous);
  }

  async function watch(hours, previous) {
    const token = await claim();
    const startedAt = previous?.startedAt ?? now();
    const until = previous?.until ?? (hours ? startedAt + hours * hour : null);
    const meta = {runs:0,failures:0,...previous,token,pid:process.pid,startedAt,until,active:true,collecting:false};
    const ctrl = new AbortController();
    const close = () => ctrl.abort();
    const done = async () => ctrl.signal.aborted || (until && now() >= until) || (await stat(marker(token))).size > 0;
    const temp = file + '.' + token + '.tmp';
    const persist = async () => {
      await writeFile(temp,JSON.stringify({...meta,heartbeat:now()},null,2));
      await rename(temp,file);
    };
    process.once('SIGINT',close);
    process.once('SIGTERM',close);
    try {
      log('每 3 小时采集一次。可运行 node radar.mjs stop 随时停止。');
      let next = previous && !previous.collecting ? (previous.next ?? until) : now();
      while (!await done()) {
        if (now() >= next) {
          meta.collecting = true;
          meta.next = null;
          await persist();
          if (await done()) break;
          try {
            const view = await update();
            meta.lastSuccess = view.now;
            meta.warnings = view.warnings;
            meta.runs++;
            delete meta.error;
          } catch (error) {
            meta.failures++;
            meta.error = error.message;
            log(error.message);
          }
          meta.collecting = false;
          next = now() + 3 * hour;
          meta.next = until && next >= until ? null : next;
        }
        await persist();
        if (await done()) break;
        const delay = Math.max(1,Math.min(25000,Math.min(next,until ?? Infinity)-now()));
        await wait(delay,null,{signal:ctrl.signal}).catch(error => {
          if (error.name !== 'AbortError') throw error;
        });
      }
    } finally {
      process.off('SIGINT',close);
      process.off('SIGTERM',close);
      Object.assign(meta,{active:false,collecting:false,next:null});
      try { await persist(); }
      finally { await release(token); }
      log('采集已停止。');
    }
  }

  return {watch,resume,stop:() => control(true),status:() => control(false)};
}
