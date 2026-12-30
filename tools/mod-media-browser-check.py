"""隔离浏览器实测 MOD 位图与短音频。两轮各离线渲染 1 秒，不播放、不访问游戏存档。"""
import base64
import json

from browser_probe import ROOT, browser, evaluate

EXAMPLE = ROOT / 'modding/examples/ironworks'


def run():
    # 仅读取仓库随附的五件短素材。宿主先查头部，随后浏览器验证解码、逐帧绘制和静音离线混合。
    names = ('textures/shot.png', 'textures/metal.webp', 'sounds/fire.wav', 'sounds/flight.ogg', 'sounds/impact.mp3')
    encoded = {name: base64.b64encode((EXAMPLE / name).read_bytes()).decode('ascii') for name in names}
    code = (ROOT / 'js/mod-media.js').read_text(encoding='utf-8') + '\n'
    code += 'const encoded = ' + json.dumps(encoded) + ';\n'
    code += r"""
(async () => {
  const api = SA.ModMedia, files = {}, mod = { id: 'ironworks', textures: [], sounds: [] };
  for (const [file, data] of Object.entries(encoded)) {
    const bytes = files[file] = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const id = file.split('/')[1].split('.')[0], info = api.inspect(file, bytes);
    if (file.startsWith('textures/')) mod.textures.push({ id, file, ...info, frames: id === 'shot' ? 8 : 1 });
    else mod.sounds.push({ id, file, ...info });
  }
  const audioContext = new OfflineAudioContext(1, 48000, 48000);
  // 故意保留 RIFF 长度和无损图像头，损坏压缩载荷。真实位图解码失败必须回滚整包。
  const badFile = 'textures/metal.webp', damaged = files[badFile].slice();
  damaged.fill(255, 25);
  let rejected = false;
  try {
    const invalid = await api.load({ ...files, [badFile]: damaged }, mod, { audioContext });
    await invalid.dispose();
  } catch (error) { rejected = error.diagnostic?.file === badFile && error.diagnostic.mod === mod.id; }
  if (!rejected) throw Error('损坏贴花没有定位到原包');
  const media = await api.load(files, mod, { audioContext });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d'), frames = new Set();
  for (let frame = 0; frame < 8; frame++) {
    ctx.clearRect(0, 0, 64, 64);
    if (!media.draw(ctx, 'shot', 32, 32, { frame })) throw Error('炮弹绘制失败');
    const image = ctx.getImageData(20, 24, 24, 16).data;
    if (!image.some(v => v)) throw Error('帧内没有有效像素');
    frames.add(image.join(','));
  }
  ctx.clearRect(0, 0, 64, 64);
  media.draw(ctx, 'metal', 32, 32, { angle: Math.PI / 2, width: 32, height: 24 });
  if (!ctx.getImageData(32, 32, 1, 1).data[3] || ctx.getImageData(47, 32, 1, 1).data[3])
    throw Error('贴花旋转或中心点计算错误');
  const handles = mod.sounds.map(({ id }) => media.play(id, { volume: 0.15, loop: id === 'flight' }));
  if (handles.some(h => !h)) throw Error('短音频没有发声句柄');
  const pcm = (await audioContext.startRendering()).getChannelData(0);
  const peak = pcm.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const loopTail = pcm.slice(42000).some(v => Math.abs(v) > .0001);
  handles.forEach(h => h.stop());
  await media.dispose();
  if (media.play('fire') || media.draw(ctx, 'shot', 32, 32)) throw Error('卸载后仍在使用媒体');
  if (frames.size !== 8 || !(peak > 0 && peak < 1) || !loopTail) throw Error('逐帧或混音检查未通过');
  // 两包的子母弹在同一采样点命中，重叠音轨再多也不能把削波交给声卡处理。
  const overlap = new OfflineAudioContext(2, 48000, 48000);
  const first = await api.load(files, mod, { audioContext: overlap });
  const second = await api.load(files, { ...mod, id: 'rivets' }, { audioContext: overlap });
  const voices = [];
  for (let i = 0; i < api.limits.voices; i++) {
    const pack = i % 2 ? second : first;
    voices.push(pack.play('impact'));
  }
  if (!voices.every(Boolean) || first.play('impact')) throw Error('并发声音预算失效');
  const rendered = await overlap.startRendering();
  const peaks = [0, 1].map(channel =>
    rendered.getChannelData(channel).reduce((value, sample) => Math.max(value, Math.abs(sample)), 0));
  for (const voice of voices) voice.stop();
  await first.dispose();
  await second.dispose();
  if (!peaks.every(value => value > 0.4 && value <= 0.91)) {
    throw Error('多包同时命中超出混音余量 ' + JSON.stringify(peaks));
  }
  return { frames: frames.size, sounds: handles.length, peak, loopTail, rejected, peaks };
})()
"""
    with browser() as client:
        return evaluate(client, code)


if __name__ == '__main__':
    print(json.dumps(run(), ensure_ascii=False))
