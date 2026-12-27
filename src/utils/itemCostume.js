// 衣装字段解析：单个字符串、「，」分隔的多套衣装、数组三种写法都统一拆成数组
const SEPARATORS = /[，,、]/;

export const getCostumeList = (costume) => {
  const raw = Array.isArray(costume) ? costume : [costume];
  return raw
    .flatMap((c) => (typeof c === 'string' ? c.split(SEPARATORS) : []))
    .map((c) => c.trim())
    .filter(Boolean);
};
