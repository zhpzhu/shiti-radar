(() => {
  'use strict';

  function checkInt(value, name, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(name + ' 必须是 ' + min + ' 至 ' + max + ' 的整数');
    }
  }

  function solve(tasks, remaining, reserve) {
    if (!Array.isArray(tasks)) throw new TypeError('tasks 必须是数组');
    checkInt(remaining, '剩余额度', 0, 100);
    checkInt(reserve, '预留额度', 0, 100);
    const capacity = Math.max(0, remaining - reserve);
    const best = Array(capacity + 1).fill({ ids: [], cost: 0, value: 0 });
    const seen = new Set();

    // 从后往前考虑任务。效用、用量都相同时，选中当前任务的方案顺序更早。
    for (let i = tasks.length - 1; i >= 0; i--) {
      const task = tasks[i];
      const name = '任务 ' + (i + 1);
      if (!task || typeof task.id !== 'string' || !task.id.trim() || seen.has(task.id)) {
        throw new TypeError(name + ' 的 id 必须是非空且唯一的字符串');
      }
      seen.add(task.id);
      if (typeof task.title !== 'string' || typeof task.done !== 'boolean') {
        throw new TypeError(name + ' 需要字符串 title 和布尔值 done');
      }
      checkInt(task.cost, name + ' 的用量', 1, 100);
      checkInt(task.value, name + ' 的效用', 1, 5);
      if (task.done) continue;

      // 按预算降序更新，避免同一任务被重复使用。
      for (let limit = capacity; limit >= task.cost; limit--) {
        const tail = best[limit - task.cost];
        const value = task.value + tail.value;
        const cost = task.cost + tail.cost;
        const prev = best[limit];
        if (value > prev.value || (value === prev.value && cost <= prev.cost)) {
          best[limit] = { ids: [task.id, ...tail.ids], cost, value };
        }
      }
    }
    return { ...best[capacity], capacity };
  }

  globalThis.RadarPlan = { solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.RadarPlan;
})();
