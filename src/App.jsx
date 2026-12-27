import { useState, useMemo, useEffect, useCallback, useDeferredValue } from 'react';
import { renderShareImageToCanvas, downloadCanvasAsPng } from './utils/exportImage';
import { useCollection } from './hooks/useCollection';
import { useVersionCheck } from './hooks/useVersionCheck';
import { useFolders } from './hooks/useFolders';
import { getCharactersBySeries, ALL_CHARACTERS, SERIES_LIST, isCharacterless, countRealCharacters, OTHER_SERIES_CHARACTERS } from './data/characters';
import { splitTypes, TYPES } from './data/items';
import { getItemShape } from './utils/itemShape';
import { getGroup, getGroupKeyOfType, isItemInGroup, isShapeScope } from './utils/itemType';
import { getCostumeList } from './utils/itemCostume';
import Header from './components/Header';
import StatsBar from './components/StatsBar';
import FilterBar from './components/FilterBar';
import CardGrid from './components/CardGrid';
import ItemModal from './components/ItemModal';
import SearchBar from './components/SearchBar';
import CollectionProgress from './components/CollectionProgress';
import FolderBar from './components/FolderBar';
import SyncModal from './components/SyncModal';

// 日文汉字/繁体异体字 → 简体，避免「地元愛」搜不到「地元爱」
const CHAR_FOLD = {
  愛: '爱', 澤: '泽', 島: '岛', 園: '园', 邊: '边', 黒: '黑', 塚: '冢',
  瀬: '濑', 龍: '龙', 繪: '绘', 藝: '艺', 點: '点', 學: '学', 樂: '乐',
  實: '实', 寫: '写', 優: '优', 綺: '绮', 爾: '尔', 鋪: '铺',
};
// 标准化：去掉括号、书名号、空格等符号，并折叠异体字，用于模糊匹配
const normalize = (s) => String(s || '')
  .replace(/[\(\)（）\（\）\[\]【】〈〉《》\s\-·\.]+/g, '')
  .replace(/[愛澤島園邊黒塚瀬龍繪藝點學樂實寫優綺爾鋪]/g, (c) => CHAR_FOLD[c] || c)
  .toLowerCase();

// 角色名表（按长度降序，优先匹配长名字避免子串误判）
const NORMALIZED_CHARS = ALL_CHARACTERS.map(normalize).filter(Boolean).sort((a, b) => b.length - a.length);

// 种类名表（排除"全部"，按长度降序）
const NORMALIZED_TYPES = TYPES.filter(t => t !== '全部').map(normalize).filter(Boolean).sort((a, b) => b.length - a.length);

// 从搜索词中提取角色名和种类名（支持无空格连续输入，如"格言贴纸"、"星宫莓亚克力挂件"），
// 返回 { chars: 角色名列表, types: 种类名列表, rest: 剩余关键词 }
const extractSearchParts = (kw) => {
  let rest = normalize(kw);
  const chars = [];
  for (const cn of NORMALIZED_CHARS) {
    if (rest.includes(cn)) {
      chars.push(cn);
      rest = rest.replace(cn, '');
    }
  }
  const types = [];
  for (const tn of NORMALIZED_TYPES) {
    if (rest.includes(tn)) {
      types.push(tn);
      // 用空格替换而不是直接删掉，避免「玩偶收纳包」被拆成「玩偶包」这种粘连词
      rest = rest.replace(tn, ' ');
    }
  }
  return { chars, types, rest: rest.trim() };
};

// 宽松匹配：关键词的字允许被字段中的其他字隔开，
// 例如「仆光特典亚克力板」可以命中「仆光手办特典亚克力板」、「AS大挂」命中「AS大号亚克力挂件」
// 命中跨度限制在关键词长度 2 倍（至少放宽 5 个字）内，避免中文长词匹配过于松散
const isFuzzyInField = (kw, field) => {
  if (!field) return false;
  let pos = 0;
  let first = -1;
  for (const ch of kw) {
    const found = field.indexOf(ch, pos);
    if (found === -1) return false;
    if (first === -1) first = found;
    pos = found + 1;
  }
  return pos - first <= Math.max(kw.length * 2, kw.length + 5);
};

// 剩余关键词按「英文/数字段」与「中文段」拆词后逐词匹配（AND），
// 严格模式要求连续包含；宽松模式下 2 字以上的中文词允许字间插字
const matchRestKeyword = (idx, rest, fuzzy) => {
  const tokens = rest.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g);
  if (!tokens) return true;
  return tokens.every((t) =>
    fuzzy && t.length >= 2 && /[\u4e00-\u9fff]/.test(t)
      ? idx.fields.some((f) => isFuzzyInField(t, f))
      : idx.text.includes(t)
  );
};

function App() {
  const { items, setStatus, toggleStatus, addPriceRecord, removePriceRecord, updatePriceRecord, increaseWishQuantity, decreaseWishQuantity, setWishPriceMin, setWishPriceMax, ownedCount, ownedItems, ownedTotalQuantity, ownedTotalPrice, wishCount, wishItems, wishTotalQuantity, wishTotalPriceMin, wishTotalPriceMax, totalCount } = useCollection();
  const [activeTab, setActiveTab] = useState('collection');
  const [selectedItem, setSelectedItem] = useState(null);
  const [exportingImage, setExportingImage] = useState(false);
  const { hasUpdate, dismiss: dismissUpdate } = useVersionCheck();
  const { folders, createFolder, renameFolder, deleteFolder, addItemToFolder, removeItemFromFolder, getItemFolderId } = useFolders();
  const [activeFolder, setActiveFolder] = useState(null); // null=全部, '__uncategorized__'=未分类, folderId=指定文件夹

  const getInitialFilter = (param, defaultValue) => {
    const params = new URLSearchParams(window.location.search);
    return params.get(param) || defaultValue;
  };

  const [filterSeries, setFilterSeries] = useState(() => getInitialFilter('series', '全部'));
  const [filterChar, setFilterChar] = useState(() => getInitialFilter('character', '全部'));
  const [filterType, setFilterType] = useState(() => getInitialFilter('type', '全部'));
  // 一级分类（收藏大类）；URL 只有 type 时按二级反查一级，保证分享链接能高亮
  const [filterTypeGroup, setFilterTypeGroup] = useState(() => {
    const g = getInitialFilter('group', '');
    if (g) return getGroup(g) ? g : '全部';
    const t = getInitialFilter('type', '全部');
    return t !== '全部' ? (getGroupKeyOfType(t) || '全部') : '全部';
  });
  const [filterStatus, setFilterStatus] = useState(() => getInitialFilter('status', '全部'));
  const [filterCharCount, setFilterCharCount] = useState(() => getInitialFilter('charcount', '全部'));
  const [filterShape, setFilterShape] = useState(() => getInitialFilter('shape', '全部'));
  // 天王寺璃奈形态：board=板璃（璃奈板遮脸）、face=露脸璃；仅在角色选中天王寺璃奈时可筛
  const [filterRinaForm, setFilterRinaForm] = useState(() => getInitialFilter('rinaform', '全部'));
  // 比例：normal=正比、chibi=Q版；玩偶类或商品名/副标题含「Q版」自动归为 Q版，其余为正比
  const [filterProportion, setFilterProportion] = useState(() => getInitialFilter('prop', '全部'));
  // 商品系列（从商品名自动识别，详情页点击系列跳转筛选）
  const [filterProductSeries, setFilterProductSeries] = useState(() => getInitialFilter('productseries', ''));
  // 衣装筛选：详情页点击衣装名跳转，只显示同一衣装的商品
  const [filterCostume, setFilterCostume] = useState(() => getInitialFilter('costume', ''));
  const [filterOpen, setFilterOpen] = useState(false); // 筛选面板展开/收起
  const [quickMarkMode, setQuickMarkMode] = useState(false); // 快速标记模式：点卡片直接切换已拥有/心愿/无
  const [showSync, setShowSync] = useState(false); // 同步收藏数据弹窗
  const [searchInput, setSearchInput] = useState(() => getInitialFilter('search', ''));
  // 延迟过滤：输入即时响应，过滤/重渲染在低优先级执行，缓解移动端搜索卡顿
  const searchKeyword = useDeferredValue(searchInput);
  const [showBackTop, setShowBackTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    // 系列 → 角色候选联动
    const availableChars = getCharactersBySeries(filterSeries);
    // 角色=其他是虚拟选项，始终合法；其余必须是所选系列下真实存在的角色
    if (filterChar !== '全部' && filterChar !== '其他' && !availableChars.includes(filterChar)) {
      setFilterChar('全部');
    }
    // 旧 URL 带入非法系列值时自动回退为"全部"
    if (!SERIES_LIST.includes(filterSeries)) {
      setFilterSeries('全部');
    }
    // 单向联动：角色下拉选「其他」时，角色数自动同步为「其他(不含角色)」
    // —— 注意：这是单向同步；反向（手动先选角色数=其他(不含角色)）不会强改角色筛选，
    //    因为用户需要保留角色=具体角色名 AND 角色数=其他(不含角色) 的叠加能力。
    if (filterChar === '其他' && filterCharCount !== '其他(不含角色)') {
      setFilterCharCount('其他(不含角色)');
    }
    // 吉祥物（其他系列角色如 天使熊/Meruli）不参与角色数分类 → 角色数默认回落到"全部"
    if (OTHER_SERIES_CHARACTERS.has(filterChar) && filterCharCount !== '全部') {
      setFilterCharCount('全部');
    }
  }, [filterSeries, filterChar, filterCharCount]);

  // 预计算搜索索引：每件商品的标准化搜索文本只算一次，避免每次按键对全部商品跑正则
  const searchIndex = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const fields = [
        it.name, it.type, it.subtitle, it.craft, it.material, it.artist,
        ...getCostumeList(it.costume),
        it.characterRomaji, it.characterAlias, it.characterPinyin,
        it.series, ...(Array.isArray(it.productSeries) ? it.productSeries : (it.productSeries ? [it.productSeries] : [])),
      ];
      map.set(it.id, {
        char: normalize(it.character),
        type: normalize(it.type),
        text: normalize(fields.join(' ')),
        // 宽松匹配按单字段比较，避免跨字段拼出的松散命中
        fields: fields.map(normalize).filter(Boolean),
      });
    }
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    // 解析搜索词（仅当关键词变化时执行一次，提取角色名与种类名）
    const parsedKw = searchKeyword ? extractSearchParts(searchKeyword) : null;

    const pick = (fuzzy) => items.filter(item => {
      // 系列筛选：选「全部」不过滤；否则按商品归属的 series 字段匹配
      const matchSeries = filterSeries === '全部'
        ? true
        : item.series.includes(filterSeries);
      // 角色筛选：选「其他」= 商品不含任何真实角色（全是系列名/其他/空）
      const matchChar = filterChar === '全部'
        ? true
        : filterChar === '其他'
          ? isCharacterless(item.character)
          : item.character.includes(filterChar);
      const matchType = filterType === '全部' || splitTypes(item.type).includes(filterType);
      // 一级分类：把大类展开成二级集合后取交集（type 多值商品会命中多个大类）
      const matchTypeGroup = isItemInGroup(item.type, filterTypeGroup);
      // 系列筛选：按 productSeries 的单个值精确匹配，避免「15周年Fes」误命中「15周年Fes东京巨蛋加演」
      const productSeriesList = Array.isArray(item.productSeries)
        ? item.productSeries
        : String(item.productSeries || '').split(/[,，、]/);
      const matchProductSeries = !filterProductSeries
        || productSeriesList.some(s => String(s).trim() === filterProductSeries);
      // 状态筛选：普通商品看整件状态；多版本商品任一版本符合即保留
      // （这样一版已拥有、另一版心愿时，两个清单都能看到它）
      const matchStatus = filterStatus === '全部'
        || item.status === filterStatus
        || (Array.isArray(item.images) && Object.values(item.versionStatuses || {}).includes(filterStatus));

      // 角色数量筛选
      // - 单人 / 多人：按"偶像角色数"归类（吉祥物如 天使熊/Meruli 不计入人数），
      //   但 character 里显式写了 "其他" 的商品仍优先归到「其他(不含角色)」
      // - 其他(不含角色)：character 含"其他"字样，或没有任何偶像角色（纯吉祥物/系列名/空）
      const hasOtherLiteral = String(item.character || '').includes('其他');
      const realCount = countRealCharacters(item.character);
      const matchCharCount = filterCharCount === '全部' ||
        (filterCharCount === '单人' && !hasOtherLiteral && realCount === 1) ||
        (filterCharCount === '多人' && !hasOtherLiteral && realCount >= 2) ||
        (filterCharCount === '其他(不含角色)' && (hasOtherLiteral || realCount === 0));

      // 关键词匹配：提取出的角色名必须都在商品角色中、种类名必须在商品种类中，剩余关键词匹配预计算的搜索文本
      const matchSearch = !searchKeyword || !parsedKw || (() => {
        const { chars, types, rest } = parsedKw;
        const idx = searchIndex.get(item.id);
        if (!chars.every(cn => idx.char.includes(cn))) return false;
        // 种类词不强制等于商品的 type：搜索词里出现的种类词可能只是商品名的一部分
        // （如「玩偶收纳包」命中名含「收纳」但 type 为「挂件/包袋」的商品）
        if (!types.every(tn => idx.type.includes(tn) || idx.text.includes(tn))) return false;
        if (!rest) return true;
        return matchRestKeyword(idx, rest, fuzzy);
      })();

      // 文件夹过滤
      const folderType = activeTab === 'owned' ? 'owned' : activeTab === 'wishlist' ? 'wish' : null;
      let matchFolder = true;
      if (folderType && activeFolder !== null) {
        const fid = getItemFolderId(folderType, item.id);
        if (activeFolder === '__uncategorized__') {
          matchFolder = !fid;
        } else {
          matchFolder = fid === activeFolder;
        }
      }

      // 形状筛选：仅对徽章类（徽章/吧唧）与杯垫类商品生效。
      // 当种类筛选未显式选这些类型时（filterType === '全部' 或选了其他类型），
      // 形状下拉被隐藏，此时形状筛选视为「全部」，不过滤。
      // 形状判定与应用到收集进度的口径统一在 utils/itemShape.js
      // 形状筛选：仅对徽章收藏（一级）与杯垫（二级）生效。
      // 徽章收藏时形状就是它的二级分类；杯垫则是选中后额外出现的形状条件。
      const hasShapeType = isShapeScope(filterTypeGroup, filterType);
      const matchShape = !hasShapeType || filterShape === '全部'
        ? true
        : getItemShape(item) === filterShape;

      // 璃奈形态筛选：仅当角色筛选选中「天王寺璃奈」时生效。
      // 商品可写 rinaForm: 'board'（板璃）；不写默认 'face'（露脸璃，绝大多数商品露脸）。
      const rinaSelected = filterChar === '天王寺璃奈';
      const matchRinaForm = !rinaSelected || filterRinaForm === '全部'
        ? true
        : (item.rinaForm || 'face') === filterRinaForm;

      // 正比/Q版：名称或副标题含「Q版」（含全角Ｑ、Q 与版之间有空格）即归为 Q版；
      // 玩偶类（毛绒玩偶、坐姿玩偶等）本身是 Q 版造型，自动归为 Q版
      const isPlush = splitTypes(item.type).includes('玩偶') || /玩偶/.test(item.name);
      const isChibi = isPlush || /[QＱ]\s*版/i.test(`${item.name} ${item.subtitle || ''}`);
      const matchProportion = filterProportion === '全部'
        ? true
        : (isChibi ? 'chibi' : 'normal') === filterProportion;

      // 衣装筛选：详情页点击「衣装」跳转过来，按衣装名匹配（「，」分隔的多套衣装各算一套）
      const matchCostume = !filterCostume || getCostumeList(item.costume)
        .some(c => normalize(c) === normalize(filterCostume));

      return matchSeries && matchChar && matchType && matchTypeGroup && matchProductSeries && matchStatus && matchCharCount && matchShape && matchRinaForm && matchProportion && matchCostume && matchSearch && matchFolder;
    });

    const strict = pick(false);
    if (strict.length || !searchKeyword.trim()) return strict;
    // 严格匹配无结果时退化为宽松匹配（关键词中间允许插字）
    const fuzzy = pick(true);
    return fuzzy.length ? fuzzy : strict;
  }, [items, searchIndex, filterSeries, filterChar, filterType, filterTypeGroup, filterProductSeries, filterStatus, filterCharCount, filterShape, filterRinaForm, filterProportion, filterCostume, searchKeyword, activeTab, activeFolder, getItemFolderId]);

  // 收藏/心愿页：多版本商品按版本拆成多条显示，
  // 这样两个版本都标记时能各占一张卡片，数量/价格也各自独立
  const displayItems = useMemo(() => {
    if (filterStatus !== 'owned' && filterStatus !== 'wish') return filteredItems;
    return filteredItems.flatMap(item => {
      const versions = Array.isArray(item.images) ? item.images.filter(v => v && v.label) : [];
      if (versions.length < 2) return [item];
      const marked = versions.filter(v => item.versionStatuses?.[v.label] === filterStatus);
      if (marked.length === 0) return [item];
      return marked.map(v => {
        const records = (item.priceRecords || []).filter(r => r.version === v.label);
        const w = item.versionWish?.[v.label] || {};
        return {
          ...item,
          rowKey: `${item.id}__${v.label}`,
          version: v.label,
          status: filterStatus,
          name: v.name || item.name,
          image: v.url || item.image,
          priceRecords: records,
          quantity: records.reduce((s, r) => s + (r.quantity || 0), 0),
          totalPrice: records.reduce((s, r) => s + (r.price || 0) * (r.quantity || 0), 0),
          wishQuantity: w.quantity || 1,
          wishPriceMin: w.min || 0,
          wishPriceMax: w.max || 0,
        };
      });
    });
  }, [filteredItems, filterStatus]);

  // 增量渲染：先渲染前 100 张卡片，滚动到底部自动加载更多，避免一次性渲染数千个 DOM
  const PAGE_SIZE = 100;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterSeries, filterChar, filterType, filterTypeGroup, filterStatus, filterCharCount, filterShape, filterRinaForm, filterProportion, searchKeyword, activeTab, activeFolder]);
  const visibleItems = useMemo(() => displayItems.slice(0, visibleCount), [displayItems, visibleCount]);
  const hasMore = visibleCount < displayItems.length;
  const handleLoadMore = useCallback(() => {
    setVisibleCount(c => Math.min(c + PAGE_SIZE, displayItems.length));
  }, [displayItems.length]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filterSeries !== '全部') params.set('series', filterSeries);
    if (filterChar !== '全部') params.set('character', filterChar);
    if (filterType !== '全部') params.set('type', filterType);
    // 一级只在没有更具体的二级时写入，链接更短且可由 type 反推
    if (filterTypeGroup !== '全部' && filterType === '全部') params.set('group', filterTypeGroup);
    if (filterCharCount !== '全部') params.set('charcount', filterCharCount);
    if (filterShape !== '全部') params.set('shape', filterShape);
    if (filterRinaForm !== '全部') params.set('rinaform', filterRinaForm);
    if (filterProportion !== '全部') params.set('prop', filterProportion);
    if (filterProductSeries) params.set('productseries', filterProductSeries);
    if (filterCostume) params.set('costume', filterCostume);
    if (searchKeyword) params.set('search', searchKeyword);
    const query = params.toString();
    const newUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    window.history.replaceState({}, '', newUrl);
  }, [filterSeries, filterChar, filterType, filterTypeGroup, filterCharCount, filterShape, filterRinaForm, filterProportion, filterProductSeries, filterCostume, searchKeyword]);

  const handleReset = () => {
    setFilterSeries('全部');
    setFilterChar('全部');
    setFilterType('全部');
    setFilterTypeGroup('全部');
    setFilterCharCount('全部');
    setFilterShape('全部');
    setFilterRinaForm('全部');
    setFilterProportion('全部');
    setFilterProductSeries('');
    setFilterCostume('');
    setSearchInput('');
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setActiveFolder(null);
    if (tab === 'collection') {
      setFilterStatus('全部');
    } else if (tab === 'owned') {
      setFilterSeries('全部');
      setFilterChar('全部');
      setFilterType('全部');
      setFilterTypeGroup('全部');
      setFilterCharCount('全部');
      setFilterProductSeries('');
      setFilterCostume('');
      setSearchInput('');
      setFilterStatus('owned');
    } else if (tab === 'wishlist') {
      setFilterSeries('全部');
      setFilterChar('全部');
      setFilterType('全部');
      setFilterTypeGroup('全部');
      setFilterCharCount('全部');
      setFilterProductSeries('');
      setFilterCostume('');
      setSearchInput('');
      setFilterStatus('wish');
    }
  };

  // 点击详情页的系列 → 跳转到图鉴并按该系列筛选（清空搜索词）
  const handleSeriesClick = useCallback((series) => {
    setFilterProductSeries(series);
    setSearchInput('');
    setSelectedItem(null);
    setActiveTab('collection');
  }, []);

  // 详情页点击衣装名 → 关闭详情，回到图鉴并只显示同一衣装的商品；
  // 保留当前角色筛选（选了角色就只看该角色在该衣装下的商品，没选则显示所有角色）
  const handleCostumeClick = useCallback((costume) => {
    setFilterCostume(costume);
    setFilterSeries('全部');
    setFilterType('全部');
    setFilterCharCount('全部');
    setFilterProductSeries('');
    setFilterStatus('全部');
    setSearchInput('');
    setSelectedItem(null);
    setActiveTab('collection');
  }, []);

  const handleCardClick = useCallback((item) => {
    if (!quickMarkMode) {
      setSelectedItem(item);
      return;
    }
    // 快速标记模式：多版本商品打开详情选择版本，避免整件状态混乱
    const versions = Array.isArray(item.images) ? item.images : [];
    if (versions.length > 1 && versions.every(v => v && typeof v === 'object' && v.label)) {
      setSelectedItem(item);
      return;
    }
    // 其余商品点卡片循环切换 无 → 已拥有 → 心愿 → 无
    toggleStatus(item.id);
  }, [quickMarkMode, toggleStatus]);

  // 文件夹操作
  const currentFolderType = activeTab === 'owned' ? 'owned' : activeTab === 'wishlist' ? 'wish' : null;

  const handleSelectFolder = (folderId) => {
    setActiveFolder(folderId);
  };

  const handleCreateFolder = (name) => {
    if (currentFolderType) createFolder(currentFolderType, name);
  };

  const handleRenameFolder = (folderId, newName) => {
    if (currentFolderType) renameFolder(currentFolderType, folderId, newName);
  };

  const handleDeleteFolder = (folderId) => {
    if (currentFolderType) deleteFolder(currentFolderType, folderId);
  };

  const handleMoveToFolder = (itemId, folderId, type) => {
    if (!type) return;
    if (folderId === null) {
      // 从未分类中移除所有文件夹归属
      const currentFid = getItemFolderId(type, itemId);
      if (currentFid) removeItemFromFolder(type, currentFid, itemId);
    } else {
      addItemToFolder(type, folderId, itemId);
    }
  };

  const handleCreateFolderForModal = (type, name) => {
    if (!type) return null;
    const folder = createFolder(type, name);
    return folder ? folder.id : null;
  };

  const handleModalToggle = (id, targetStatus, version) => {
    const currentItem = items.find(i => i.id === id);
    if (!currentItem) return;
    // 版本级商品（如 初版/再贩）：只切换当前选中版本的收藏状态
    if (version) {
      const currentVersionStatus = currentItem.versionStatuses?.[version] || null;
      setStatus(id, currentVersionStatus === targetStatus ? null : targetStatus, version);
    } else if (currentItem.status === targetStatus) {
      setStatus(id, null);
    } else {
      setStatus(id, targetStatus, version);
    }
  };

  const exportWishlistCSV = () => {
    if (wishItems.length === 0) {
      alert('心愿单是空的，没有可导出的内容~');
      return;
    }
    const headers = ['商品名称', '角色', '系列', '种类', '最低心理价(元)', '最高心理价(元)', '数量'];
    const rows = wishItems.map(item => [
      item.name,
      item.character,
      item.series,
      item.type && splitTypes(item.type).join('/'),
      (item.wishPriceMin || 0).toFixed(2),
      (item.wishPriceMax || 0).toFixed(2),
      item.wishQuantity || 1,
    ]);
    const totalRow = ['心理总价范围', '', '', '', `¥${wishTotalPriceMin.toFixed(2)}`, `¥${wishTotalPriceMax.toFixed(2)}`, wishTotalQuantity];
    const csvContent = '\uFEFF' + [headers, ...rows, totalRow]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const date = new Date().toISOString().slice(0, 10);
    link.download = `心愿单_${date}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportWishlistImage = async () => {
    if (wishItems.length === 0) { alert('心愿单是空的，没有可导出的内容~'); return; }
    setExportingImage(true);
    try {
      const canvas = await renderShareImageToCanvas({
        items: wishItems,
        type: 'wish',
        totalQuantity: wishTotalQuantity,
      });
      await downloadCanvasAsPng(canvas, `心愿单_${new Date().toISOString().slice(0, 10)}.png`);
    } catch (err) {
      console.error('导出图片失败:', err);
      alert('导出图片失败，请稍后再试~');
    } finally {
      setExportingImage(false);
    }
  };

  const exportOwnedCSV = () => {
    if (ownedItems.length === 0) {
      alert('收藏是空的，没有可导出的内容~');
      return;
    }
    const headers = ['商品名称', '角色', '系列', '种类', '购入单价(元)', '数量', '购入总价(元)'];
    const rows = ownedItems.map(item => [
      item.name,
      item.character,
      item.series,
      item.type && splitTypes(item.type).join('/'),
      item.quantity > 0 ? ((item.totalPrice || 0) / item.quantity).toFixed(2) : '0.00',
      item.quantity || 0,
      (item.totalPrice || 0).toFixed(2),
    ]);
    const totalRow = ['合计', '', '', '', '', ownedTotalQuantity, ownedTotalPrice.toFixed(2)];
    const csvContent = '\uFEFF' + [headers, ...rows, totalRow]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const date = new Date().toISOString().slice(0, 10);
    link.download = `我的收藏_${date}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportOwnedImage = async () => {
    if (ownedItems.length === 0) { alert('收藏是空的，没有可导出的内容~'); return; }
    setExportingImage(true);
    try {
      const canvas = await renderShareImageToCanvas({
        items: ownedItems,
        type: 'owned',
        totalQuantity: ownedTotalQuantity,
        totalPrice: ownedTotalPrice,
      });
      await downloadCanvasAsPng(canvas, `我的收藏_${new Date().toISOString().slice(0, 10)}.png`);
    } catch (err) {
      console.error('导出图片失败:', err);
      alert('导出图片失败，请稍后再试~');
    } finally {
      setExportingImage(false);
    }
  };

  const modalItem = selectedItem
    ? (() => {
        const base = items.find(i => i.id === selectedItem.id) || selectedItem;
        // 从收藏/心愿列表的「版本行」点进来时，直接定位到该版本
        return selectedItem.version ? { ...base, version: selectedItem.version } : base;
      })()
    : null;

  // 详情弹窗里的文件夹归属按商品当前状态决定，这样在图鉴页打开商品也能建/选文件夹
  const modalFolderType = modalItem
    ? (modalItem.status === 'owned' ? 'owned' : modalItem.status === 'wish' ? 'wish' : null)
    : null;

  return (
    <div className="min-h-screen bg-bg-primary">
      {hasUpdate && (
        <div className="sticky top-0 z-[100] bg-accent-soft text-white px-4 py-2.5 flex items-center justify-center gap-3 shadow-md">
          <span className="text-sm font-medium">网站已更新，建议刷新页面</span>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-1 rounded-full bg-white text-accent text-sm font-bold hover:bg-white/90 transition-colors"
          >
            立即刷新
          </button>
          <button
            onClick={dismissUpdate}
            className="text-white/70 hover:text-white text-sm transition-colors"
          >
            ✕
          </button>
        </div>
      )}
      <Header activeTab={activeTab} onTabChange={handleTabChange} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="text-center mb-8">
          <h2 className="font-quick text-3xl sm:text-4xl font-bold text-text-primary mb-2">
            {activeTab === 'wishlist' ? 'WISHLIST' : activeTab === 'owned' ? 'MY COLLECTION' : 'GOODS COLLECTION'}
          </h2>
          <p className="text-text-secondary text-sm sm:text-base">
            {activeTab === 'wishlist' ? '你想要的周边都在这里' : activeTab === 'owned' ? '你已拥有的周边收藏' : '持续完善中/建议定期刷新页面以免遗漏更新内容'}
          </p>
        </div>

        <StatsBar
          displayCount={filteredItems.length}
          ownedCount={ownedCount}
          ownedTotalQuantity={ownedTotalQuantity}
          wishCount={wishCount}
          wishTotalQuantity={wishTotalQuantity}
          totalCount={totalCount}
          activeTab={activeTab}
        />

        {filterCostume && (
          <div className="mb-4 flex items-center gap-2 flex-wrap">
            <span className="text-sm text-text-secondary">衣装筛选</span>
            <button
              onClick={() => setFilterCostume('')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 text-accent text-sm font-medium hover:bg-accent/25 transition-colors"
              title="清除衣装筛选"
            >
              {filterCostume}
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        {(activeTab === 'owned' || activeTab === 'wishlist') && (
          <CollectionProgress items={items} ownedItems={ownedItems} filterCharCount={filterCharCount} />
        )}

        {activeTab === 'collection' && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <SearchBar
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => setSearchInput('')}
                className="flex-1 min-w-[200px]"
              />
              <button
                onClick={() => setQuickMarkMode(v => !v)}
                aria-pressed={quickMarkMode}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 shadow-sm ${
                  quickMarkMode
                    ? 'bg-yellow-400 text-white hover:bg-yellow-500'
                    : 'bg-card-bg text-text-primary hover:bg-accent/10'
                }`}
                title="点卡片直接切换已拥有/心愿/无"
              >
                <svg className={`w-4 h-4 ${quickMarkMode ? 'text-white' : 'text-accent/60'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                快速标记
              </button>
              <button
                onClick={() => setFilterOpen(v => !v)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 shadow-sm ${
                  filterOpen
                    ? 'bg-accent-soft text-white hover:bg-accent-soft-hover'
                    : 'bg-card-bg text-text-primary hover:bg-accent/10'
                }`}
              >
                <svg className={`w-4 h-4 ${filterOpen ? 'text-white' : 'text-accent/60'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                </svg>
                筛选
                <svg className={`w-3 h-3 transition-transform duration-200 ${filterOpen ? 'text-white' : 'text-accent/60'} ${filterOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <button
                onClick={() => setShowSync(true)}
                className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 shadow-sm bg-card-bg text-text-primary hover:bg-accent/10"
                title="跨设备同步收藏数据（手机↔电脑）"
              >
                <svg className="w-4 h-4 text-accent/60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
                同步
              </button>
            </div>

            {quickMarkMode && (
              <div className="mb-4 flex items-start gap-2 px-3 py-2 rounded-xl bg-yellow-50 border border-yellow-200 text-xs sm:text-sm text-yellow-700">
                <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>快速标记已开启：点击商品卡片循环切换「无 → 已拥有 → 心愿单 → 无」。多版本商品会打开详情让你选择版本。</span>
              </div>
            )}

            {filterOpen && (
              <FilterBar
                filterSeries={filterSeries}
                filterChar={filterChar}
                filterType={filterType}
                filterTypeGroup={filterTypeGroup}
                filterCharCount={filterCharCount}
                filterShape={filterShape}
                filterRinaForm={filterRinaForm}
                filterProportion={filterProportion}
                onSeriesChange={setFilterSeries}
                onCharChange={setFilterChar}
                onTypeChange={setFilterType}
                onTypeGroupChange={setFilterTypeGroup}
                onCharCountChange={setFilterCharCount}
                onShapeChange={setFilterShape}
                onRinaFormChange={setFilterRinaForm}
                onProportionChange={setFilterProportion}
                onReset={handleReset}
              />
            )}

            {filterProductSeries && (
              <div className="mt-3 flex items-center gap-2 text-sm">
                <span className="text-text-secondary">当前系列：</span>
                <span className="px-2.5 py-1 rounded-full bg-accent/10 text-accent font-medium">{filterProductSeries}</span>
                <button onClick={() => setFilterProductSeries('')} className="px-2 py-1 text-text-secondary hover:text-accent transition-colors">✕ 清除</button>
              </div>
            )}
          </>
        )}

        {activeTab === 'wishlist' && (
          <>
            <div className="mb-4">
              <FolderBar
                folders={folders.wish}
                activeFolder={activeFolder}
                onSelectFolder={handleSelectFolder}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder}
              />
            </div>
            <div className="flex justify-end gap-3 mb-6">
            <button
              onClick={exportWishlistCSV}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent-soft/20 text-accent font-medium text-sm
                         hover:bg-accent-soft/35 transition-all duration-300 shadow-sm"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              导出表格
            </button>
            <button
              onClick={exportWishlistImage}
              disabled={exportingImage}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent-soft text-white font-medium text-sm
                         hover:bg-accent-soft-hover transition-all duration-300 shadow-sm disabled:opacity-50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {exportingImage ? '生成中...' : '导出图片'}
            </button>
          </div>
          </>
        )}

        {activeTab === 'owned' && (
          <>
            <div className="mb-4">
              <FolderBar
                folders={folders.owned}
                activeFolder={activeFolder}
                onSelectFolder={handleSelectFolder}
                onCreateFolder={handleCreateFolder}
                onRenameFolder={handleRenameFolder}
                onDeleteFolder={handleDeleteFolder}
              />
            </div>
            <div className="flex justify-end gap-3 mb-6">
            <button
              onClick={exportOwnedCSV}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-yellow-100 text-yellow-700 font-medium text-sm
                         hover:bg-yellow-200 transition-all duration-300 shadow-sm"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              导出表格
            </button>
            <button
              onClick={exportOwnedImage}
              disabled={exportingImage}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-yellow-400 to-amber-400 text-white font-medium text-sm
                         hover:from-yellow-500 hover:to-amber-500 transition-all duration-300 shadow-md disabled:opacity-50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {exportingImage ? '生成中...' : '导出图片'}
            </button>
          </div>
          </>
        )}

        <CardGrid items={visibleItems} onCardClick={handleCardClick} onLoadMore={handleLoadMore} hasMore={hasMore} quickMarkMode={quickMarkMode} />

        <footer className="mt-16 pb-8 text-center">
          <p className="text-text-secondary text-xs sm:text-sm">
            Made by Solitstar
          </p>
          <p className="text-text-secondary/60 text-xs mt-1">
            点击卡片查看详情，在详情页切换收藏状态
          </p>
        </footer>
      </main>

      <ItemModal
        item={modalItem}
        onClose={() => setSelectedItem(null)}
        onToggleStatus={handleModalToggle}
        onAddPriceRecord={addPriceRecord}
        onRemovePriceRecord={removePriceRecord}
        onUpdatePriceRecord={updatePriceRecord}
        onIncreaseWishQty={increaseWishQuantity}
        onDecreaseWishQty={decreaseWishQuantity}
        onSetWishPriceMin={setWishPriceMin}
        onSetWishPriceMax={setWishPriceMax}
        folders={modalFolderType ? folders[modalFolderType] : []}
        itemFolderId={modalItem && modalFolderType ? getItemFolderId(modalFolderType, modalItem.id) : null}
        onMoveToFolder={(folderId) => modalItem && handleMoveToFolder(modalItem.id, folderId, modalFolderType)}
        onCreateFolder={(name) => handleCreateFolderForModal(modalFolderType, name)}
        onSeriesClick={handleSeriesClick}
        onCostumeClick={handleCostumeClick}
      />

      {showSync && (
        <SyncModal
          onClose={() => setShowSync(false)}
          onImport={() => {
            // 导入后 localStorage 已被 SyncModal 写入；
            // useCollection 下次 render 时会自动从 localStorage 重拉
            // （它的 useState initializer 只跑首次，所以这里强制刷新一下最稳）
            window.location.reload();
          }}
        />
      )}

      {showBackTop && (
        <button
          onClick={scrollToTop}
          className="fixed right-4 sm:right-6 z-50 w-10 h-10 rounded-full bg-accent-soft/90 hover:bg-accent-soft text-white
                     shadow-lg hover:shadow-xl transition-all duration-300 flex items-center justify-center
                     active:scale-90"
          style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
          aria-label="回到顶部"
        >
          <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
          </svg>
        </button>
      )}
    </div>
  );
}

export default App;
