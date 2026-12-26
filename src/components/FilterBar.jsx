import { useEffect, useRef, useState } from 'react';
import { SHAPE_OPTIONS, COASTER_SHAPE_OPTIONS } from '../utils/itemShape';
import { TYPE_GROUPS, getGroup } from '../utils/itemType';
import {
  SERIES_LIST,
  SERIES_LABELS,
  getCharactersBySeries,
} from '../data/characters';
import { getCharacterImage, isPreCroppedAvatar, preloadCharacterImages } from '../data/characterImages';

// 圆形角色头像：远程图加载失败时回落到首字占位
// 「全部」「其他」不是真实角色，不显示占位圆形
const CharacterAvatar = ({ name, sizeClass = 'w-6 h-6' }) => {
  if (name === '全部' || name === '其他') return null;
  const src = getCharacterImage(name);
  const initial = name ? name.slice(0, 1) : '?';
  return (
    <span className={`relative ${sizeClass} flex-shrink-0 rounded-full overflow-hidden bg-accent/10`}>
      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-accent">
        {initial}
      </span>
      {src && (
        <img
          src={src}
          alt=""
          decoding="async"
          className={`absolute inset-0 w-full h-full object-cover object-top ${isPreCroppedAvatar(src) ? '' : 'scale-[2.9] origin-top'}`}
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      )}
    </span>
  );
};

const selectClass = `
  appearance-none px-3 py-2 pr-8 rounded-lg
  bg-card-bg border border-accent/20
  text-text-primary text-sm font-medium
  cursor-pointer transition-all duration-300
  hover:border-accent/40 hover:shadow-soft
  focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
  bg-no-repeat bg-right-3
`;

const wrapperClass = "relative";

// 系列下拉：平铺所有系列
const SeriesSelect = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const label = SERIES_LABELS[value] || value;

  const pick = (v) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <div className={wrapperClass} ref={ref}>
      <label className="block text-[11px] text-text-secondary mb-1 ml-1">系列</label>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={selectClass + " w-full text-left relative"}
      >
        <span className="block truncate">{label}</span>
        <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-accent text-sm">
          ▾
        </span>
      </button>

      {open && (
        <div className="absolute z-30 left-0 mt-1 w-max min-w-full max-w-[280px] max-h-72 overflow-y-auto rounded-xl bg-card-bg border border-accent/20 shadow-soft py-1">
          {SERIES_LIST.map(opt => (
            <button
              key={opt}
              type="button"
              onClick={() => pick(opt)}
              className={`w-full text-left px-4 py-2 text-sm transition-colors ${
                opt === value
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-text-primary hover:bg-accent/5'
              }`}
            >
              {SERIES_LABELS[opt] || opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// 角色下拉：带圆形头像
const CharacterSelect = ({ value, options, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const optionsKey = options.join('|');

  // 选项变化（如切换系列）时立即预加载头像，展开下拉即可直接命中缓存
  useEffect(() => {
    preloadCharacterImages(optionsKey.split('|'));
  }, [optionsKey]);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const pick = (v) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <div className={wrapperClass} ref={ref}>
      <label className="block text-[11px] text-text-secondary mb-1 ml-1">角色</label>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={selectClass + " w-full text-left relative"}
      >
        <span className="flex items-center gap-2 min-w-0">
          <CharacterAvatar name={value} sizeClass="w-6 h-6" />
          <span className="block truncate">{value}</span>
        </span>
        <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-accent text-sm">
          ▾
        </span>
      </button>

      {open && (
        <div className="absolute z-30 left-0 mt-1 w-max min-w-full max-w-[240px] max-h-72 overflow-y-auto rounded-xl bg-card-bg border border-accent/20 shadow-soft py-1">
          {options.map(opt => (
            <button
              key={opt}
              type="button"
              onClick={() => pick(opt)}
              className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 transition-colors ${
                opt === value
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-text-primary hover:bg-accent/5'
              }`}
            >
              <CharacterAvatar name={opt} sizeClass="w-8 h-8" />
              <span className="truncate">{opt}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const FilterBar = ({
  filterSeries,
  filterChar,
  filterType,
  filterTypeGroup,
  filterCharCount,
  filterShape,
  filterRinaForm,
  filterProportion,
  onSeriesChange,
  onCharChange,
  onTypeChange,
  onTypeGroupChange,
  onCharCountChange,
  onShapeChange,
  onRinaFormChange,
  onProportionChange,
  onReset,
}) => {
  const CHAR_COUNT_OPTIONS = [
    { value: '全部', label: '全部' },
    { value: '单人', label: '单人' },
    { value: '多人', label: '多人' },
    { value: '其他(不含角色)', label: '其他(不含角色)' },
  ];
  // 一级分类的二级菜单：点 chip 就地展开，选中后收起，主面板始终只占一行
  const [openGroup, setOpenGroup] = useState('');
  const panelRef = useRef(null);
  useEffect(() => {
    if (!openGroup) return;
    const onDocMouseDown = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpenGroup('');
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [openGroup]);
  // 仅当角色筛选选中「天王寺璃奈」时才显示形态下拉（板璃=璃奈板遮脸 / 露脸璃）
  const rinaSelected = filterChar === '天王寺璃奈';
  const RINA_FORM_OPTIONS = [
    { value: '全部', label: '全部' },
    { value: 'board', label: '板璃' },
    { value: 'face', label: '露脸璃' },
  ];

  // 比例筛选常驻：玩偶类、或商品名/副标题含「Q版」自动归 Q版，其余为正比（App.jsx 中判定）
  const PROPORTION_OPTIONS = [
    { value: '全部', label: '全部' },
    { value: 'normal', label: '正比' },
    { value: 'chibi', label: 'Q版' },
  ];

  // 切换一级分类：清空二级与形状，避免残留条件
  const handleGroupChange = (key) => {
    if (key !== filterTypeGroup) {
      if (filterType !== '全部') onTypeChange('全部');
      if (filterShape !== '全部') onShapeChange('全部');
    }
    onTypeGroupChange(key);
  };
  // 点一级 chip：无二级（或只有一个）直接生效；有二级则展开就地菜单
  const handleChipClick = (key, hasSub) => {
    if (!hasSub) {
      handleGroupChange(key);
      setOpenGroup('');
      return;
    }
    if (key !== filterTypeGroup) handleGroupChange(key);
    setOpenGroup(prev => (prev === key ? '' : key));
  };
  // 选二级：徽章类先选二级分类（金属徽章/亚克力徽章等），再选形状
  const pickSub = (grp, value, isShape = false) => {
    if (isShape) {
      onShapeChange(value);
    } else {
      if (value !== '杯垫' && !grp.shapeSub && filterShape !== '全部') onShapeChange('全部');
      onTypeChange(value);
    }
    setOpenGroup('');
  };
  // chip 上的二级提示（如「摆件 · 立牌」「徽章 · 金属徽章 · 方形」）
  const subLabelOf = (key, isActive) => {
    if (!isActive) return '';
    const grp = getGroup(key);
    if (!grp) return '';
    if (grp.shapeSub) {
      const shapeLabel = filterShape === '全部' ? '' : (SHAPE_OPTIONS.find(o => o.value === filterShape)?.label || '');
      return [filterType === '全部' ? '' : filterType, shapeLabel].filter(Boolean).join(' · ');
    }
    return filterType === '全部' ? '' : filterType;
  };
  // 切走天王寺璃奈时自动把形态重置为「全部」，避免残留条件
  const handleCharChange = (v) => {
    if (v !== '天王寺璃奈' && filterRinaForm !== '全部') onRinaFormChange('全部');
    onCharChange(v);
  };
  // 系列筛选仅用 SERIES_LIST，不再有组合概念
  const availableCharacters = ['全部', ...getCharactersBySeries(filterSeries)];
  if (!availableCharacters.includes('其他')) {
    availableCharacters.push('其他');
  }

  const chevronClass = "absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-accent text-sm";

  const renderSelect = (label, value, onChange, options, widthClass = "") => (
    <div className={wrapperClass}>
      <label className="block text-[11px] text-text-secondary mb-1 ml-1">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectClass + " w-full " + widthClass}
      >
        {options.map(opt => {
          const val = typeof opt === 'string' ? opt : opt.value;
          const lbl = typeof opt === 'string' ? opt : opt.label;
          return <option key={val} value={val}>{lbl}</option>;
        })}
      </select>
      <span className={chevronClass}>▾</span>
    </div>
  );

  // 属性区列数：系列/角色/比例/角色数，璃奈形态按需出现时多一列
  const attrColsClass = rinaSelected ? 'grid-cols-2 lg:grid-cols-5' : 'grid-cols-2 lg:grid-cols-4';
  const groupChips = [{ key: '全部', label: '全部' }, ...TYPE_GROUPS];

  return (
    <div className="bg-card-bg rounded-2xl shadow-card p-3 mb-3" ref={panelRef}>
      {/* 一级分类：点带二级的 chip 直接在下方展开二级菜单 */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {groupChips.map(g => {
          const grp = getGroup(g.key);
          const hasSub = !!grp && (!!grp.shapeSub || grp.types.length > 1);
          const active = g.key === filterTypeGroup;
          const sub = subLabelOf(g.key, active);
          return (
            <button
              key={g.key}
              type="button"
              onClick={() => handleChipClick(g.key, hasSub)}
              className={`shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all duration-300 ${
                active
                  ? 'bg-accent-soft text-white shadow-sm'
                  : 'bg-accent/5 text-text-primary hover:bg-accent/10'
              }`}
            >
              {g.label}{sub && ` · ${sub}`}
              {hasSub && (
                <svg
                  className={`w-3 h-3 transition-transform duration-300 ${openGroup === g.key ? 'rotate-180' : ''}`}
                  fill="none" stroke="currentColor" viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              )}
            </button>
          );
        })}
      </div>

      {/* 二级菜单：就地展开，不占常驻高度 */}
      {openGroup && (() => {
        const grp = getGroup(openGroup);
        if (!grp) return null;
        // 徽章类：第一行选二级分类（含金属徽章/亚克力徽章），第二行选形状
        const typeOpts = [{ value: '全部', label: '全部' }, ...grp.types.map(t => ({ value: t, label: t }))];
        const opts = typeOpts;
        const current = filterType;
        const showShapeRow = grp.shapeSub || (!grp.shapeSub && openGroup === 'home' && filterType === '杯垫');
        const shapeOpts = grp.shapeSub ? SHAPE_OPTIONS : COASTER_SHAPE_OPTIONS;
        const shapeCurrent = filterShape;
        return (
          <div className="mt-2 p-2 rounded-xl bg-bg-primary/60 border border-accent/10">
            <div className="flex flex-wrap gap-1.5">
              {opts.map(o => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => pickSub(grp, o.value)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    o.value === current
                      ? 'bg-accent text-white'
                      : 'bg-card-bg text-text-primary hover:bg-accent/10'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {showShapeRow && (
              <div className="mt-2 pt-2 border-t border-accent/10">
                <div className="flex flex-wrap gap-1.5">
                  {shapeOpts.map(o => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => pickSub(grp, o.value, true)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        o.value === shapeCurrent
                          ? 'bg-accent text-white'
                          : 'bg-card-bg text-text-primary hover:bg-accent/10'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 属性条件常驻：系列 / 角色 / 比例 / 角色数 */}
      <div className="flex flex-col lg:flex-row gap-2 items-stretch lg:items-end mt-2 pt-2 border-t border-accent/10">
        <div className={`grid gap-2 flex-1 ${attrColsClass}`}>
          <SeriesSelect value={filterSeries} onChange={onSeriesChange} />
          <CharacterSelect value={filterChar} options={availableCharacters} onChange={handleCharChange} />
          {renderSelect('比例', filterProportion, onProportionChange, PROPORTION_OPTIONS)}
          {rinaSelected && renderSelect('璃奈形态', filterRinaForm, onRinaFormChange, RINA_FORM_OPTIONS)}
          {renderSelect('角色数', filterCharCount, onCharCountChange, CHAR_COUNT_OPTIONS)}
        </div>
        <button
          onClick={onReset}
          className="flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs sm:text-sm text-accent
                     hover:bg-accent/10 transition-colors group self-end lg:self-auto"
        >
          <svg className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          重置
        </button>
      </div>
    </div>
  );
};

export default FilterBar;
