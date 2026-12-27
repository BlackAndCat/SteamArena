// 正式版入口配置：部署于 Git 静态站点，隐藏开发者模式、操作一览与页面管理。
window.SA = window.SA || {};
// 本地预览沿用开发入口，正式域名仍保持发行边界。tools/serve.py 默认绑定
// localhost，开发者模式和作者工具因此只会在本机部署出现，不会随静态包外泄。
const localHost = typeof location !== 'undefined' ? String(location.hostname || '').toLowerCase() : '';
const loopbackV4 = /^127(?:\.\d{1,3}){3}$/.test(localHost)
  && localHost.split('.').every(part => Number(part) <= 255);
const privateV4 = /^(10|192\.168)\./.test(localHost)
  || /^172\.(?:1[6-9]|2\d|3[0-1])\./.test(localHost);
const localPreview = typeof location !== 'undefined' && location.protocol === 'file:'
  || localHost === 'localhost' || localHost === '::1' || localHost === '[::1]'
  || loopbackV4 || privateV4 || localHost.endsWith('.local');
SA.RELEASE = !localPreview;
SA.LOCAL_PREVIEW = localPreview;
SA.RELEASE_CHAPTERS = 6;
SA.RELEASE_VERSION = '20261227-13';
