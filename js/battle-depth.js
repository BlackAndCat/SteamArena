// 车体的远侧切面、转向刨土与飞溅钢片。只接受地表查询和声音出口。
// 每个战场各持一套缓存和时钟。回读存档、运行模拟或重播音画均不改变任何规则量。
window.SA = window.SA || {};
SA.BattleDepth = (() => {
  'use strict';

  // 仅沿固定车壳的实像素向左上挤出三层。空格与炮口保持通透，行走机构不留下旧腿。
  // 每次脱落都会生成新车架，旧车架和画布随 WeakMap 键一起释放。
  function farShell(car, sprite, baseY) {
    const rim = document.createElement('canvas');
    rim.width = sprite.width + 4;
    rim.height = sprite.height + 3;
    const pen = rim.getContext('2d');
    const unit = SA.K.CELL;
    SA.V.each(car.v, (cell, row, column, layer) => {
      if (layer === 'side' || !(cell.hp > 0)) return;
      const spec = SA.modForVehicle(cell, car.v);
      if (spec.layer !== 'body' || SA.isGun(cell.id) || spec.crew) return;
      const size = SA.fp(cell);
      const x = SA.SPR.PADX + column * unit;
      const y = baseY - (SA.K.ROWS - row) * unit;
      const width = size.w * unit;
      const height = size.h * unit;
      const sourceX = x + (sprite.originX || 0);
      const sourceY = y + (sprite.originY || 0);
      pen.drawImage(sprite, sourceX, sourceY, width, height, x, y, width, height);
    });
    // 同一份遮罩沿厚度方向叠印，暗边、顶面受光和车身接缝共用一份位图。
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = '#171c24';
    pen.fillRect(0, 0, rim.width, rim.height);
    pen.globalCompositeOperation = 'source-over';
    const edge = document.createElement('canvas');
    edge.width = rim.width;
    edge.height = rim.height;
    const brush = edge.getContext('2d');
    brush.drawImage(rim, 0, 0);
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = '#786e59';
    pen.fillRect(0, 0, rim.width, rim.height);
    brush.drawImage(rim, 1, 1);
    pen.fillStyle = '#3b4145';
    pen.fillRect(0, 0, rim.width, rim.height);
    brush.drawImage(rim, 2, 2);
    brush.drawImage(rim, 3, 2);
    return edge;
  }

  // 以接触点为投影基准，远处钢片收小、失去高光，近处翻滚时露出铆钉和滚烫断面。
  function paintChip(pen, chip) {
    const stretch = chip.scale;
    const facing = Math.cos(chip.angle * 0.73);
    const height = Math.max(1, chip.size * 0.65 * Math.abs(facing));
    const width = chip.size;
    pen.translate(chip.x, chip.y);
    pen.rotate(chip.angle);
    pen.scale(stretch, stretch);
    pen.fillStyle = chip.band === 'near' ? '#1b1b22' : '#33323b';
    pen.fillRect(-width / 2, -height / 2, width, height + 1);
    pen.fillStyle = facing < 0 ? '#5b5350' : '#908a76';
    pen.fillRect(1 - width / 2, -height / 2, width - 2, height * 0.68);
    pen.fillStyle = chip.age < 0.28 ? '#ffb259' : '#c7b99a';
    pen.fillRect(-width / 2, -height / 2, width * 0.63, 1);
    if (height >= 3) pen.fillRect(width / 2 - 3, 0, 1.5, 1.5);
  }

  function paintContact(pen, chip) {
    const age = chip.landed;
    const extent = chip.scale * (4 + 62 * age);
    if (chip.wet) {
      pen.fillStyle = '#b2e5e9';
      pen.fillRect(chip.x - extent, chip.y, extent * 0.72, 1);
      pen.fillRect(chip.x + extent * 0.28, chip.y, extent * 0.72, 1);
    } else {
      pen.fillStyle = '#ab8864';
      pen.fillRect(chip.x - extent / 2, chip.y - 2, extent, 2);
    }
    const height = (chip.wet ? 16 : 6) * Math.sin(Math.PI * age / 0.26);
    for (const direction of [-1, 1]) {
      pen.fillRect(chip.x + direction * extent / 2, chip.y - height, 2, 3);
      pen.fillRect(chip.x + direction * extent * 0.83, chip.y - height * 0.55, 2, 2);
    }
  }

  function create({ groundAt, waterAt, perfTier, sound }) {
    const shells = new WeakMap();
    const chips = [];
    let turn = null;
    let beat = -1;
    let noise = 0x62a97df1;

    // 独立视觉取样。既不动战斗随机序列，也不改变旧火花与音效的抽样次序。
    function sample() {
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
      return noise / 4294967296;
    }

    function drawHull(pen, car, sprite, pivotX, baseY) {
      if (!car.frame) return;
      let rim = shells.get(car.frame);
      if (!rim) {
        rim = farShell(car, sprite, baseY);
        shells.set(car.frame, rim);
      }
      pen.drawImage(rim, -pivotX - 4, -baseY - 3);
    }

    // 不同档位只影响同时可见的数量。池满不淘汰已经飞到镜头前的钢片。
    function burst(x, y, tier) {
      const limit = perfTier() > 0 ? 14 : 32;
      const count = tier === 1 ? 2 : tier * 2;
      for (let index = 0; index < count && chips.length < limit; index++) {
        const near = index % 2 === 0;
        const direction = sample() < 0.5 ? -1 : 1;
        chips.push({
          band: near ? 'near' : 'far',
          x, y, originX: x, age: 0, scale: 1, landed: null,
          speed: direction * (60 + 125 * sample()),
          lift: 155 + 44 * tier + sample() * 166,
          depthSpeed: near ? 0.62 + 0.35 * sample() : -1.3 - sample(),
          angle: sample() * Math.PI,
          spin: direction * (4 + sample() * 10),
          size: Math.round(4 + sample() * (tier + 5)),
        });
      }
    }

    // 履带每次交替扫出两簇泥，四足按对角落脚。按规则进度跨格采样，与刷新率无关。
    function scuff(car, tick) {
      const walking = car.chassisId === 'quad';
      const yaw = Math.PI * turn.progress;
      const reach = (car.frame.nose - car.frame.rear) * 0.43;
      for (const side of [-1, 1]) {
        if (chips.length >= 36) break;
        const diagonal = tick % 2 ? side : -side;
        const offset = Math.cos(yaw) * reach * diagonal + Math.sin(yaw) * side * 34;
        const x = car.pivX + offset * turn.fromFacing;
        const ground = groundAt(x);
        const depth = waterAt(x, ground);
        const y = ground - depth;
        const kick = walking ? 34 : 65;
        chips.push({
          band: side > 0 ? 'near' : 'far',
          x, y, originX: x, age: 0, scale: 1, landed: null, grit: true, wet: depth > 0,
          speed: -turn.fromFacing * side * (kick + sample() * 40),
          lift: kick + sample() * 45,
          depthSpeed: 0, size: 2 + Math.floor(sample() * 3),
        });
      }
    }

    function followTurn(car, active) {
      const next = car.turn;
      if (turn !== next) {
        if (turn && !car.dead && car.facing === turn.targetFacing && turn.progress === 1) {
          sound('lock', car.pivX);
        }
        turn = next;
        beat = -1;
        if (turn) sound('engage', car.pivX);
      }
      if (!turn || car.dead) return;
      const ticks = car.chassisId === 'quad' ? 6 : 12;
      const current = Math.min(ticks - 1, Math.floor(turn.progress * ticks));
      if (current === beat) return;
      if (beat < ticks / 2 && current >= ticks / 2) sound('pivot', car.pivX);
      beat = current;
      if (active && perfTier() < 2) scuff(car, beat);
    }

    // 先计算透视下的落点，再读当地实时地面与水面。只有这层的碎片接触消散，不写地形。
    function advance(chip, dt) {
      chip.age += dt;
      if (chip.landed !== null) {
        chip.landed += dt;
        return chip.landed < 0.26;
      }
      if (chip.age > 2.4) return false;
      const distance = 1 - chip.age * chip.depthSpeed;
      if (distance <= 0.22) return false;
      chip.scale = 1 / distance;
      chip.x = chip.originX + chip.speed * chip.age * chip.scale;
      const ground = groundAt(chip.x);
      const depth = waterAt(chip.x, ground);
      const floor = ground - depth;
      const gravity = chip.grit ? 780 : 720;
      chip.y += dt * (gravity * (chip.age - dt * 0.5) - chip.lift);
      if (!chip.grit) chip.angle += chip.spin * dt;
      if (chip.y >= floor && chip.age * gravity >= chip.lift) {
        if (chip.grit) return false;
        chip.y = floor;
        chip.landed = 0;
        chip.wet = depth > 0;
      }
      return true;
    }

    function step(dt, car, active) {
      followTurn(car, active);
      if (!active) {
        chips.length = 0;
        return;
      }
      let retained = 0;
      for (const chip of chips) if (advance(chip, dt)) chips[retained++] = chip;
      chips.length = retained;
    }

    function draw(pen, band) {
      for (const chip of chips) {
        if (chip.band !== band) continue;
        pen.save();
        if (band === 'far') pen.globalAlpha *= 0.76;
        if (chip.landed !== null) {
          pen.globalAlpha *= 1 - chip.landed / 0.26;
          paintContact(pen, chip);
        } else if (chip.grit) {
          pen.globalAlpha *= Math.max(0, 1 - chip.age / 0.4);
          pen.fillStyle = chip.wet ? '#bce9ea' : '#b0906c';
          pen.fillRect(chip.x, chip.y, chip.size, chip.size);
          pen.fillStyle = chip.wet ? '#7ca8b5' : '#6b4c39';
          pen.fillRect(chip.x + 2, chip.y + 1, chip.size + 2, 2);
        } else {
          if (chip.scale > 3) pen.globalAlpha *= Math.max(0, (4.55 - chip.scale) / 1.55);
          paintChip(pen, chip);
        }
        pen.restore();
      }
    }
    return { drawHull, burst, step, draw };
  }

  return { create };
})();
