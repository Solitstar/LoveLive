import { useEffect, useRef, useState } from 'react';
import { splitTypes } from '../data/items';
import { formatCharacterDisplay } from '../data/characters';
import { LOCAL_IMAGES } from '../data/localImages';
import { withImgurSize, DETAIL_IMG_SIZE, THUMB_IMG_SIZE } from '../utils/imageUrl';

const ItemModal = ({ item, onClose, onToggleStatus, onAddPriceRecord, onRemovePriceRecord, onUpdatePriceRecord, onIncreaseWishQty, onDecreaseWishQty, onSetWishPriceMin, onSetWishPriceMax, folders, itemFolderId, onMoveToFolder, onCreateFolder, onSeriesClick, onCostumeClick }) => {
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [imgSrc, setImgSrc] = useState('');
  const [imgLoaded, setImgLoaded] = useState(false);
  const [fallbackStep, setFallbackStep] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [displayName, setDisplayName] = useState('');

  // 多图列表：images 存在时使用多图，否则单图（支持字符串或 {label, url, name} 对象）
  // 带 label 的条目为版本图（如 初版/再贩）；不带 label 的条目为普通图集（仅展示，无版本语义）
  const imageList = (() => {
    const raw = item?.images?.length ? item.images : item ? [item.image] : [];
    return raw.map((img, i) => {
      if (typeof img === 'string') return { label: `图${i + 1}`, url: img, name: null, versioned: false };
      return { label: img.label || `图${i + 1}`, url: img.url, name: img.name || null, versioned: !!img.label };
    });
  })();

  // 版本模式：多图且所有条目都带 label（如 邮票吧唧的 初版/再贩），收藏时保存所选版本
  const isVersioned = imageList.length > 1 && imageList.every(img => img.versioned);

  // 本地缓存文件名：多版本商品用 item_{id}_v{idx}，单图商品用 item_{id}
  const localBase = (idx) => `item_${item.id}${imageList.length > 1 ? `_v${idx}` : ''}`;

  // 图片加载链：仅当该商品确实有本地缓存图时才先走同源，否则直接用远程图，
  // 避免为绝大多数商品先发起必然 404 的请求
  const IMG_FAIL_SVG = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Crect fill='%23f3f4f6' width='300' height='300'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-size='16'%3E图片加载失败%3C/text%3E%3C/svg%3E`;
  const imageChainOf = (idx) => {
    const remote = withImgurSize(
      (imageList[idx] && imageList[idx].url) || item.image,
      DETAIL_IMG_SIZE,
    );
    const ext = LOCAL_IMAGES[localBase(idx)];
    if (!ext) return [remote, IMG_FAIL_SVG];
    return [`${import.meta.env.BASE_URL}images/${localBase(idx)}.${ext}`, remote, IMG_FAIL_SVG];
  };

  // 缩略图条：同样优先本地同源图，没有才回退远程 imgur（否则 imgur 不可达时会显示破图）
  const thumbSrcOf = (idx) => {
    const ext = LOCAL_IMAGES[localBase(idx)];
    if (ext) return `${import.meta.env.BASE_URL}images/${localBase(idx)}.${ext}`;
    return withImgurSize((imageList[idx] && imageList[idx].url) || item.image, THUMB_IMG_SIZE);
  };

  // 切换商品/版本时在渲染阶段同步重置图片状态，避免上一件商品的旧图残留（重影）
  const prevKeyRef = useRef(null);
  const itemKey = item ? `${item.id}|${item.version || ''}` : null;
  if (!item) prevKeyRef.current = null;
  if (item && prevKeyRef.current !== itemKey) {
    const prevId = prevKeyRef.current ? Number(prevKeyRef.current.split('|')[0]) : null;
    prevKeyRef.current = itemKey;
    // 恢复已保存的版本（如 广州/首尔公演、台北公演）
    const savedIdx = item.version
      ? imageList.findIndex(img => img.label === item.version)
      : -1;
    const idx = savedIdx >= 0 ? savedIdx : 0;
    if (prevId !== item.id || idx !== selectedIdx) {
      setSelectedIdx(idx);
      setDisplayName(imageList[idx].name ? imageList[idx].name : item.name);
      setImgLoaded(false);
      const chain = imageChainOf(idx);
      setImgSrc(chain[0]);
      setFallbackStep(1);
    }
  }

  const handleImgError = () => {
    // 当前版本图片失败：留在当前版本按加载链继续尝试，不强制回退第一张
    const chain = imageChainOf(selectedIdx);
    if (fallbackStep < chain.length) {
      setImgSrc(chain[fallbackStep]);
      setFallbackStep(fallbackStep + 1);
    }
  };

  const handleSelectImage = (idx) => {
    setSelectedIdx(idx);
    setImgLoaded(false);
    const chain = imageChainOf(idx);
    setImgSrc(chain[0]);
    setFallbackStep(1);
    // 版本自带标题时更新商品标题
    if (imageList[idx].name) {
      setDisplayName(imageList[idx].name);
    } else {
      setDisplayName(item.name);
    }
  };

  const itemType = item?.status;
  const productSeriesList = Array.isArray(item?.productSeries)
    ? item.productSeries
    : (item?.productSeries ? [item.productSeries] : []);

  // 新建文件夹：点「创建」按钮或按回车都会走这里
  const submitNewFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    const fid = onCreateFolder(name);
    if (!fid) return;
    onMoveToFolder(fid);
    setNewFolderName('');
    setShowFolderPicker(false);
  };
  // 仅版本模式商品在收藏时保存当前选中版本的 label（如 初版/再贩），普通图集不保存
  const selectedVersion = isVersioned ? imageList[selectedIdx]?.label : undefined;
  // 当前选中版本的收藏状态：版本级商品看 versionStatuses（各版本独立标记），普通/图集商品看整件状态
  const selectedVersionStatus = isVersioned
    ? (item?.versionStatuses?.[selectedVersion] || null)
    : item?.status;
  useEffect(() => {
    if (!item) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', handleEsc);
      document.body.classList.remove('modal-open');
    };
  }, [item, onClose]);

  if (!item) return null;

  const totalPrice = item.totalPrice || 0;
  // 购入记录按版本归类：版本级商品只展示当前版本的记录，数量/价格各自独立
  const versionRecords = isVersioned
    ? (item.priceRecords || []).filter(r => r.version === selectedVersion)
    : (item.priceRecords || []);
  const versionQuantity = versionRecords.reduce((sum, r) => sum + (r.quantity || 0), 0);
  const versionTotalPrice = versionRecords.reduce((sum, r) => sum + (r.price || 0) * (r.quantity || 0), 0);
  // 心理价与数量：版本级商品取当前版本的设置，普通商品取整件设置
  const vw = isVersioned ? (item.versionWish?.[selectedVersion] || {}) : null;
  const wishQty = isVersioned ? (vw.quantity || 1) : (item.wishQuantity || 1);
  const wishMin = isVersioned ? (vw.min || 0) : (item.wishPriceMin || 0);
  const wishMax = isVersioned ? (vw.max || 0) : (item.wishPriceMax || 0);
  const wishTotalMin = wishMin * wishQty;
  const wishTotalMax = wishMax * wishQty;
  const hasRange = wishMax > 0;
  // 衣装支持单个字符串或数组（一件商品可对应多套衣装）
  const costumeList = Array.isArray(item.costume)
    ? item.costume.filter(Boolean)
    : (item.costume ? [item.costume] : []);

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />

      <div className="absolute inset-0 overflow-hidden flex items-center justify-center sm:items-center">
        <div
          className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] max-w-3xl bg-card-bg sm:rounded-3xl rounded-none shadow-soft sm:overflow-hidden overflow-hidden flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
        {/* 固定头部：返回按钮 + 标题 */}
        <div className="flex-shrink-0 bg-accent/10 px-3 py-2 sm:px-4 sm:py-3 border-b border-accent/20 flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 text-text-secondary text-sm font-medium hover:bg-white hover:text-text-primary transition-all"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5" />
              <path d="M12 19l-7-7 7-7" />
            </svg>
            返回
          </button>
          <h3 className="hidden sm:block text-lg font-bold text-text-primary truncate">{displayName || item.name}</h3>
        </div>

        {/* 可滚动主体（手机端单屏撑满视口，内容多时才滚） */}
        <div className="flex-1 min-h-0 overflow-y-auto sm:p-6 sm:p-8 p-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-6">
            {/* 图片区：手机端与桌面同样使用大正方形图，不再压缩成 4/3 小图 */}
            <div className="w-full sm:w-2/5 flex-shrink-0">
              <div className="aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-bg-primary/30 shadow-card mx-auto w-full max-w-[320px] sm:max-w-full">
                {!imgLoaded && (
                  <div className="w-full h-full animate-pulse bg-gradient-to-b from-gray-200 via-gray-100 to-gray-200" />
                )}
                <img
                  key={`${item.id}-${selectedIdx}`}
                  src={imgSrc || withImgurSize(item.image, DETAIL_IMG_SIZE)}
                  alt={item.name}
                  className="w-full h-full object-cover"
                  style={{ display: imgLoaded ? 'block' : 'none' }}
                  onLoad={() => setImgLoaded(true)}
                  onError={handleImgError}
                />
              </div>
              {/* 版本模式：文字按钮（初版/再贩）；图集模式：缩略图切换 */}
              {imageList.length > 1 && (isVersioned ? (
                <div className="mt-3">
                  <div className="flex flex-wrap gap-2">
                    {imageList.map((img, idx) => {
                      const vs = item?.versionStatuses?.[img.label];
                      const vQty = (item.priceRecords || [])
                        .filter(r => r.version === img.label)
                        .reduce((s, r) => s + (r.quantity || 0), 0);
                      return (
                        <button
                          key={idx}
                          onClick={() => handleSelectImage(idx)}
                          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                            selectedIdx === idx
                              ? 'bg-accent-soft text-white border-accent-soft shadow-sm'
                              : 'bg-white text-text-secondary border-accent/20 hover:border-accent/50 hover:text-text-primary'
                          }`}
                        >
                          {img.label}
                          {/* 版本收藏状态：黄点=已拥有，粉点=心愿单；已拥有时再显示该版本数量 */}
                          {vs && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                vs === 'owned' ? 'bg-yellow-400' : 'bg-accent-soft'
                              }`}
                            />
                          )}
                          {vQty > 0 && (
                            <span className="font-quick tabular-nums opacity-80">×{vQty}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-text-secondary/60 mt-1.5">
                    当前：{imageList[selectedIdx].label}
                  </p>
                </div>
              ) : (
                <div className="mt-3">
                  <div className="flex flex-wrap gap-2">
                    {imageList.map((img, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleSelectImage(idx)}
                        className={`w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${
                          selectedIdx === idx
                            ? 'border-accent shadow-md'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={thumbSrcOf(idx)}
                          alt={img.label}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-center">
              {item.subtitle && (
                <p className="text-[11px] sm:text-sm text-text-secondary font-quick mb-0.5 break-words sm:mb-1">
                  {item.subtitle}
                </p>
              )}
              <h3 className="text-base sm:text-2xl font-bold text-text-primary mb-2 sm:mb-4 break-words">
                {displayName || item.name}
              </h3>

              {/* 商品信息（手机端紧凑显示，次要字段折叠） */}
              <div className="space-y-1 sm:space-y-3 text-[12px] sm:text-sm mb-3 sm:mb-6">
                <div className="flex gap-1 sm:gap-2">
                  <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">系列</span>
                  {productSeriesList.length > 0 ? (
                    <div className="flex flex-wrap gap-x-2 sm:gap-x-3 gap-y-0.5 min-w-0">
                      {productSeriesList.slice(0, 2).map(s => (
                        <button
                          key={s}
                          onClick={() => onSeriesClick(s)}
                          className="text-accent hover:underline font-medium break-words text-left text-[11px] sm:text-sm"
                          title={`查看「${s}」系列的所有商品`}
                        >
                          {s} →
                        </button>
                      ))}
                      {productSeriesList.length > 2 && (
                        <span className="text-text-secondary/60 text-[11px]">+{productSeriesList.length - 2}</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-text-primary flex-1 min-w-0 break-words">{item.series}</span>
                  )}
                </div>
                <div className="flex gap-1 sm:gap-2">
                  <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">角色</span>
                  <span className="text-text-primary flex-1 min-w-0 break-words">{formatCharacterDisplay(item.character, item.series)}</span>
                </div>
                <div className="flex gap-1 sm:gap-2">
                  <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">种类</span>
                  <span className="text-text-primary flex-1 min-w-0 break-words">{splitTypes(item.type).join('/')}</span>
                </div>
                <div className="flex gap-1 sm:gap-2">
                  <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">尺寸</span>
                  <span className="text-text-primary flex-1 min-w-0 whitespace-pre-line break-words">{item.size || '-'}</span>
                </div>
                {costumeList.length > 0 && (
                  <div className="flex gap-1 sm:gap-2">
                    <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">衣装</span>
                    <div className="flex flex-wrap gap-x-2 sm:gap-x-3 gap-y-0.5 min-w-0 flex-1">
                      {costumeList.map(c => (
                        <button
                          key={c}
                          onClick={() => onCostumeClick(c)}
                          className="text-accent hover:underline font-medium break-words text-left"
                          title={`查看衣装「${c}」的所有商品`}
                        >
                          {c} →
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {/* 价格/材质/工艺/画师/备注：手机端与桌面一致，全部展开显示 */}
                <div>
                  {item.price && (
                    <div className="flex gap-1 sm:gap-2">
                      <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">价格</span>
                      <span className="text-text-primary flex-1 min-w-0 whitespace-pre-line break-words">{item.price}</span>
                    </div>
                  )}
                  {item.material && (
                    <div className="flex gap-1 sm:gap-2">
                      <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">材质</span>
                      <span className="flex-1 min-w-0 break-words text-text-primary leading-relaxed">{item.material}</span>
                    </div>
                  )}
                  {item.craft && (
                    <div className="flex gap-1 sm:gap-2">
                      <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">工艺</span>
                      <span className="flex-1 min-w-0 break-words text-text-primary leading-relaxed">{item.craft}</span>
                    </div>
                  )}
                  {item.artist && (
                    <div className="flex gap-1 sm:gap-2">
                      <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">画师</span>
                      <span className="flex-1 min-w-0 break-words whitespace-pre-line text-text-primary leading-relaxed">{item.artist}</span>
                    </div>
                  )}
                  {item.remark && (
                    <div className="flex gap-1 sm:gap-2">
                      <span className="w-12 sm:w-16 text-text-secondary flex-shrink-0">备注</span>
                      <span className="text-text-primary leading-relaxed">{item.remark}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 操作按钮：手机端紧凑 */}
              <div className="flex gap-2 sm:gap-3 mb-3 sm:mb-6">
                <button
                  onClick={() => onToggleStatus(item.id, 'owned', selectedVersion)}
                  className={`inline-flex flex-1 sm:flex-none items-center justify-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 sm:py-2 rounded-full text-[12px] sm:text-sm font-medium text-white transition-all leading-none ${
                    selectedVersionStatus === 'owned'
                      ? 'bg-yellow-500 shadow-md ring-2 ring-yellow-300'
                      : 'bg-yellow-400 hover:bg-yellow-500'
                  }`}
                >
                  <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2l2.9 6.26L21.5 9.27l-5 4.87L17.9 21 12 17.77 6.1 21l1.4-6.86-5-4.87 6.6-1.01L12 2z" />
                  </svg>
                  已拥有
                </button>
                <button
                  onClick={() => onToggleStatus(item.id, 'wish', selectedVersion)}
                  className={`inline-flex flex-1 sm:flex-none items-center justify-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 sm:py-2 rounded-full text-[12px] sm:text-sm font-medium text-white transition-all leading-none ${
                    selectedVersionStatus === 'wish'
                      ? 'bg-accent-soft-hover shadow-md ring-2 ring-accent/30'
                      : 'bg-accent-soft hover:bg-accent-soft-hover'
                  }`}
                >
                  <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                  心愿单
                </button>
              </div>

              {/* 文件夹选择 */}
              {itemType && (
                <div className="bg-bg-primary/50 rounded-2xl p-4 mb-6">
                  <p className="text-sm font-semibold text-text-primary mb-2 flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                    </svg>
                    {itemType === 'owned' ? '收藏文件夹' : '愿望文件夹'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => onMoveToFolder(null)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                        !itemFolderId
                          ? 'bg-accent-soft text-white shadow-sm'
                          : 'bg-white text-text-secondary border border-accent/20 hover:bg-accent/5'
                      }`}
                    >
                      未分类
                    </button>
                    {folders.map(f => (
                      <button
                        key={f.id}
                        onClick={() => onMoveToFolder(f.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all max-w-full truncate ${
                          itemFolderId === f.id
                            ? 'bg-accent-soft text-white shadow-sm'
                            : 'bg-white text-text-secondary border border-accent/20 hover:bg-accent/5'
                        }`}
                      >
                        {f.name}
                      </button>
                    ))}
                    <button
                      onClick={() => setShowFolderPicker(!showFolderPicker)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium bg-white text-accent border border-dashed border-accent/30 hover:bg-accent/5 transition-all"
                    >
                      + 新建
                    </button>
                  </div>

                  {showFolderPicker && (
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <input
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') submitNewFolder();
                          if (e.key === 'Escape') { setShowFolderPicker(false); setNewFolderName(''); }
                        }}
                        placeholder="文件夹名..."
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-accent/30 bg-white text-text-primary text-sm
                                   focus:outline-none focus:border-accent"
                        autoFocus
                      />
                      <button
                        onClick={submitNewFolder}
                        disabled={!newFolderName.trim()}
                        className="px-3 py-1.5 rounded-lg bg-accent-soft text-white text-xs font-medium
                                   hover:bg-accent-soft-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        创建
                      </button>
                      <button
                        onClick={() => { setShowFolderPicker(false); setNewFolderName(''); }}
                        className="text-xs text-text-secondary hover:text-text-primary"
                      >
                        取消
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedVersionStatus === 'owned' && (
                <div className="bg-yellow-50/50 rounded-2xl p-4 mb-6 border border-yellow-100">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-semibold text-yellow-700">
                      购入记录{isVersioned ? `（${selectedVersion}）` : ''}
                    </p>
                    <button
                      onClick={() => onAddPriceRecord(item.id, selectedVersion)}
                      className="flex items-center gap-1 px-3 py-1 rounded-full bg-yellow-200 text-yellow-700 text-xs font-medium hover:bg-yellow-300 transition-colors"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                      </svg>
                      添加记录
                    </button>
                  </div>
                  <div className="space-y-2">
                    {versionRecords.map((record, idx) => (
                      <div key={record.id} className="flex items-center gap-2 p-2 rounded-xl bg-white/80">
                        <span className="text-xs text-text-secondary font-quick w-5 text-center flex-shrink-0">
                          {idx + 1}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-text-secondary">¥</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={record.price || ''}
                            onChange={(e) => onUpdatePriceRecord(item.id, record.id, 'price', e.target.value)}
                            placeholder="0.00"
                            className="w-20 px-2 py-1 rounded-lg border border-yellow-200 bg-white text-text-primary text-base focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-transparent font-quick"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onUpdatePriceRecord(item.id, record.id, 'quantity', Math.max(0, (record.quantity || 1) - 1))}
                            className="w-6 h-6 flex items-center justify-center rounded-full bg-white text-yellow-600 text-sm border border-yellow-200 hover:bg-yellow-100 transition-colors"
                          >
                            −
                          </button>
                          <span className="font-quick font-bold text-yellow-700 min-w-[20px] text-center text-sm">
                            {record.quantity || 1}
                          </span>
                          <button
                            onClick={() => onUpdatePriceRecord(item.id, record.id, 'quantity', (record.quantity || 1) + 1)}
                            className="w-6 h-6 flex items-center justify-center rounded-full bg-white text-yellow-600 text-sm border border-yellow-200 hover:bg-yellow-100 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-xs font-quick text-yellow-600 font-medium ml-auto">
                          ¥{((record.price || 0) * (record.quantity || 0)).toFixed(2)}
                        </span>
                        <button
                          onClick={() => onRemovePriceRecord(item.id, record.id)}
                          className="w-6 h-6 flex items-center justify-center rounded-full text-red-400 hover:bg-red-50 hover:text-red-500 transition-colors flex-shrink-0"
                          title="删除此记录"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 pt-3 mt-3 border-t border-yellow-200/60">
                    <span className="text-sm text-text-secondary">
                      {isVersioned ? '本版本总价' : '总价'}
                    </span>
                    <span className="font-quick font-bold text-lg text-yellow-700">
                      ¥ {versionTotalPrice.toFixed(2)}
                    </span>
                    <span className="text-xs text-yellow-400 ml-auto">
                      共 {versionQuantity} 件
                    </span>
                  </div>
                  {isVersioned && (
                    <p className="text-[11px] text-yellow-600/70 mt-2">
                      全部版本合计 ¥ {totalPrice.toFixed(2)} · 共 {item.quantity || 0} 件
                    </p>
                  )}
                </div>
              )}

              {selectedVersionStatus === 'wish' && (
                <div className="bg-accent-soft/10 rounded-2xl p-4 mb-6 border border-accent-soft/40">
                  <p className="text-sm font-semibold text-accent mb-1">心理价格范围</p>
                  <p className="text-xs text-accent/60 mb-3 leading-relaxed">
                    {isVersioned
                      ? `当前版本：${selectedVersion}。心理价与数量按版本独立保存。`
                      : '设置你愿意接受的买入价格区间。只填最低价 = 心理单价；填区间 = 最低到最高均可接受。'}
                  </p>
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <label className="text-sm text-text-secondary w-16 flex-shrink-0">最低价</label>
                      <div className="flex-1 flex items-center gap-2">
                        <span className="text-text-secondary">¥</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={wishMin || ''}
                          onChange={(e) => onSetWishPriceMin(item.id, e.target.value, selectedVersion)}
                          placeholder="0.00"
                          className="flex-1 px-3 py-1.5 rounded-lg border border-accent-soft/60 bg-white text-text-primary text-base focus:outline-none focus:ring-2 focus:ring-accent-soft focus:border-transparent font-quick"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="text-sm text-text-secondary w-16 flex-shrink-0">最高价</label>
                      <div className="flex-1 flex items-center gap-2">
                        <span className="text-text-secondary">¥</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={wishMax || ''}
                          onChange={(e) => onSetWishPriceMax(item.id, e.target.value, selectedVersion)}
                          placeholder="0.00"
                          className="flex-1 px-3 py-1.5 rounded-lg border border-accent-soft/60 bg-white text-text-primary text-base focus:outline-none focus:ring-2 focus:ring-accent-soft focus:border-transparent font-quick"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="text-sm text-text-secondary w-16 flex-shrink-0">数量</label>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onDecreaseWishQty(item.id, selectedVersion)}
                          className="w-7 h-7 flex items-center justify-center rounded-full bg-white text-accent font-bold border border-accent-soft/60 hover:bg-accent-soft/25 transition-colors"
                        >
                          −
                        </button>
                        <span className="font-quick font-bold text-accent min-w-[32px] text-center">
                          {wishQty}
                        </span>
                        <button
                          onClick={() => onIncreaseWishQty(item.id, selectedVersion)}
                          className="w-7 h-7 flex items-center justify-center rounded-full bg-white text-accent font-bold border border-accent-soft/60 hover:bg-accent-soft/25 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 pt-2 border-t border-accent-soft/40">
                      <span className="text-sm text-text-secondary w-16 flex-shrink-0">总价</span>
                      <span className="font-quick font-bold text-lg text-accent">
                        ¥ {wishTotalMin.toFixed(2)}
                        {hasRange && <span className="text-base font-normal"> ~ ¥ {wishTotalMax.toFixed(2)}</span>}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

export default ItemModal;
