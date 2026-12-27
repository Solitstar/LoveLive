// 商品一级/二级分类映射。
// 数据层每件商品只写二级（items.js 的 type 字段），一级由本映射反查，
// 筛选栏与收集进度共用同一份规则，避免两处口径不一致。

export const TYPE_GROUPS = [
  { key: 'badge', label: '徽章', types: ['徽章', '袖章', '金属徽章', '亚克力徽章'], shapeSub: true },
  { key: 'stand', label: '摆件', types: ['立牌', '画板', '画框', '亚克力砖', '麻将', '手办'] },
  { key: 'charm', label: '挂件', types: ['挂件'] },
  { key: 'card', label: '纸片', types: ['卡片', '透卡', '贴纸', '相卡', '色纸', '拍立得', '明信片', '票根'] },
  { key: 'home', label: '生活', types: ['杯垫', '磁铁', '餐垫', '桌垫', '抱枕', '毛巾', '手帕', '夹子', '扇子'] },
  { key: 'plush', label: '玩偶', types: ['毛绒玩偶', '趴趴', '团子', '玩偶配件'] },
  { key: 'stationery', label: '文具', types: ['收纳', '文件夹', '便签本', '书签', '笔记本', '笔'] },
  { key: 'clothing', label: '服饰', types: ['上衣', '外套', '帽子', '包袋', '配饰'] },
  { key: 'decor', label: '挂画海报', types: ['挂画', '海报', '挂布'] },
  { key: 'other', label: '其他', types: ['其他', '书籍', '应援棒', '应援棒配件'] },
];

// 历史 type 值 → 当前值（兼容旧分享链接与漏标数据）
export const LEGACY_TYPE_MAP = {
  亚克力卡: '卡片',
  亚克力板: '画板',
  玩偶: '毛绒玩偶',
  收纳壳: '收纳',
  收纳册: '收纳',
};

export const normalizeType = (type) => LEGACY_TYPE_MAP[type] || type;

const TYPE_GROUP_MAP = new Map(TYPE_GROUPS.map(g => [g.key, g]));

export const getGroup = (key) => TYPE_GROUP_MAP.get(key) || null;

export const getGroupLabel = (key) => getGroup(key)?.label || key;

export const getGroupTypes = (key) => getGroup(key)?.types || [];

// 按单个二级值反查所属一级 key
export const getGroupKeyOfType = (type) => {
  const t = normalizeType(String(type || '').trim());
  const g = TYPE_GROUPS.find(item => item.types.includes(t));
  return g ? g.key : '';
};

// 商品是否属于某个一级（兼容 type 多值，如「立牌/挂件」）
export const isItemInGroup = (type, groupKey) => {
  if (!groupKey || groupKey === '全部') return true;
  const types = getGroupTypes(groupKey);
  // 非法/未知的一级（如手工改错 URL）按不筛选处理，避免整页被过滤空
  if (!types.length) return true;
  return String(type || '')
    .split(/[\/、,，]/)
    .map(s => normalizeType(s.trim()))
    .some(t => types.includes(t));
};

// 一级是否以形状作为二级（目前仅徽章收藏）
export const isShapeSubGroup = (key) => !!getGroup(key)?.shapeSub;

// 形状筛选作用范围：一级选中徽章收藏，或二级选中杯垫
export const isShapeScope = (groupKey, typeValue) =>
  groupKey === 'badge' || typeValue === '杯垫';
