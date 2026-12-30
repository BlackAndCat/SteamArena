// 宿主边界。网页及离线检查使用原有同步存储；桌面壳在启动前准备好本地镜像。
// 可信桥只接收两个正式槽位、配置名和成就所需的进度。绝不向 MOD 暴露文件、网络或原生句柄。
(function installPlatform(createPlatform) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = createPlatform;
    return;
  }
  const host = typeof window === 'undefined' ? self : window;
  if (host.SA_SHELL) return;
  host.SA = host.SA || {};
  host.SA.Platform = createPlatform(host);
})(function createPlatform(host) {
  'use strict';
  const keys = Object.freeze({
    save: 'steam_arena_save_v4',
    blueprints: 'steam_arena_blueprints_v2',
    story: 'steam_arena_story_v2',
    board: 'steam_arena_board_mode_v2',
    design: 'steam_arena_design_v2',
    trial: 'steam_arena_workbench_trial',
  });
  const bridge = host.SA_STEAM;
  if (bridge && bridge.version !== 1) throw new Error('宿主协议版本不兼容');
  for (const operation of ['ready', 'readConfig', 'subscriptions', 'syncProgress']) {
    if (bridge?.[operation] !== undefined && typeof bridge[operation] !== 'function') {
      throw new TypeError('宿主协议需要函数 ' + operation);
    }
  }
  const remote = bridge?.storage;
  if (remote) {
    for (const name of ['getItem', 'setItem', 'removeItem']) {
      if (typeof remote[name] !== 'function') throw new TypeError('宿主存储缺少 ' + name);
    }
  }

  // 禁用存储时，访问 localStorage 本身就可能抛错。延迟取用，让原读档保护处理异常。
  // 桌面存储的同步写入必须明确确认。拒写或返回 Promise 时不能让业务误以为进度已落盘。
  function backend(key) {
    if (remote && (key === keys.save || key === keys.blueprints)) return remote;
    return host.localStorage;
  }
  function write(method, key, ...values) {
    const store = backend(key);
    const result = store[method](key, ...values);
    if (store === remote && result !== true) throw new Error('宿主未确认写入 ' + key);
  }
  const storage = Object.freeze({
    getItem(key) {
      const raw = backend(key).getItem(key);
      if (raw !== null && typeof raw !== 'string') throw new TypeError('存储槽须返回原串或 null');
      return raw;
    },
    setItem(key, raw) {
      write('setItem', key, raw);
    },
    removeItem(key) {
      write('removeItem', key);
    },
  });

  // 选用受保护的配置提供方后，缺失就是缺失。绝不借网页请求把已物理裁去的内容补回来。
  function readConfig(name) {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name)) throw new TypeError('配置名无效');
    const raw = bridge.readConfig(name);
    if (typeof raw !== 'string') throw new Error('宿主未提供配置 ' + name);
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') throw new Error('宿主配置无效 ' + name);
    return data;
  }

  // 云端冲突处理留在宿主。成就只消费已持久化的原版进度，不回写经济状态或改变保存结果。
  function syncProgress(save) {
    if (!bridge?.syncProgress || !save.camp) return;
    const progress = {
      chapter: save.camp.ch,
      stage: save.camp.st,
      completed: !!save.camp.done,
      championships: save.champion || 0,
    };
    Promise.resolve().then(() => bridge.syncProgress(progress)).catch(error => console.warn(error));
  }

  return Object.freeze({
    saveVersion: 4,
    keys,
    storage,
    ready: bridge?.ready ? bridge.ready() : null,
    readConfig: bridge?.readConfig ? readConfig : null,
    workshopAvailable: !!bridge?.subscriptions,
    subscriptions: async () => bridge?.subscriptions ? bridge.subscriptions() : [],
    syncProgress,
  });
});
