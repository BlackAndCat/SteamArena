// 在同一次车间会话中切换横竖屏，核对绘制半径、独立命中层和实际落件避让范围。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { SA, context } = require('./game-runtime').loadGame();
let cat;
SA.Animals = { paint: (_, id, x, y, radius) => { cat = { x, y, radius }; } };
context.matchMedia = () => ({ matches: true });
context.document.querySelector = () => null;
const root = context.document.createElement('div');
root.querySelector = () => null;
root.querySelectorAll = () => [];
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/workshop-cats.js'), 'utf8'), context);
const cats = SA.WorkshopCats.create(root, ['plan'], () => false);
const hit = root.children.find(el => el.className === 'workshop-cat-hit');
cats.blueprint(240, 180, () => true, () => [160, 180]);
for (const [width, height, radius, hitWidth] of [[1200, 800, 27, 109], [320, 568, 12, 47], [568, 320, 12, 47], [1200, 800, 27, 109]]) {
  context.innerWidth = width;
  context.innerHeight = height;
  cat = null;
  cats.frame(0, null, []);
  assert.equal(cat.radius, radius);
  assert.equal(hit.style.width, hitWidth + 'px');
  if (radius === 12) {
    assert(!cats.displace({ x: cat.x + 30, y: cat.y - 18, width: 1, height: 1 }));
    cats.frame(.1, null, [{ left: 0, right: width, top: 0, bottom: height, width, height }]);
    assert.equal(hit.style.display, 'none', '猫不能拦截已占用模块的触摸');
  }
}
cats.dispose();
console.log('手机横竖屏猫半径 12、命中宽 47，避开已装模块。桌面半径 27、命中宽 109。');
