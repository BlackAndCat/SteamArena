// 桌面输入的共同边界。只判断事件归属，驾驶、装配和切页仍由各自场景处理。
// 独立工具也可调用判定函数。只有主游戏入口安装页面手势处理，不接管工作台的浏览器操作。
window.SA = window.SA || {};
SA.Input = (() => {
  'use strict';

  /** 包括只读分享码。复制、粘贴、光标移动和候选词确认必须交还原控件。 */
  function editing(target) {
    return !!(target?.isContentEditable ||
      target?.closest?.('input, textarea, select, [role="textbox"], #sa-text-manager, .sd'));
  }

  /** 输入法提交时部分浏览器仅给 229。Shift 单独保留给车间装配和反向 Tab。 */
  function systemKey(event) {
    return !!(event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.keyCode === 229);
  }

  /** 只用于启动动作。松键必须能结束原来的动作，即使期间换了焦点或按下了修饰键。 */
  function canStart(event) {
    return !event.defaultPrevented && !systemKey(event) && !editing(event.target);
  }

  /** 抑制游戏面板上的原生拖选、拖图和右键菜单，不截断游戏自身的右键拆件事件。 */
  function protectSurface(event) {
    const target = event.target?.closest ? event.target : event.target?.parentElement;
    if (!target?.closest('#app, #modal, .title, #sa-language-menu')) return;
    if (editing(target) || target.closest('a[href], [draggable="true"]')) return;
    event.preventDefault();
  }

  return Object.freeze({ editing, systemKey, canStart, protectSurface });
})();
