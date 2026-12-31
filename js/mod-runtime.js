// 宿主与创意工坊 v1 的唯一接线处。公开文件只含数据，不能调用脚本、读写存档或替换官方表。
// 每次 mount 创建独立会话。重载或取消订阅时丢弃会话即可，已经开始的对局继续使用原副本。
window.SA = window.SA || {};
SA.ModRuntime = (() => {
  'use strict';

  // 小表均在挂载前限量、查重并检查引用。查找严格局限于指定包，不借其他订阅填补缺项。
  const byId = (rows, id) => rows.find(row => row.id === id);

  // 每件实物只保留绑定过的颜色、纹理及音效。贴图时间随战斗时间推进，离线计算无需解码。
  function appearance(pack, part, paintId, media) {
    function paintFor(id) {
      if (!id) return null;
      const record = byId(pack.paints, id);
      const material = byId(pack.materials, record.material);
      const texture = byId(pack.textures, record.texture);
      return Object.freeze({ colors: material?.colors, rows: texture.rows, texture, media });
    }
    function artwork(style) {
      if (!style) return null;
      const texture = byId(pack.textures, style.texture);
      return Object.freeze({ ...style, texture });
    }
    const projectile = artwork(part?.projectile);
    const explosion = artwork(part?.explosion);
    const fragment = part?.fragment;
    // 子弹未指定的一整组表现沿用母弹。空音效表可显式关闭密集破片的重复声。
    return Object.freeze({
      paint: paintFor(paintId), media, projectile, explosion,
      sounds: part?.sounds,
      spentPaint: paintFor(part?.reactive?.spentPaint),
      reactive: part?.reactive && artwork(part.reactive.explosion || {}),
      fragment: fragment && Object.freeze({
        media,
        projectile: artwork(fragment.projectile) || projectile,
        explosion: artwork(fragment.explosion) || explosion,
        sounds: fragment.sounds || part.sounds,
      }),
    });
  }

  // 用正式模板建立全新的格子。车体扩建、材料、专精和库存都不从当前玩家继承。
  // 无效数据在挂载时整包拒绝，不允许替换零件或退进玩家库存。
  function assemble(pack, blueprint, media) {
    const vehicle = SA.V.create('', blueprint.hull);
    vehicle.hullExpanded = [];
    for (const placement of blueprint.cells) {
      const part = byId(pack.parts, placement.part);
      const template = part?.template || placement.part;
      const cell = SA.newCell(template);
      const layer = SA.V.layerOf(template);
      const paintId = placement.paint || part?.paint;
      if (part || paintId) {
        SA.PartVariants.bind(cell, part, appearance(pack, part, paintId, media));
      }
      SA.V.applyFireControl(cell, placement);
      vehicle[layer][placement.row][placement.col] = cell;
    }
    return vehicle;
  }

  // 结构校验器已检查层内重叠和引用。实际承重、支撑、车体与射界继续由车间规则决定。
  // 省去热预测，避免一次批量订阅占用整车预测缓存或触发大量无关模拟。
  function checkBlueprint(pack, blueprint) {
    const vehicle = assemble(pack, blueprint);
    const stats = SA.V.stats(vehicle, { includeSkills: false, deferHeat: true });
    if (!stats.canDeploy) {
      const issue = stats.issues[0];
      const index = issue ? blueprint.cells.findIndex(entry =>
        entry.row === issue.r && entry.col === issue.c && SA.V.layerOf(byId(pack.parts, entry.part)?.template || entry.part) === issue.layer
      ) : -1;
      return {
        path: index < 0 ? '.cells' : '.cells[' + index + ']',
        expected: '具备底盘、驾驶舱、锅炉且可出战的完整装配',
        reason: issue?.reason || stats.problems[0],
      };
    }
    if (blueprint.hull) {
      const hull = SA.V.checkHullStrict(vehicle);
      if (!hull.ok) return { path: '.hull', expected: '装配与指定车体相容', reason: hull.issues[0] };
    }
    return null;
  }

  // 目录按作者实际取得的最低材料档列数值，给出定型所需的物理量。
  // 只拣公开字段，不暴露配置对象、模板脚本、翻译、成本或升级公式。
  function partDefaults(id) {
    const cell = SA.newCell(id);
    const spec = SA.mod(cell);
    const stats = {
      hp: cell.hp, weight: SA.weightOf(cell), armor: spec.armor || 0,
      power: spec.power || 0, supply: spec.supply || 0, water: spec.water || 0,
      cooling: spec.cool || 0, dryCooling: spec.dryCool || 0,
    };
    if (spec.layer === 'chassis') {
      stats.load = spec.load;
      stats.travelSpeed = spec.speed;
    }
    if (SA.isGun(id)) {
      stats.damage = spec.dmg || 0;
      stats.heat = spec.heat || 0;
      stats.heatUnit = spec.heatPerSec ? 'kJ/s' : 'kJ';
      stats.burst = spec.pellets || spec.salvo || 1;
      stats.burstGap = spec.salvoGap || 0;
      stats.spread = spec.spread || 0;
      stats.recoil = spec.kick || 0;
      stats.reload = spec.reload;
      stats.speed = spec.v;
      stats.gravity = spec.g;
      stats.penetration = spec.penetration || 0;
      stats.blastRadius = spec.splash?.r || 0;
      if (spec.elev) stats.elevation = { min: spec.elev[0], max: spec.elev[1] };
      if (spec.piv) stats.pivot = { x: spec.piv[0], y: spec.piv[1] };
      if (spec.blen != null) stats.barrelLength = spec.blen;
    }
    return stats;
  }

  // 这里读取本次发行目标实际拥有的目录。外部包不能要求加载被裁去的配置或原版脚本。
  function catalog() {
    return {
      // 旧官方编号不再列入可选模板，也不能被新包占用。
      modules: SA.MODULES, isParkedPart: SA.isParkedPart,
      hulls: SA.Config.get('hulls').hulls,
      terrains: SA.TERRAINS,
      fields: SA.Gauntlet.fields,
      messages: SA.Config.get('ui').messages,
      checkBlueprint, partDefaults,
      // 只装车和画转身的宿主不加载战斗。仅完整目录查询需要实景地层，缺服务时明确失败。
      supportsSculpt(id, wave) {
        if (typeof SA.Battle?.terrainSupportsSculpt !== 'function' || typeof SA.TerrainDamage?.hasLooseSoil !== 'function') {
          throw new Error('查询场地地层需要战斗与地形服务');
        }
        return SA.Battle.terrainSupportsSculpt(id, wave);
      },
    };
  }

  // 在一个边界把具名字段转为原调度器的范围对。没有外部时钟、生成坐标和函数回调。
  function buildTicket(terrain, enemy, wave) {
    const support = Object.fromEntries(wave.support.map(row => [row.kind, row.weight]));
    const phases = wave.phases.map(phase => ({
      progress: phase.progress,
      budget: phase.budget,
      pack: [phase.minPack, phase.maxPack],
      gap: [phase.minGap, phase.maxGap],
    }));
    return SA.Gauntlet.customPlan(terrain, enemy, { troop: wave.troop, support, phases });
  }

  function mount(sources) {
    return createSession(SA.Mods.mount(sources, catalog()));
  }

  // 有声画时逐包解码。每项只保留宿主验证过的元数据，二进制内容不混入存档、配置和规则表。
  async function decode(candidate, sources, audio, budget) {
    const { pack, sourceIndex } = candidate;
    const pixels = pack.textures.reduce((sum, entry) => sum + (entry.width || 0) * (entry.height || 0), 0);
    const seconds = pack.sounds.reduce((sum, entry) => sum + entry.duration * entry.channels, 0);
    if (pixels > budget.pixels || seconds > budget.seconds) {
      return { diagnostic: {
        mod: pack.id, sourceIndex, file: 'mod.json', path: pixels > budget.pixels ? '$.textures' : '$.sounds',
        expected: '同一会话最多 67108864 像素与 600 声道秒', reason: '本批次解码资源不足',
      } };
    }
    let media;
    try {
      if (pixels || seconds) {
        const files = Object.getOwnPropertyDescriptor(sources[sourceIndex], 'files').value;
        media = await SA.ModMedia.load(files, pack, audio);
      }
      return { pack, sourceIndex, media, pixels, seconds };
    } catch (error) {
      const details = error?.diagnostic || {
        file: 'mod.json', path: '$', expected: '宿主可用的媒体', reason: '媒体初始化失败',
      };
      return { diagnostic: { ...SA.Mods.locate(pack, details), sourceIndex } };
    }
  }

  // 一组同名包只保留唯一完整可用者。第二个可用包出现时立即回收两者，后面的包逐一解码、
  // 逐一回收，不让冲突包占用其他包的常驻配额。批次总量限制只作用于当前会话。
  async function prepare(sources, audio) {
    const batch = SA.Mods.candidates(sources, catalog());
    const diagnostics = [...batch.diagnostics];
    const packs = [];
    const resources = new Map();
    const budget = { pixels: 2 * SA.Mods.limits.pixels, seconds: 2 * SA.Mods.limits.channelSeconds };
    for (const group of batch.groups) {
      let first;
      let conflict = false;
      for (const candidate of group) {
        const entry = await decode(candidate, sources, audio, budget);
        if (entry.diagnostic) {
          diagnostics.push(Object.freeze(entry.diagnostic));
          continue;
        }
        if (!first) {
          first = entry;
          continue;
        }
        if (!conflict) {
          diagnostics.push(SA.Mods.conflict(first));
          await first.media?.dispose();
          conflict = true;
        }
        diagnostics.push(SA.Mods.conflict(entry));
        await entry.media?.dispose();
      }
      if (!first || conflict) continue;
      budget.pixels -= first.pixels;
      budget.seconds -= first.seconds;
      packs.push(first.pack);
      if (first.media) resources.set(first.pack.id, first.media);
    }
    return createSession({
      ok: !diagnostics.length, packs: Object.freeze(packs), diagnostics: Object.freeze(diagnostics),
    }, resources);
  }

  // 整批读取失败仍返回可查询的空会话。单个内容错误继续由逐包校验器处理。
  async function fromSubscriptions() {
    try {
      const sources = await SA.Platform.subscriptions();
      if (sources.length && SA.AudioLab?.workshop) return await prepare(sources, await SA.AudioLab.workshop());
      return await prepare(sources);
    } catch {
      const failure = Object.freeze({
        mod: '?', file: 'mod.json', path: '$',
        expected: '宿主提供的订阅文件列表', reason: '读取订阅失败'
      });
      return createSession({ ok: false, packs: Object.freeze([]), diagnostics: Object.freeze([failure]) });
    }
  }

  function createSession(result, resources = new Map()) {
    // 已挂载的对象不可变。运行期异常只影响当前会话的出错包，直到下一次显式重新挂载。
    const failures = new Map();
    const playbacks = new Map();
    let disposed = false;
    const active = id => disposed || failures.has(id) ? null : byId(result.packs, id);

    // 先从查询表摘下，再关闭本包借出的声音和位图。重复卸载不会重复关闭宿主音频上下文。
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const handle of playbacks.keys()) handle.dispose();
      const media = Array.from(resources.values());
      resources.clear();
      return Promise.allSettled(media.map(value => value.dispose()));
    }

    // 对未选中、已拒绝或已卸载的包返回空结果。调用方沿用原玩法，不悄悄切换到别的订阅。
    function vehicle({ packId, blueprintId }) {
      const pack = active(packId);
      if (!pack) return null;
      const blueprint = byId(pack.blueprints, blueprintId);
      return blueprint ? assemble(pack, blueprint, resources.get(packId)) : null;
    }

    // 语言包仅为这个订阅提供纯文本视图。原文和语言选择不变，调用方必须用文本或画布渲染。
    function text({ packId, locale, key }, ...args) {
      const pack = active(packId);
      const language = pack?.languages.find(entry => entry.locale === locale);
      const message = language?.messages.find(entry => entry.key === key);
      if (!message) return SA.Config.text(key, ...args);
      return message.value.replace(/\{\{(\d+)\}\}/g, (_, index) => String(args[Number(index)]));
    }

    // 每个包独立退场。初始化、逐步运行或画笔失败时同时终止它的在途声和其他预览，
    // 其余包仍可照常模拟。异常细节只进入本地诊断，不把内部堆栈写进公开数据。
    function isolate(pack, stage, error) {
      if (failures.has(pack.id)) return;
      const file = 'mod.json';
      const path = '$.stages[' + pack.stages.indexOf(stage) + ']';
      failures.set(pack.id, Object.freeze({
        mod: pack.id, file, path, expected: '可完整演练的关卡', reason: '运行失败，已隔离',
      }));
      for (const [handle, id] of playbacks) {
        if (id === pack.id) handle.dispose();
      }
      const media = resources.get(pack.id);
      resources.delete(pack.id);
      if (media) Promise.resolve(media.dispose()).catch(error => console.warn(error));
      if (!SA.RELEASE) console.warn(error);
    }

    // 只向正式的隔离模拟入口提供规定字段。不转发调用者的选项，不触发出战扣费、赛程或结算。
    function run({ packId, stageId, playerId, seed = 48 }, start) {
      const pack = active(packId);
      if (!pack || !Number.isInteger(seed)) return null;
      const stage = byId(pack.stages, stageId);
      if (!stage || !byId(pack.blueprints, playerId)) return null;
      try {
        const player = vehicle({ packId, blueprintId: playerId });
        const rival = byId(pack.enemies, stage.enemy);
        const enemy = vehicle({ packId, blueprintId: rival.blueprint });
        const options = { p: player, e: enemy, eStyle: rival.style, terrain: stage.terrain, seed };
        if (stage.wave) {
          const wave = byId(pack.waves, stage.wave);
          options.gauntlet = buildTicket(stage.terrain, { vehicle: enemy, style: rival.style }, wave);
        }
        return start(options, pack, stage);
      } catch (error) {
        isolate(pack, stage, error);
        return null;
      }
    }

    // 开发预览可跨多帧借用正式画笔。归还或失效后，句柄只供读取最后状态，不能再次推进。
    function preview(options, pack, stage) {
      // 仅已挂载的候选预览订阅真实分裂。离线模拟、脚本和数据包协议不增加字段。
      let actions;
      const watch = SA.AudioLab?.examples?.has(resources.get(pack.id));
      const player = SA.Battle.debug.playback(watch ? { ...options,
        onEvent(type, data) { if (type === 'reaction' || type === 'break') actions?.event(type, data); } } : options);
      if (watch) actions = SA.AudioActions(player.state, () => .5, true);
      function invoke(operation, ...args) {
        if (!playbacks.has(handle)) return;
        try {
          player[operation](...args);
          if (actions && operation === 'step') actions.flight();
        } catch (error) {
          isolate(pack, stage, error);
        }
      }
      const handle = Object.freeze({
        dt: player.dt,
        get done() { return !playbacks.has(handle) || player.done; },
        get failed() { return failures.has(pack.id); },
        get result() { return player.result; },
        get state() { return player.state; },
        get hitStop() { return player.hitStop; },
        attach(canvas) { invoke('attach', canvas); },
        step(input) { invoke('step', input); },
        draw() { invoke('draw'); },
        dispose() {
          if (!playbacks.delete(handle)) return;
          actions?.dispose();
          player.dispose();
        },
      });
      playbacks.set(handle, pack.id);
      return handle;
    }

    return Object.freeze({
      get ok() { return !disposed && result.ok && !failures.size; },
      get packs() {
        if (disposed) return Object.freeze([]);
        if (!failures.size) return result.packs;
        return Object.freeze(result.packs.filter(pack => !failures.has(pack.id)));
      },
      get diagnostics() {
        if (!failures.size) return result.diagnostics;
        return Object.freeze([...result.diagnostics, ...failures.values()]);
      },
      vehicle, text, dispose,
      simulate(request) {
        return run(request, options => SA.Battle.scoreDuel(options));
      },
      ...(!SA.RELEASE && {
        preview(request) {
          return run(request, (options, pack, stage) => {
            options.manual = request.manual === true;
            return preview(options, pack, stage);
          });
        },
      }),
    });
  }

  return Object.freeze({ catalog, mount, prepare, fromSubscriptions });
})();
