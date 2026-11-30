import { useState, useEffect, useRef, useMemo } from 'react';
import { strFromU8, strToU8, compressSync, decompressSync } from 'fflate';
import qrcode from 'qrcode-generator';

const STORAGE_KEY = 'lovelive_collection';
const SYNC_PREFIX = 'LLV1:'; // 识别前缀，方便误粘贴时自动过滤

// 编码：localStorage JSON → gzip → base64 → 加前缀
const encodeData = (rawJson) => {
  const compressed = compressSync(strToU8(rawJson));
  const base64 = btoa(String.fromCharCode(...compressed));
  return SYNC_PREFIX + base64;
};

// 解码：去掉前缀 → base64 → gzip → JSON
const decodeData = (input) => {
  const trimmed = String(input || '').trim();
  const payload = trimmed.startsWith(SYNC_PREFIX)
    ? trimmed.slice(SYNC_PREFIX.length)
    : trimmed; // 兼容旧的无前缀粘贴
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const decompressed = decompressSync(bytes);
  return strFromU8(decompressed);
};

const readLocalStorage = () => localStorage.getItem(STORAGE_KEY) || '{}';

const writeLocalStorage = (jsonStr) => {
  const parsed = JSON.parse(jsonStr); // 校验合法性
  localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  return parsed;
};

// —— 内联 SVG 图标（与全站 stroke 风格统一：strokeWidth 2, round cap/join）——
const IconClose = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);
const IconUpload = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
  </svg>
);
const IconDownload = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
);
const IconBook = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
);
const IconPhone = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
  </svg>
);
const IconLink = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
  </svg>
);
const IconCheck = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
  </svg>
);
const IconX = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);
const IconClipboard = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
  </svg>
);
const IconBulb = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
  </svg>
);
const IconAlert = (p = {}) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
  </svg>
);

const SyncModal = ({ onClose, onImport }) => {
  const [tab, setTab] = useState('export'); // 'export' | 'import'
  const [copyStatus, setCopyStatus] = useState('idle'); // idle | ok | fail
  const [importInput, setImportInput] = useState('');
  const [importMsg, setImportMsg] = useState(null); // { type: 'ok'|'err', text }
  const qrCanvasRef = useRef(null);
  const textareaRef = useRef(null);

  // 自动生成编码后的同步串
  const encoded = useMemo(() => {
    try {
      return encodeData(readLocalStorage());
    } catch {
      return null;
    }
  }, []);

  // 渲染二维码
  useEffect(() => {
    if (tab !== 'export' || !encoded || !qrCanvasRef.current) return;
    const canvas = qrCanvasRef.current;
    const qr = qrcode(0, 'M');
    qr.addData(encoded);
    qr.make();
    const size = Math.min(220, window.innerWidth - 80);
    const cellSize = Math.floor(size / qr.getModuleCount());
    const total = cellSize * qr.getModuleCount();
    canvas.width = total;
    canvas.height = total;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = '#3a3a3a';
    for (let r = 0; r < qr.getModuleCount(); r++) {
      for (let c = 0; c < qr.getModuleCount(); c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(c * cellSize, r * cellSize, cellSize, cellSize);
        }
      }
    }
  }, [tab, encoded]);

  useEffect(() => {
    const onEsc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [onClose]);

  const handleCopy = async () => {
    if (!encoded) return;
    try {
      await navigator.clipboard.writeText(encoded);
      setCopyStatus('ok');
      setTimeout(() => setCopyStatus('idle'), 2000);
    } catch {
      // Safari 兜底
      if (textareaRef.current) {
        textareaRef.current.select();
        document.execCommand('copy');
        setCopyStatus('ok');
        setTimeout(() => setCopyStatus('idle'), 2000);
      } else {
        setCopyStatus('fail');
        setTimeout(() => setCopyStatus('idle'), 3000);
      }
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      setImportInput(txt);
      if (textareaRef.current) textareaRef.current.value = txt;
    } catch {
      setImportMsg({ type: 'err', text: '浏览器拒绝读取剪贴板权限，请手动粘贴' });
    }
  };

  const handleImport = () => {
    setImportMsg(null);
    const raw = importInput.trim();
    if (!raw) {
      setImportMsg({ type: 'err', text: '请粘贴同步数据' });
      return;
    }
    try {
      const json = decodeData(raw);
      const parsed = writeLocalStorage(json);
      const count = Object.keys(parsed).length;
      onImport && onImport(parsed);
      setImportMsg({ type: 'ok', text: `导入成功！同步了 ${count} 件商品的收藏状态，请刷新页面查看` });
    } catch (err) {
      setImportMsg({ type: 'err', text: '数据格式无效，可能是粘贴时丢了字符或来自不兼容的版本' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="absolute inset-0 sm:inset-6 sm:flex sm:items-center sm:justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative w-full sm:max-w-lg bg-card-bg sm:rounded-3xl rounded-none shadow-soft overflow-hidden flex flex-col h-full sm:h-auto max-h-[100dvh]">
          {/* 头部 */}
          <div className="flex-shrink-0 bg-accent/10 px-4 py-3 border-b border-accent/20 flex items-center justify-between">
            <h3 className="font-bold text-text-primary flex items-center gap-2">
              <svg className="w-5 h-5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
              </svg>
              同步收藏数据
            </h3>
            <button onClick={onClose} className="p-1 text-text-secondary hover:text-text-primary hover:bg-accent/10 rounded-lg transition-colors">
              <IconClose className="w-5 h-5" />
            </button>
          </div>

          {/* Tab 切换 */}
          <div className="flex-shrink-0 flex border-b border-accent/10">
            {[
              { key: 'export', icon: IconUpload, label: '导出（当前设备 → 其他设备）' },
              { key: 'import', icon: IconDownload, label: '导入（其他设备 → 当前设备）' },
            ].map(t => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setImportMsg(null); }}
                className={`flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${
                  tab === t.key
                    ? 'text-accent border-b-2 border-accent'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <t.icon className="w-4 h-4" />
                <span className="hidden sm:inline">{t.label}</span>
                <span className="sm:hidden">{tab === t.key ? '导出' : '导入'}</span>
              </button>
            ))}
          </div>

          {/* 主体 */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {tab === 'export' ? (
              <>
                {/* 使用说明 */}
                <div className="bg-accent/5 rounded-xl p-3 border border-accent/15 text-xs text-text-secondary space-y-1.5">
                  <p className="font-semibold text-accent text-sm mb-1 flex items-center gap-1.5">
                    <IconBook className="w-4 h-4" />
                    怎么用？3 步搞定跨设备同步
                  </p>
                  <p><span className="font-medium text-text-primary">第 1 步：</span>当前设备（手机/电脑）点下面的「复制」或扫右侧二维码。</p>
                  <p><span className="font-medium text-text-primary">第 2 步：</span>新设备打开同一个网址（solitstar.github.io/LoveLive/），确保已登录浏览器。</p>
                  <p><span className="font-medium text-text-primary">第 3 步：</span>顶部「同步收藏数据」→ 切到「导入」→ 粘贴刚才复制的字符 → 点「导入」。</p>
                </div>

                {/* 二维码 */}
                {encoded && (
                  <div className="flex flex-col items-center gap-2">
                    <p className="text-xs text-text-secondary flex items-center gap-1.5">
                      <IconPhone className="w-3.5 h-3.5" />
                      手机扫码 → 打开新页面后自动填好数据
                    </p>
                    <div className="bg-white rounded-xl p-2 shadow-sm border border-accent/10">
                      <canvas ref={qrCanvasRef} className="block" />
                    </div>
                  </div>
                )}

                {/* 复制区 */}
                <div>
                  <label className="block text-xs text-text-secondary mb-1.5 flex items-center gap-1.5">
                    <IconLink className="w-3.5 h-3.5" />
                    同步字符（包含你所有已拥有/心愿/价格数据）
                  </label>
                  <textarea
                    ref={textareaRef}
                    readOnly
                    value={encoded || ''}
                    className="w-full h-20 px-3 py-2 rounded-lg border border-accent/20 bg-bg-primary text-text-primary text-[11px] font-mono resize-y focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={handleCopy}
                    disabled={!encoded}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-accent-soft text-white font-medium text-sm hover:bg-accent-soft-hover disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    {copyStatus === 'ok' ? (
                      <><IconCheck className="w-4 h-4" />已复制到剪贴板</>
                    ) : copyStatus === 'fail' ? (
                      <><IconX className="w-4 h-4" />复制失败，请手动选中</>
                    ) : (
                      <><IconClipboard className="w-4 h-4" />复制字符</>
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-text-secondary/60 text-center leading-relaxed flex items-center justify-center gap-1">
                  <IconBulb className="w-3.5 h-3.5 flex-shrink-0" />
                  复制后可以粘贴到微信/QQ/邮件发给自己，任何方式中转都安全。数据已 gzip 压缩 + 浏览器本地生成，<b>不上传任何服务器</b>。
                </p>
              </>
            ) : (
              <>
                {/* 使用说明 */}
                <div className="bg-accent/5 rounded-xl p-3 border border-accent/15 text-xs text-text-secondary space-y-1.5">
                  <p className="font-semibold text-accent text-sm mb-1 flex items-center gap-1.5">
                    <IconBook className="w-4 h-4" />
                    怎么导入？
                  </p>
                  <p><span className="font-medium text-text-primary">方式 A：</span>另一个设备扫了二维码之后，字符会自动填好，直接点「导入」。</p>
                  <p><span className="font-medium text-text-primary">方式 B：</span>从另一个设备复制了字符 → 回到这里点下面的「粘贴」或手动粘贴 → 点「导入」。</p>
                  <p className="text-accent/70 flex items-start gap-1.5">
                    <IconAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    导入会覆盖当前浏览器已有的收藏数据，请确认已导出备份或当前浏览器是空的。
                  </p>
                </div>

                {/* 粘贴区 */}
                <div>
                  <label className="block text-xs text-text-secondary mb-1.5">粘贴同步字符</label>
                  <textarea
                    ref={textareaRef}
                    value={importInput}
                    onChange={(e) => setImportInput(e.target.value)}
                    placeholder="粘贴以 LLV1: 开头的字符..."
                    className="w-full h-24 px-3 py-2 rounded-lg border border-accent/20 bg-bg-primary text-text-primary text-[11px] font-mono resize-y focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={handlePasteFromClipboard}
                    className="px-4 py-2.5 rounded-xl bg-bg-primary border border-accent/30 text-text-primary font-medium text-sm hover:bg-accent/10 transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <IconClipboard className="w-4 h-4" />
                    粘贴剪贴板
                  </button>
                  <button
                    onClick={handleImport}
                    disabled={!importInput.trim()}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-accent-soft text-white font-medium text-sm hover:bg-accent-soft-hover disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <IconCheck className="w-4 h-4" />
                    导入
                  </button>
                </div>

                {importMsg && (
                  <div className={`rounded-lg px-3 py-2 text-sm inline-flex items-start gap-2 ${
                    importMsg.type === 'ok'
                      ? 'bg-green-50 border border-green-200 text-green-700'
                      : 'bg-red-50 border border-red-200 text-red-600'
                  }`}>
                    {importMsg.type === 'ok'
                      ? <IconCheck className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      : <IconX className="w-4 h-4 flex-shrink-0 mt-0.5" />}
                    {importMsg.text}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SyncModal;
