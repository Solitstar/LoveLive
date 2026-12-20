/**
 * 批量上传裁好的商品图到自建图床（imgbed.heliar.top）。
 *
 * 用法:
 *   npm run upload-images -- crops/GIGO-HS-CLEAR-*.png
 *
 * 需要 .env.local（已被 .gitignore 忽略）:
 *   IMGBED_TOKEN=    图床 API Token（请求头 Authorization: Bearer ...）
 *   IMGBED_COOKIE=   可选，没有 Token 时退回用登录 Cookie 整串
 *   IMGBED_ENDPOINT= 可选，默认 https://imgbed.heliar.top
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// 极简 .env.local 读取，避免为一次性脚本引入 dotenv 依赖
const loadEnv = (file) => {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) continue;
    const value = m[2].replace(/^["']|["']$/g, '');
    if (!(m[1] in process.env)) process.env[m[1]] = value;
  }
};
loadEnv(path.join(ROOT, '.env.local'));

const ENDPOINT = (process.env.IMGBED_ENDPOINT || 'https://imgbed.heliar.top').replace(/\/+$/, '');
const TOKEN = process.env.IMGBED_TOKEN || '';
const COOKIE = process.env.IMGBED_COOKIE || '';

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('用法: npm run upload-images -- <图片路径...>');
  process.exit(1);
}
if (!TOKEN && !COOKIE) {
  console.error('缺少凭据：请在 .env.local 中填写 IMGBED_TOKEN（或 IMGBED_COOKIE）');
  process.exit(1);
}

// 接口返回 /i/xxx.png 这类相对路径，补全成完整链接
const toFullUrl = (u) => (/^https?:\/\//.test(u) ? u : `${ENDPOINT}${u.startsWith('/') ? '' : '/'}${u}`);

// 图床返回结构不固定，递归找第一个像链接的字段
const pickUrl = (obj) => {
  if (!obj || typeof obj !== 'object') return '';
  for (const key of ['url', 'src', 'direct_url', 'display_url']) {
    if (typeof obj[key] === 'string' && obj[key]) return toFullUrl(obj[key]);
  }
  for (const value of Object.values(obj)) {
    const found = pickUrl(value);
    if (found) return found;
  }
  return '';
};

(async () => {
  const results = [];
  for (const file of files) {
    const abs = path.resolve(file);
    if (!fs.existsSync(abs)) {
      console.log(`✗ ${file}  文件不存在`);
      results.push({ ok: false });
      continue;
    }
    const name = path.basename(abs);
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(abs)]), name);
    form.append('storage', 'member');

    const headers = {
      Origin: ENDPOINT,
      Referer: `${ENDPOINT}/`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    };
    if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
    else headers.Cookie = COOKIE;

    let res, text;
    try {
      res = await fetch(`${ENDPOINT}/api/upload`, { method: 'POST', headers, body: form });
      text = await res.text();
    } catch (err) {
      console.log(`✗ ${name}  请求失败：${err.message}`);
      results.push({ ok: false });
      continue;
    }

    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON 响应，下面按失败处理 */ }
    const url = pickUrl(json);

    if (!res.ok || !url) {
      console.log(`✗ ${name}  HTTP ${res.status}  ${text.slice(0, 200)}`);
      results.push({ ok: false });
      continue;
    }
    console.log(`✓ ${name}\n  ${url}`);
    results.push({ ok: true, name, url });
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n完成：成功 ${results.length - failed}，失败 ${failed}`);
  if (failed) console.log('若提示 unauthorized，请更新 .env.local 里的 IMGBED_TOKEN');
  // 用 exitCode 而非 process.exit，避免 fetch 连接未关闭时 Windows 下断言崩溃
  process.exitCode = failed ? 1 : 0;
})();
