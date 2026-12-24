'use strict';
/**
 * 校本部大樓與教室位置
 *
 * 教室代號的規則：開頭英文字母 = 大樓，第一個數字 = 樓層（F601 → 學思樓 6 樓）。
 * 大樓清單是固定的，所以直接寫在程式裡，不需要存進資料庫。
 */
const { parseClassrooms } = require('./course-utils');

/**
 * 大樓清單：id 是地圖上的編號；prefix 是教室代號開頭字母（沒有教室的大樓為 null）；
 * x、y 是大樓在校園示意圖上的位置（佔圖寬、圖高的百分比，取自校本部平面圖量測值）。
 */
const BUILDINGS = Object.freeze([
  { id: 1, name: '親仁樓', prefix: 'B', x: 71.1, y: 34.6 },
  { id: 2, name: '行政大樓', prefix: null, x: 68.2, y: 45.9 },
  { id: 3, name: '科技大樓', prefix: 'S', x: 63.9, y: 60.0 },
  { id: 4, name: '圖書館', prefix: null, x: 56.5, y: 51.9 },
  { id: 5, name: '教學大樓', prefix: 'G', x: 57.2, y: 42.0 },
  { id: 6, name: '學思樓', prefix: 'F', x: 40.9, y: 35.5 },
  { id: 7, name: '體育館', prefix: null, x: 29.7, y: 39.7 },
  { id: 8, name: '明倫館', prefix: null, x: 29.0, y: 45.7 },
  { id: 9, name: '宿舍-蕙質樓', prefix: null, x: 28.2, y: 53.5 },
  { id: 10, name: '學生餐廳', prefix: null, x: 27.0, y: 56.1 },
  { id: 11, name: '宿舍-蘭心樓', prefix: null, x: 27.5, y: 62.5 },
  { id: 12, name: '宿舍-爾雅樓', prefix: null, x: 21.3, y: 43.5 },
  { id: 13, name: '水療中心', prefix: null, x: 19.8, y: 50.2 },
  { id: 14, name: '樂育樓', prefix: 'I', x: 19.8, y: 62.7 },
]);

// 教室開頭字母 → 大樓；IB01、IB02 也算樂育樓（I）
const PREFIX_ALIAS = { IB: 'I' };
const BUILDING_BY_PREFIX = new Map(BUILDINGS.filter((b) => b.prefix).map((b) => [b.prefix, b]));

/**
 * 判斷單一教室代號的位置。
 *   room_type：room = 一般教室；special = 論文研究教室、體育教室、校外實習等非一般教室
 *   has_location：false 時前端只顯示文字，不在地圖上標示（例如 C 開頭、非一般教室）
 */
function resolveClassroom(code) {
  const match = code.match(/^([A-Za-z]{1,2})(\d+)$/);
  if (!match) {
    return { code, room_type: 'special', building_id: null, building_name: null, floor: null, has_location: false };
  }
  const letters = match[1].toUpperCase();
  const building = BUILDING_BY_PREFIX.get(PREFIX_ALIAS[letters] || letters) || null;
  // F601 → 6 樓；IB01 這種兩位數的代號推不出樓層
  const floor = match[2].length >= 3 ? Number(match[2][0]) : null;
  return {
    code,
    room_type: 'room',
    building_id: building ? building.id : null,
    building_name: building ? building.name : null,
    floor,
    has_location: Boolean(building),
  };
}

/** 依課程的「教室」欄位（可能有多間，例如 F414、I303）查詢每間教室的位置 */
function getClassroomInfo(classroomText) {
  return parseClassrooms(classroomText).map(resolveClassroom);
}

module.exports = { BUILDINGS, getClassroomInfo };
