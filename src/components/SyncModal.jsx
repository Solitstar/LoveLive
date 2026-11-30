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
      setImportMsg({ type: 'ok', text: `✅ 导入成功！同步了 ${count} 件商品的收藏状态，请刷新页面查看` });
    } catch (err) {
      setImportMsg({ type: 'err', text: '❌ 数据格式无效，可能是粘贴时丢了字符或来自不兼容的版本' });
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
            <button onClick={onClose} className="text-text-secondary hover:text-text-primary transition-colors text-xl leading-none">✕</button>
          </div>

          {/* Tab 切换 */}
          <div className="flex-shrink-0 flex border-b border-accent/10">
            {[
              { key: 'export', label: '📤 导出（当前设备 → 其他设备）' },
              { key: 'import', label: '📥 导入（其他设备 → 当前设备）' },
            ].map(t => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setImportMsg(null); }}
                className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                  tab === t.key
                    ? 'text-accent border-b-2 border-accent'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* 主体 */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {tab === 'export' ? (
              <>
                {/* 使用说明 */}
                <div className="bg-accent/5 rounded-xl p-3 border border-accent/15 text-xs text-text-secondary space-y-1.5">
                  <p className="font-semibold text-accent text-sm mb-1">📖 怎么用？3 步搞定跨设备同步</p>
                  <p><span className="font-medium text-text-primary">第 1 步：</span>当前设备（手机/电脑）点下面的「复制」或扫右侧二维码。</p>
                  <p><span className="font-medium text-text-primary">第 2 步：</span>新设备打开同一个网址（solitstar.github.io/LoveLive/），确保已登录浏览器。</p>
                  <p><span className="font-medium text-text-primary">第 3 步：</span>顶部「同步收藏数据」→ 切到「导入」→ 粘贴刚才复制的字符 → 点「导入」。</p>
                </div>

                {/* 二维码 */}
                {encoded && (
                  <div className="flex flex-col items-center gap-2">
                    <p className="text-xs text-text-secondary">📱 手机扫码 → 打开新页面后自动填好数据</p>
                    <div className="bg-white rounded-xl p-2 shadow-sm border border-accent/10">
                      <canvas ref={qrCanvasRef} className="block" />
                    </div>
                  </div>
                )}

                {/* 复制区 */}
                <div>
                  <label className="block text-xs text-text-secondary mb-1.5">🔗 同步字符（包含你所有已拥有/心愿/价格数据）</label>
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
                    className="flex-1 px-4 py-2.5 rounded-xl bg-accent-soft text-white font-medium text-sm hover:bg-accent-soft-hover disabled:opacity-40 transition-colors"
                  >
                    {copyStatus === 'ok' ? '✅ 已复制到剪贴板' : copyStatus === 'fail' ? '❌ 复制失败，请手动选中' : '📋 复制字符'}
                  </button>
                </div>

                <p className="text-[11px] text-text-secondary/60 text-center leading-relaxed">
                  💡 复制后可以粘贴到微信/QQ/邮件发给自己，任何方式中转都安全。数据已 gzip 压缩 + 浏览器本地生成，<b>不上传任何服务器</b>。
                </p>
              </>
            ) : (
              <>
                {/* 使用说明 */}
                <div className="bg-accent/5 rounded-xl p-3 border border-accent/15 text-xs text-text-secondary space-y-1.5">
                  <p className="font-semibold text-accent text-sm mb-1">📖 怎么导入？</p>
                  <p><span className="font-medium text-text-primary">方式 A：</span>另一个设备扫了二维码之后，字符会自动填好，直接点「导入」。</p>
                  <p><span className="font-medium text-text-primary">方式 B：</span>从另一个设备复制了字符 → 回到这里点下面的「粘贴」或手动粘贴 → 点「导入」。</p>
                  <p className="text-accent/70">⚠️ 导入会覆盖当前浏览器已有的收藏数据，请确认已导出备份或当前浏览器是空的。</p>
                </div>

                {/* 粘贴区 */}
                <div>
                  <label className="block text-xs text-text-secondary mb-1.5">📝 粘贴同步字符</label>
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
                    className="px-4 py-2.5 rounded-xl bg-bg-primary border border-accent/30 text-text-primary font-medium text-sm hover:bg-accent/10 transition-colors"
                  >
                    📋 粘贴剪贴板
                  </button>
                  <button
                    onClick={handleImport}
                    disabled={!importInput.trim()}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-accent-soft text-white font-medium text-sm hover:bg-accent-soft-hover disabled:opacity-40 transition-colors"
                  >
                    ✅ 导入
                  </button>
                </div>

                {importMsg && (
                  <div className={`rounded-lg px-3 py-2 text-sm ${
                    importMsg.type === 'ok'
                      ? 'bg-green-50 border border-green-200 text-green-700'
                      : 'bg-red-50 border border-red-200 text-red-600'
                  }`}>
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
