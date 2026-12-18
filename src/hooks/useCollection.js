import { useState, useEffect } from 'react';
import { getItemsWithMeta } from '../data/items';

const STORAGE_KEY = 'lovelive_collection';

const loadFromStorage = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return {};
    const data = JSON.parse(saved);
    const normalized = {};
    Object.entries(data).forEach(([id, val]) => {
      if (typeof val === 'string') {
        normalized[id] = {
          status: val,
          priceRecords: [],
          wishQuantity: 1,
          wishPriceMin: 0,
          wishPriceMax: 0,
        };
      } else {
        // 迁移旧数据：旧的 wishPrice → wishPriceMin
        const oldWishPrice = val.wishPriceMin !== undefined ? 0 : (val.wishPrice || 0);
        normalized[id] = {
          status: val.status,
          version: val.version || null,
          // 旧数据只有单个 version+status，迁移为 versionStatuses
          versionStatuses: val.versionStatuses || (val.version && val.status ? { [val.version]: val.status } : {}),
          // 版本级心愿设置：{ [版本label]: { quantity, min, max } }
          versionWish: val.versionWish || {},
          // 购入记录带 version 字段表示归属版本；旧记录归属到保存的版本
          priceRecords: (val.priceRecords && val.priceRecords.length > 0
            ? val.priceRecords
            : (val.price > 0
                ? [{ price: val.price || 0, quantity: val.quantity || 1 }]
                : [{ price: 0, quantity: val.quantity || 1 }])
          ).map(r => (
            r.version || !val.version || Object.keys(val.versionStatuses || {}).length === 0
              ? r
              : { ...r, version: val.version }
          )),
          wishQuantity: val.wishQuantity || 1,
          wishPriceMin: val.wishPriceMin !== undefined ? val.wishPriceMin : oldWishPrice,
          wishPriceMax: val.wishPriceMax || 0,
        };
      }
    });
    return normalized;
  } catch {
    return {};
  }
};

const saveToStorage = (statusMap) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(statusMap));
  } catch {
    console.error('Failed to save to localStorage');
  }
};

const getNextStatus = (current) => {
  if (current === null) return 'owned';
  if (current === 'owned') return 'wish';
  return null;
};

// 版本级收藏状态：versionStatuses = { [版本label]: 'owned' | 'wish' }
// 整件商品状态由各版本聚合：任一版本已拥有 → owned；否则任一心愿 → wish；否则 null
const deriveStatus = (versionStatuses) => {
  const vals = Object.values(versionStatuses || {});
  if (vals.includes('owned')) return 'owned';
  if (vals.includes('wish')) return 'wish';
  return null;
};

let _recordIdCounter = Date.now();

const generateRecordId = () => ++_recordIdCounter;

const computeFromRecords = (records) => {
  const quantity = records.reduce((sum, r) => sum + (r.quantity || 0), 0);
  const totalPrice = records.reduce((sum, r) => sum + (r.price || 0) * (r.quantity || 0), 0);
  return { quantity, totalPrice };
};

export const useCollection = () => {
  const [items, setItems] = useState(() => {
    const dataMap = loadFromStorage();
    return getItemsWithMeta()
      .filter(Boolean) // 防御：BASE_ITEMS 若有稀疏元素空洞直接跳过，避免 map 后 undefined
      .map(item => {
      const saved = dataMap[item.id];
      const records = saved?.priceRecords || [];
      const { quantity, totalPrice } = computeFromRecords(records);
      const versionStatuses = saved?.versionStatuses || {};
      return {
        ...item,
        // 版本级商品状态由 versionStatuses 聚合，普通商品回退到保存的 status
        status: deriveStatus(versionStatuses) || saved?.status || null,
        version: saved?.version || null,
        versionStatuses,
        versionWish: saved?.versionWish || {},
        priceRecords: records,
        quantity,
        totalPrice,
        wishQuantity: saved?.wishQuantity || 1,
        wishPriceMin: saved?.wishPriceMin || 0,
        wishPriceMax: saved?.wishPriceMax || 0,
      };
    });
  });
  useEffect(() => {
    const statusMap = {};
    items.forEach(item => {
      if (item.status) {
        statusMap[item.id] = {
          status: item.status,
          version: item.version || null,
          versionStatuses: item.versionStatuses || {},
          versionWish: item.versionWish || {},
          priceRecords: item.priceRecords || [],
          wishQuantity: item.wishQuantity || 1,
          wishPriceMin: item.wishPriceMin || 0,
          wishPriceMax: item.wishPriceMax || 0,
        };
      }
    });
    saveToStorage(statusMap);
  }, [items]);

  const toggleStatus = (id) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const nextStatus = getNextStatus(item.status);
        return {
          ...item,
          status: nextStatus,
          priceRecords: nextStatus === 'owned' ? [{ id: generateRecordId(), price: 0, quantity: 1 }] : [],
          quantity: nextStatus === 'owned' ? 1 : 0,
          totalPrice: 0,
        };
      })
    );
  };

  const setStatus = (id, status, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        // 版本级商品：状态作用于指定版本，整件状态由各版本聚合
        if (version !== undefined && version !== null) {
          const nextVersionStatuses = { ...(item.versionStatuses || {}) };
          if (status) nextVersionStatuses[version] = status;
          else delete nextVersionStatuses[version];
          // 购入记录按版本独立：标记已拥有时只给当前版本补一条记录，
          // 取消时只移除该版本的记录，另一版本的数量/价格不受影响
          let records = item.priceRecords || [];
          if (status === 'owned') {
            if (!records.some(r => r.version === version)) {
              records = [...records, { id: generateRecordId(), price: 0, quantity: 1, version }];
            }
          } else {
            records = records.filter(r => r.version !== version);
          }
          const { quantity, totalPrice } = computeFromRecords(records);
          return {
            ...item,
            status: deriveStatus(nextVersionStatuses),
            version,
            versionStatuses: nextVersionStatuses,
            priceRecords: records,
            quantity,
            totalPrice,
          };
        }
        const records = status === 'owned'
          ? (item.priceRecords.length > 0 ? item.priceRecords : [{ id: generateRecordId(), price: 0, quantity: 1 }])
          : [];
        const { quantity, totalPrice } = computeFromRecords(records);
        return {
          ...item,
          status,
          version: version !== undefined ? version : item.version,
          priceRecords: records,
          quantity,
          totalPrice,
        };
      })
    );
  };

  const addPriceRecord = (id, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const record = { id: generateRecordId(), price: 0, quantity: 1 };
        // 版本级商品的记录带上版本标签，便于按版本分别统计
        if (version) record.version = version;
        const records = [...item.priceRecords, record];
        const { quantity, totalPrice } = computeFromRecords(records);
        return { ...item, priceRecords: records, quantity, totalPrice };
      })
    );
  };

  const removePriceRecord = (id, recordId) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const records = item.priceRecords.filter(r => r.id !== recordId);
        const { quantity, totalPrice } = computeFromRecords(records);
        // 版本级商品：收藏状态由各版本聚合决定，删除记录不改变版本标记
        const newStatus = item.versionStatuses && Object.keys(item.versionStatuses).length > 0
          ? deriveStatus(item.versionStatuses)
          : (quantity > 0 ? 'owned' : (item.status === 'wish' ? 'wish' : null));
        return { ...item, priceRecords: records, quantity, totalPrice, status: newStatus };
      })
    );
  };

  const updatePriceRecord = (id, recordId, field, value) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const records = item.priceRecords.map(r => {
          if (r.id !== recordId) return r;
          if (field === 'price') return { ...r, price: Math.max(0, parseFloat(value) || 0) };
          if (field === 'quantity') return { ...r, quantity: Math.max(0, Math.floor(value || 0)) };
          return r;
        });
        const { quantity, totalPrice } = computeFromRecords(records);
        return { ...item, priceRecords: records, quantity, totalPrice };
      })
    );
  };

  const setQuantity = (id, quantity) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const qty = Math.max(0, Math.floor(quantity || 0));
        return {
          ...item,
          quantity: qty,
          status: qty > 0 ? 'owned' : (item.status === 'wish' ? 'wish' : null),
        };
      })
    );
  };

  const increaseQuantity = (id) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const qty = (item.quantity || 0) + 1;
        return {
          ...item,
          quantity: qty,
          status: 'owned',
        };
      })
    );
  };

  const decreaseQuantity = (id) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const qty = Math.max(0, (item.quantity || 0) - 1);
        return {
          ...item,
          quantity: qty,
          status: qty > 0 ? 'owned' : (item.status === 'wish' ? 'wish' : null),
        };
      })
    );
  };

  // 版本级心愿设置读写：version 有值时写入 versionWish[version]，
  // 没有版本时写整件商品的字段（非多版本商品走这条）
  const readVersionWish = (item, version) => {
    if (!version) return null;
    const w = item.versionWish?.[version] || {};
    return {
      quantity: w.quantity || 1,
      min: w.min || 0,
      max: w.max || 0,
    };
  };

  const writeVersionWish = (item, version, patch) => {
    const prev = item.versionWish?.[version] || {};
    const nextWish = { ...(item.versionWish || {}) };
    const merged = {
      quantity: prev.quantity || 1,
      min: prev.min || 0,
      max: prev.max || 0,
      ...patch,
    };
    // 三个值都回到默认值时移除该版本的记录，避免残留空对象
    if (merged.quantity === 1 && merged.min === 0 && merged.max === 0) delete nextWish[version];
    else nextWish[version] = merged;
    return nextWish;
  };

  const setWishQuantity = (id, quantity, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const qty = Math.max(1, Math.floor(quantity || 1));
        if (version) return { ...item, versionWish: writeVersionWish(item, version, { quantity: qty }) };
        return { ...item, wishQuantity: qty };
      })
    );
  };

  const increaseWishQuantity = (id, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        if (version) {
          const cur = readVersionWish(item, version).quantity;
          return { ...item, versionWish: writeVersionWish(item, version, { quantity: cur + 1 }) };
        }
        return { ...item, wishQuantity: (item.wishQuantity || 1) + 1 };
      })
    );
  };

  const decreaseWishQuantity = (id, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        if (version) {
          const cur = readVersionWish(item, version).quantity;
          return { ...item, versionWish: writeVersionWish(item, version, { quantity: Math.max(1, cur - 1) }) };
        }
        return { ...item, wishQuantity: Math.max(1, (item.wishQuantity || 1) - 1) };
      })
    );
  };

  const setWishPriceMin = (id, price, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const p = Math.max(0, parseFloat(price) || 0);
        if (version) return { ...item, versionWish: writeVersionWish(item, version, { min: p }) };
        return { ...item, wishPriceMin: p };
      })
    );
  };

  const setWishPriceMax = (id, price, version) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id !== id) return item;
        const p = Math.max(0, parseFloat(price) || 0);
        if (version) return { ...item, versionWish: writeVersionWish(item, version, { max: p }) };
        return { ...item, wishPriceMax: p };
      })
    );
  };

  // 版本级商品任一版本命中即视为该状态（一版已拥有、另一版心愿时两边都统计）
  const hasStatus = (item, s) => item.status === s
    || (Array.isArray(item.images) && Object.values(item.versionStatuses || {}).includes(s));

  const ownedCount = items.filter(item => hasStatus(item, 'owned')).length;
  const ownedItems = items.filter(item => hasStatus(item, 'owned'));
  const ownedTotalQuantity = items.reduce((sum, item) => sum + (hasStatus(item, 'owned') ? (item.quantity || 0) : 0), 0);
  const ownedTotalPrice = items.reduce((sum, item) => sum + (hasStatus(item, 'owned') ? (item.totalPrice || 0) : 0), 0);
  // 心愿统计按「版本」展开：多版本商品若两个版本都标记心愿，数量与价格分别累加
  const wishEntries = items.flatMap(item => {
    const versions = Array.isArray(item.images) ? item.images.filter(v => v && v.label) : [];
    if (versions.length > 1) {
      return versions
        .filter(v => item.versionStatuses?.[v.label] === 'wish')
        .map(v => {
          const w = item.versionWish?.[v.label] || {};
          return { quantity: w.quantity || 1, min: w.min || 0, max: w.max || 0 };
        });
    }
    return item.status === 'wish'
      ? [{ quantity: item.wishQuantity || 1, min: item.wishPriceMin || 0, max: item.wishPriceMax || 0 }]
      : [];
  });

  const wishCount = items.filter(item => hasStatus(item, 'wish')).length;
  const wishItems = items.filter(item => hasStatus(item, 'wish'));
  const wishTotalQuantity = wishEntries.reduce((sum, e) => sum + e.quantity, 0);
  const wishTotalPriceMin = wishEntries.reduce((sum, e) => sum + e.min * e.quantity, 0);
  const wishTotalPriceMax = wishEntries.reduce((sum, e) => sum + e.max * e.quantity, 0);

  return {
    items,
    toggleStatus,
    setStatus,
    setQuantity,
    increaseQuantity,
    decreaseQuantity,
    addPriceRecord,
    removePriceRecord,
    updatePriceRecord,
    setWishQuantity,
    increaseWishQuantity,
    decreaseWishQuantity,
    setWishPriceMin,
    setWishPriceMax,
    ownedCount,
    ownedItems,
    ownedTotalQuantity,
    ownedTotalPrice,
    wishCount,
    wishItems,
    wishTotalQuantity,
    wishTotalPriceMin,
    wishTotalPriceMax,
    totalCount: items.length,
  };
};
