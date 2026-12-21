// 徽章形状归类：列表筛选与图鉴收集进度共用同一套判定，保证两处口径一致。
// 推断优先级：商品手动写的 shape 字段 > 商品名/副标题里的形状关键词 > size 以 Φ 开头（圆形）> 默认圆形。

export const SHAPE_OPTIONS = [
  { value: '全部', label: '全部' },
  { value: 'round', label: '圆形徽章' },
  { value: 'oval', label: '椭圆徽章' },
  { value: 'heart', label: '心形徽章' },
  { value: 'square', label: '方形徽章' },
  { value: 'star', label: '星形徽章' },
  { value: 'irregular', label: '异形徽章' },
];

// 是否显式选了徽章类种类（形状筛选只在此时生效）
export const isBadgeType = (type) =>
  !!type && type !== '全部' && (String(type).includes('徽章') || String(type).includes('吧唧'));

export const getItemShape = (item) => {
  if (item.shape) return item.shape;
  const text = String(item.name + ' ' + (item.subtitle || ''));
  // 关键词放宽：兼容「椭圆形徽章」「星型」等写法，避免漏判
  if (/心形|心型|爱心形/.test(text)) return 'heart';
  if (/星形|星型|五角星/.test(text)) return 'star';
  if (/椭圆|橢圓/.test(text)) return 'oval';
  if (/方形|方型/.test(text)) return 'square';
  if (/矩形|长方形|長方形/.test(text)) return 'rect';
  if (/异形|異形/.test(text)) return 'irregular';
  if (item.size && String(item.size).trim().startsWith('Φ')) return 'round';
  return 'round'; // 兜底：没关键词也没 size 时归为圆形（绝大多数徽章是圆的）
};
