// 车间蓝图只记录布局。换装优先复用车上实物和库存，缺件与维修沿用统一的确认和付款界面。
window.SA = window.SA || {};

SA.Blueprints = (() => {
  const h = SA.h, M = SA.MODULES;
  const money = (n) => SA.UI.money(n);
  const { save, overwrite, del, rename, mine, plan, importCode, share } = SA.S.Blueprints;

  function apply(bp, done, opts = null) {
    const p = plan(bp, opts);
    if (p.blocked.length) {
      SA.UI.dialog(SA.Config.text("blueprints_257e2665f40c"), p.blocked.map(reason => h('p', {}, reason)));
      return;
    }
    const en = SA.I18n?.locale === 'en';
    const run = () => {
      if (!SA.S.Blueprints.applyPlan(p)) { SA.UI.toast(SA.Config.text('blueprints_257e2665f40c')); return; }
      if (p.keepHull && p.targetIssues > 0) {
        SA.UI.toast(en
          ? `Applied "${bp.name}" to current hull — ${p.targetIssues} issue(s) highlighted in red for adjustment`
          : `已将「${bp.name}」套用到当前车体，有 ${p.targetIssues} 处超出规范已标红闪烁，请直接调整`);
      } else {
        SA.UI.toast(SA.Config.text("blueprints_bc64624ea5d9", `${bp.name}`, `${p.scrap ? SA.Config.text("blueprints_b556bb92bc09", `${money(p.scrap)}`) : ''}`));
      }
      if (done) done();
    };
    // 只移动已有零件时，点选换装就完成。涉及补买、维修、报废或拆掉升级时仍先显示账单。
    if (!p.cost && !p.scrap && !p.upgradeRefund && bp.cells?.length) { run(); return; }
    const lines = [
      h('p', {}, SA.Config.text("blueprints_3f1f91257f45", `${bp.name}`)),
      p.keepHull && p.targetIssues > 0 ? h('p', { class: 'muted' }, en
        ? `Note: ${p.targetIssues} part(s) exceed this hull's limits and will flash red so you can adjust them.`
        : `提示：套用到当前车体后有 ${p.targetIssues} 处不合规，将标红闪烁方便你直接删改。`) : null,
      Object.keys(p.buy).length ? h('div', { class: 'list', style: 'margin-bottom:8px' }, Object.entries(p.buy).map(([id, n]) =>
        h('div', { class: 'dlg-item', style: 'margin:0' }, SA.SPR.moduleCanvas(id, 0.6), `${M[id].name} ×${n}`, h('span', { class: 'gold', style: 'margin-left:auto' }, money(SA.buyPrice(id) * n))))) : null,
      p.fixCost ? h('p', { class: 'muted' }, SA.Config.text("blueprints_4cc91b2dcf71", `${money(p.fixCost)}`)) : null,
      p.scrap ? h('p', {}, SA.Config.text('blueprints_scrap', money(p.scrap))) : null,
      p.upgradeRefund ? h('p', {}, SA.Config.text('blueprints_refund', money(p.upgradeRefund))) : null,
    ];
    if (!p.cost) {
      SA.UI.dialog(SA.Config.text("blueprints_3bf632c1c10b"), [lines, h('p', { class: 'muted' }, SA.Config.text("blueprints_fcfecbaed27e"))], [{ label: SA.Config.text("editor_63c73c4730f4"), primary: true, onClick: run }]);
      return;
    }
    SA.UI.pay({ title: SA.Config.text("blueprints_3bf632c1c10b"), amount: p.cost, lines, okLabel: SA.Config.text("editor_63c73c4730f4"), onPaid: run });
  }

  return { save, overwrite, del, rename, mine, plan, apply, importCode, share };
})();
