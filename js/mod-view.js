// 工坊画笔只消费出膛、弹着和在途轨迹。音频句柄、顿帧和画面残留全部属于视图，不能写回规则对象。
window.SA = window.SA || {};
SA.ModView = (() => {
  'use strict';

  function frameOf(texture, seconds) {
    return Math.floor(seconds * (texture.fps || 12));
  }

  function play(view, slot) {
    const id = view?.sounds?.[slot];
    if (!id || !view.media) return null;
    // 仅飞行声允许持续。其余音效即使复用同一段循环素材，也只播放一次。
    return view.media.play(id, slot === 'flight' ? {} : { loop: false });
  }

  // 历史采样按真实走过的弧长而非帧数保留。快弹与慢弹共用世界像素长度，慢速时合并邻近样点。
  function follow(path, shot, length) {
    let previous = path.at(-1);
    if (!previous) return;
    const distance = Math.hypot(shot.x - previous.x, shot.y - previous.y);
    if (distance < Math.max(0.5, length / 64)) return;
    const at = previous.at + distance;
    path.push({ x: shot.x, y: shot.y, at });
    while (path.length > 2 && path[1].at < at - length) path.shift();
  }

  // 沿实际折线绘制亮芯和余烬。像素散布由弧长与时间直接计算，重复绘制不会推进任何随机源。
  function drawTrail(ctx, path, length, radius, color, time) {
    const end = path.at(-1).at;
    let next = Math.max(0, end - length);
    const interval = Math.max(2, length / 42);
    let index = 1;
    ctx.fillStyle = color;
    while (next < end && index < path.length) {
      const from = path[index - 1];
      const to = path[index];
      if (next > to.at) {
        index++;
        continue;
      }
      const ratio = (next - from.at) / (to.at - from.at);
      const power = 1 - (end - next) / length;
      const size = Math.max(1, Math.round(Math.min(radius, 11) * power));
      const x = from.x + (to.x - from.x) * ratio;
      const y = from.y + (to.y - from.y) * ratio;
      const drift = (1 - power) * 8;
      ctx.globalAlpha = 0.8 * power;
      ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      ctx.fillRect(Math.round(x + drift * Math.sin(next)), Math.round(y + drift * Math.cos(next + time * 11)), 2, 2);
      next += interval;
    }
    ctx.globalAlpha = 1;
  }

  // 三至五条像素带组成一团火。即使大口径占满画面，也不按面积逐像素计算。
  function cloud(ctx, x, y, radius, color) {
    const size = Math.ceil(radius);
    if (size < 1) return;
    const cx = Math.round(x);
    const cy = Math.round(y);
    ctx.fillStyle = color;
    const edge = Math.round(size * 0.38);
    const middle = Math.round(size * 0.76);
    ctx.fillRect(cx - edge, cy - size, edge * 2 + 1, size * 2 + 1);
    ctx.fillRect(cx - middle, cy - middle, middle * 2 + 1, middle * 2 + 1);
    ctx.fillRect(cx - size, cy - edge, size * 2 + 1, edge * 2 + 1);
  }

  // 从作者指定色得到火缘、发光层和白炽芯。冰蓝电弧、黄铜火球可用同一画笔。
  function palette(color) {
    const value = parseInt(color.slice(1), 16);
    function mix(destination, amount) {
      const channel = shift => {
        const from = (value >>> shift) & 255;
        const to = (destination >>> shift) & 255;
        return Math.round(from + (to - from) * amount);
      };
      return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')';
    }
    return { color, rim: mix(0x471932, 0.48), flame: mix(0xffec9d, 0.59), core: mix(0xffffdb, 0.91) };
  }

  // 冲击先于烟浪，碎片受重力回落，内部的白炽火焰先熄灭。造型由命中点决定，
  // 不使用规则随机数，相邻弹着也不会留下整齐重叠的同心圆。
  function drawBurst(ctx, blast, progress) {
    const { radius, colors, phase } = blast;
    const life = 1 - progress;
    const expansion = 1 - 0.74 * life ** 4;
    const extent = radius * expansion;
    const rise = radius * progress * progress;
    ctx.globalAlpha = life * Math.min(1, 5 * progress);
    for (let index = 0; index < 7; index++) {
      const angle = phase + index * 2.4;
      const x = Math.cos(angle) * extent * 0.65;
      const y = Math.sin(angle) * extent * 0.54 - rise * 0.8;
      const size = extent * (0.2 + (index % 3) * 0.05);
      cloud(ctx, x, y, size, '#342634');
      cloud(ctx, x, y - size * 0.25, size * 0.84, '#71505a');
      cloud(ctx, x - size * 0.18, y - size * 0.6, size * 0.45, '#aa7871');
    }
    // 两层参差的火舌，起始帧已经有体积，亮峰过后从内向外显出烟团。
    ctx.globalAlpha = Math.min(1, life * 2);
    for (let index = 0; index < 9; index++) {
      const angle = phase + index * 0.698;
      const distance = extent * (0.52 + Math.sin(index * 7 + phase) * 0.16);
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance * 0.92 - rise * 0.54;
      const size = radius * life ** 1.5 * (0.17 + (index % 3) * 0.046);
      cloud(ctx, x, y, size, colors.rim);
      cloud(ctx, x, y - size * 0.15, size * 0.84, colors.color);
      cloud(ctx, x * 0.91, y * 0.91, size * 0.55, colors.flame);
    }
    const core = radius * (0.28 + 0.42 * expansion) * life ** 2.3;
    cloud(ctx, 0, -rise * 0.5, core, colors.flame);
    cloud(ctx, -core * 0.08, -rise * 0.5, core * 0.73, colors.core);
    for (let index = 0; index < 17; index++) {
      const angle = phase + index * 2.39;
      const velocity = 0.63 + (index * 7 % 13) * 0.069;
      const distance = extent * velocity + core * 1.42;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const size = Math.max(1, Math.ceil(Math.min(radius * 0.052, 6) * life));
      const x = dx * distance;
      const y = dy * distance + rise * 0.71;
      const streak = (index % 5 + 2) * size;
      ctx.fillStyle = colors.color;
      for (let offset = 0; offset < streak; offset += size) {
        ctx.fillRect(Math.round(x - dx * offset), Math.round(y - dy * offset), size, size);
      }
      ctx.fillStyle = colors.core;
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    }
  }

  // 开火的短焰记住真实炮口，不随之后的后坐和车身位移拖走。
  function drawFlash(ctx, flash, time) {
    const life = 1 - (time - flash.start) / 0.105;
    if (life <= 0) return;
    ctx.save();
    ctx.translate(Math.round(flash.x), Math.round(flash.y));
    ctx.rotate(flash.angle);
    ctx.globalAlpha = life;
    const size = flash.size * life;
    for (let index = 0; index < 6; index++) {
      const x = size * index * 0.75;
      const width = size * (1 - index / 6);
      cloud(ctx, x, Math.sin(index * 4) * width * 0.32, width, flash.color);
      cloud(ctx, x, 0, width * 0.58, '#fff6cb');
    }
    ctx.restore();
  }

  // 火苗随仍在燃烧的实物移动。灭火或脱落时自然消失，画笔没有计时器。
  function drawFire(ctx, x, y, time) {
    for (let index = 0; index < 4; index++) {
      const phase = time * 11 + index * 2.39;
      const px = x + (index - 1.5) * 4 + Math.cos(phase) * 2;
      const height = 4 + Math.sin(phase) * 3;
      cloud(ctx, px, y, 4, '#b0352a');
      cloud(ctx, px, y - height, 3, '#ff8924');
      cloud(ctx, px + Math.cos(phase), y - height - 3, 1.8, '#ffdd6e');
      cloud(ctx, px + Math.sin(phase), y - height * 2 - 3, 1, '#ffb335');
    }
  }

  function create() {
    const flying = new Map();
    const blasts = [];
    // 同步弹着的碎片可能从未出现在在途列表中。余像只由已发射的真实弹着产生。
    const shards = [], shardLife = 0.18;
    const flashes = [];
    const inFlight = new Set();
    let pause = 0;
    let shake = 0;
    let previousTime = 0;

    function shotView(shot) {
      const view = SA.PartVariants.view(shot.weaponCell);
      if (shot.fragment && view?.fragment) return view.fragment;
      return view;
    }

    function launch(event, time) {
      const { shot, x, y } = event;
      const view = shotView(shot);
      if (!view) return;
      if (!shot.fragment) {
        play(view, 'fire');
        if (view.projectile) {
          if (flashes.length >= 48) flashes.shift();
          flashes.push({
            x, y, start: time, angle: Math.atan2(shot.vy, shot.vx),
            size: Math.min(11, 3 + (view.projectile.radius || 4) * 0.85),
            color: view.projectile.color || '#ffb43e',
          });
        }
      }
      const audio = play(view, 'flight');
      const path = [{ x, y, at: 0 }];
      flying.set(shot, { audio, view, path, start: time });
    }

    function stop(shot) {
      flying.get(shot)?.audio?.stop();
      flying.delete(shot);
    }

    // 爆风、碎弹与反应甲共用有界的播放队列。吸收成功的反应层只响一次交互声，
    // 耗尽或门槛未到时只保留入射炮弹本身的声音。
    function impact(event, time, effectsOn) {
      const { shot, x, y, cell } = event;
      const view = shotView(shot);
      if (!event.through) {
        if (shot.fragment && view?.projectile && flying.has(shot)) {
          if (shards.length >= 64) shards.shift();
          shards.push({ x, y, vx: shot.vx, vy: shot.vy, view, start: time });
        }
        stop(shot);
      }
      const target = SA.PartVariants.view(cell);
      if (!target?.reactive) play(target, 'interact');
      // 示例甲面和弹头共用一次实物接触。碎弹不因空地弹着重播，外包继续按原声明。
      const example = SA.AudioLab?.examples?.has(view?.media);
      if (!example || cell && (!target?.sounds?.interact || target.sounds.interact !== view.sounds?.hit))
        play(view, 'hit');
      // 中途穿过实物只通知接触。跳弹终止飞行，但不播放爆炸或分裂表现。
      if (event.through || shot.bounced) return;
      play(view, 'explode');
      // 只替换音效或弹身时，程序爆炸仍用原来的碎弹半径。显式填写的爆炸使用作者尺寸。
      const inherited = shot.fragment && view?.explosion === SA.PartVariants.view(shot.weaponCell)?.explosion;
      const small = inherited && !view?.explosion?.texture;
      burst(view?.explosion, view?.media, x, y, time, effectsOn, small);
    }

    function discharge(event, time, effectsOn) {
      const view = SA.PartVariants.view(event.cell);
      play(view, 'interact');
      burst(view?.reactive, view?.media, event.x, event.y, time, effectsOn, false);
    }

    function burst(style, media, x, y, time, effectsOn, small) {
      if (!style) return;
      if (effectsOn) {
        shake = Math.max(shake, style.shake || 0);
        pause = Math.max(pause, style.hitStop || 0);
      }
      const radius = style.radius ?? 32;
      if (!radius) return;
      const texture = style.texture;
      const duration = texture?.frames > 1 ? texture.frames / (texture.fps || 12) : 0.4;
      if (blasts.length >= 128) blasts.shift();
      blasts.push({
        x, y, start: time, style, media, duration,
        radius: small ? radius * 0.43 : radius,
        colors: palette(style.color || '#ff9344'), phase: (x * 0.171 + y * 0.389) % (Math.PI * 2),
      });
    }

    // 每个固定步只消费一次。即使同一步出膛即命中，也能先启声、再停声并看到弹着。
    function consume(battle, effectsOn) {
      pause = 0;
      shake *= Math.exp(-18 * (battle.t - previousTime));
      previousTime = battle.t;
      for (const event of battle.presentation) {
        if (event.type === 'launch') launch(event, battle.t);
        if (event.type === 'impact') impact(event, battle.t, effectsOn);
      }
      // 反应层在入射火球外侧起爆，最后叠印，避免小口径命中遮住装药耗尽的反馈。
      for (const event of battle.presentation) {
        if (event.type === 'reactive') discharge(event, battle.t, effectsOn);
      }
      // 换幕清空整组炮弹时可能没有逐颗弹着通知，需按真实在途清单停声。
      inFlight.clear();
      if (flying.size) {
        for (const shot of battle.shots) inFlight.add(shot);
      }
      for (const [shot, flight] of flying) {
        if (battle.done || shot.done || !inFlight.has(shot)) {
          stop(shot);
          continue;
        }
        const length = flight.view.projectile?.trail;
        if (length) follow(flight.path, shot, length);
      }
      while (flashes.length && battle.t - flashes[0].start >= 0.105) flashes.shift();
      for (let index = blasts.length - 1; index >= 0; index--) {
        const blast = blasts[index];
        if (battle.t - blast.start >= blast.duration) blasts.splice(index, 1);
      }
    }

    function projectile(ctx, shot, time) {
      const flight = flying.get(shot);
      // 步末刚入表的子弹尚未出膛。已出膛碎片统一在母弹爆焰之后绘制，避免被压在火球下面。
      if (shot.fragment) return !!(flight?.view || shotView(shot))?.projectile;
      if (!flight?.view.projectile) return false;
      drawShot(ctx, shot, flight, time);
      return true;
    }

    function drawShot(ctx, shot, flight, time) {
      const style = flight.view.projectile;
      ctx.save();
      if (style.trail) drawTrail(ctx, flight.path, style.trail, style.radius || 4, style.color || '#ffba4e', time);
      drawBody(ctx, shot, flight.view, time - flight.start, 1);
      ctx.restore();
    }

    // 余像与在途弹共用原贴图、帧率和世界速度，只放大弹身，不延长弹道或虚构飞行。
    function drawBody(ctx, shot, view, age, scale) {
      const { texture, color = '#ffba4e', radius = 4 } = view.projectile;
      const { x, y } = shot;
      let drawn = false;
      if (texture && view.media) {
        const height = radius * 2 * scale;
        const width = height * texture.width / ((texture.frames || 1) * texture.height);
        drawn = view.media.draw(ctx, texture.id, x, y, {
          frame: frameOf(texture, age), width, height, angle: Math.atan2(shot.vy, shot.vx),
        });
      }
      if (!drawn) {
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(Math.atan2(shot.vy, shot.vx));
        ctx.fillStyle = color;
        const r = radius * scale;
        ctx.fillRect(-r * 1.5, -r, r * 3, r * 2);
        ctx.fillStyle = '#fff5d1';
        ctx.fillRect(0, -0.5 * r, r, r);
      }
    }

    function explosions(ctx, time, battle, modCenter) {
      for (const flash of flashes) drawFlash(ctx, flash, time);
      battle.reactions?.visitBurning((target, layer, row, col) => {
        if (target.v) {
          const [x, y] = modCenter(target, layer, row, col);
          drawFire(ctx, x, y, time);
        } else {
          drawFire(ctx, target.x, target.y - target.h * 0.6, time);
        }
      });
      for (const blast of blasts) {
        const { x, y, style, media, radius, start, duration } = blast;
        const age = time - start;
        const progress = Math.max(0, Math.min(1, age / duration));
        ctx.save();
        ctx.globalAlpha = 1 - progress;
        ctx.translate(Math.round(x), Math.round(y));
        if (style.texture && media) {
          const size = radius * 2;
          media.draw(ctx, style.texture.id, 0, 0, {
            frame: frameOf(style.texture, age), width: size, height: size,
          });
        } else {
          drawBurst(ctx, blast, progress);
        }
        ctx.restore();
      }
      for (const [shot, flight] of flying) {
        if (shot.fragment && flight.view.projectile) drawShot(ctx, shot, flight, time);
      }
      // 按战斗时钟衰减，暂停、慢放和不同刷新率共享同一可见时段。
      while (shards.length && time - shards[0].start >= shardLife) shards.shift();
      for (const shard of shards) {
        const age = time - shard.start;
        ctx.save();
        ctx.globalAlpha = 1 - age / shardLife;
        drawBody(ctx, shard, shard.view, age, 2);
        ctx.restore();
      }
    }

    function dispose() {
      for (const shot of flying.keys()) stop(shot);
      inFlight.clear();
      flashes.length = 0;
      blasts.length = 0;
      shards.length = 0;
      pause = 0;
      shake = 0;
    }

    return Object.freeze({
      consume, projectile, explosions, dispose,
      get pause() { return pause; },
      get shake() { return shake; },
    });
  }

  return Object.freeze({ create });
})();
