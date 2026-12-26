// 形状归类（徽章与杯垫共用）：列表筛选、图鉴收集进度都走这里，保证口径一致。
// 推断优先级：商品手动写的 shape 字段 > 商品名/副标题里的形状关键词 > size 以 Φ 开头（圆形）> 默认圆形。

export const SHAPE_OPTIONS = [
  { value: '全部', label: '全部' },
  { value: 'round', label: '圆形' },
  { value: 'oval', label: '椭圆' },
  { value: 'heart', label: '心形' },
  { value: 'square', label: '方形' },
  { value: 'star', label: '星形' },
  { value: 'irregular', label: '异形' },
];

// 形状分类适用的种类（徽章/吧唧、杯垫）；2026-12 起改由 utils/itemType.js 的 isShapeScope 统一判断

// 杯垫暂用简化形状：只保留圆形/心形/方形/异形
export const COASTER_SHAPE_OPTIONS = SHAPE_OPTIONS.filter(opt =>
  ['全部', 'round', 'heart', 'square', 'irregular'].includes(opt.value)
);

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
  // size 以 Φ 开头表示直径，即使是金属徽章也按圆形
  if (item.size && String(item.size).trim().startsWith('Φ')) return 'round';
  // 金属徽章（别针类）默认按异形统计，商品名写了形状关键词或 size 标了 Φ 时以上述判断为准
  if (String(item.type || '').split(/[\/、,，]/).map(s => s.trim()).includes('金属徽章')) return 'irregular';
  return 'round'; // 兜底：没关键词也没 size 时归为圆形（绝大多数徽章/杯垫是圆的）
};
