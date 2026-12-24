/**
 * 查詢參數的小工具（各路由共用）
 */

// 課程 id：來源資料是數字，管理者新增的是 A00001 這種格式
const COURSE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

/** 正整數參數：沒給回傳 undefined，格式錯或超出範圍回傳 null */
function toInt(value, { min, max }) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n < min || n > max ? null : n;
}

/** 文字參數：去掉前後空白；沒給或空字串回傳 undefined */
function str(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * 多選參數：'資訊管理系,護理系' 或重複帶同一個參數（?grade=1&grade=2）都可以。
 * 回傳去重後的字串陣列；沒給回傳空陣列
 */
function list(value) {
  const raw = Array.isArray(value) ? value : [value];
  const items = raw.filter((v) => typeof v === 'string').flatMap((v) => v.split(','))
    .map((v) => v.trim()).filter(Boolean);
  return [...new Set(items)].slice(0, 50);
}

/** 多選的整數參數：回傳整數陣列；有任何一個格式錯或超出範圍回傳 null */
function intList(value, range) {
  const items = list(value).map((v) => toInt(v, range));
  return items.includes(null) ? null : items;
}

/** LIKE 查詢用：跳脫 % 和 _，搭配 SQL 的 ESCAPE '\' */
function likePattern(keyword) {
  return `%${keyword.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

/** 分頁參數：回傳 { page, pageSize }，格式錯回傳 null */
function pagination(query, { defaultSize, maxSize }) {
  const page = toInt(query.page, { min: 1, max: 100000 });
  const pageSize = toInt(query.page_size, { min: 1, max: maxSize });
  if (page === null || pageSize === null) return null;
  return { page: page || 1, pageSize: pageSize || defaultSize };
}

module.exports = { COURSE_ID_RE, toInt, str, list, intList, likePattern, pagination };
