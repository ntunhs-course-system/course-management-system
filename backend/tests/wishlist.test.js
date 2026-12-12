const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-wishlist-test-'));
process.env.APP_DB_PATH = path.join(tmpDir, 'app.db');
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

const { appDb } = require('../db');
const { hashPassword } = require('../middleware/auth');
const { createApp } = require('../app');

// database/courses.db 內的真實課程（115-1）
const COURSE_A = '10674925'; // 旅遊餐飲與健康專題 2 學分 選修 週二 6-7 節
const COURSE_B = '10675435'; // 教保專業實習 4 學分 必修 週一到週五 1-8 節（和 A 在週二衝堂）
const COURSE_C = '10674847'; // 2 學分 必修，不和 A、B 衝堂

let server;
let base;
let cookieA;
let cookieB;

async function login(username, password) {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return res.headers.get('set-cookie').split(';')[0];
}

async function call(method, url, { cookie = cookieA, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

before(async () => {
  // 和 database/init_app_db.py 一樣的資料表
  appDb.exec(`
    CREATE TABLE wishlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id TEXT NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE (user_id, course_id),
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
  `);
  const insert = appDb.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)');
  insert.run('wish-a', await hashPassword('wish-pass-aaa'), 'student');
  insert.run('wish-b', await hashPassword('wish-pass-bbb'), 'student');

  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookieA = await login('wish-a', 'wish-pass-aaa');
  cookieB = await login('wish-b', 'wish-pass-bbb');
});

after(() => {
  server.close();
  appDb.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('未登入不能使用預選清單', async () => {
  const res = await call('GET', '/api/wishlist', { cookie: null });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'NOT_LOGGED_IN');
});

test('一開始清單是空的', async () => {
  const res = await call('GET', '/api/wishlist');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items, []);
  assert.deepEqual(res.body.conflicts, []);
  assert.equal(res.body.credits.total, 0);
  assert.equal(res.body.credits.in_range, false);
});

test('加入一門課：第一次 201，重複加入 200 且 added 為 false', async () => {
  const first = await call('POST', '/api/wishlist', { body: { course_id: COURSE_A } });
  assert.equal(first.status, 201);
  assert.equal(first.body.added, true);
  assert.equal(first.body.items.length, 1);
  assert.equal(first.body.items[0].id, COURSE_A);
  assert.equal(first.body.items[0].has_conflict, false);

  const again = await call('POST', '/api/wishlist', { body: { course_id: COURSE_A } });
  assert.equal(again.status, 200);
  assert.equal(again.body.added, false);
  assert.equal(again.body.items.length, 1);
});

test('時間重疊的兩門課會標示衝堂，學分分成必修與選修', async () => {
  const res = await call('POST', '/api/wishlist', { body: { course_id: COURSE_B } });
  assert.equal(res.status, 201);
  assert.equal(res.body.items.length, 2);
  assert.ok(res.body.items.every((c) => c.has_conflict === true));
  assert.equal(res.body.conflicts.length, 1);
  const conflict = res.body.conflicts[0];
  assert.deepEqual([conflict.course_a, conflict.course_b].sort(), [COURSE_A, COURSE_B].sort());
  assert.equal(conflict.weekday, 2);
  assert.equal(conflict.from_period, 6);
  assert.equal(conflict.to_period, 7);
  assert.equal(res.body.credits.required, 4);
  assert.equal(res.body.credits.elective, 2);
  assert.equal(res.body.credits.total, 6);
});

test('加入不衝堂的課不會增加衝堂組數', async () => {
  const res = await call('POST', '/api/wishlist', { body: { course_id: COURSE_C } });
  assert.equal(res.status, 201);
  assert.equal(res.body.conflicts.length, 1);
  const c = res.body.items.find((x) => x.id === COURSE_C);
  assert.equal(c.has_conflict, false);
});

test('移除其中一門衝堂的課後，衝堂消失', async () => {
  const res = await call('DELETE', `/api/wishlist/${COURSE_B}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.removed, true);
  assert.deepEqual(res.body.conflicts, []);
  assert.ok(res.body.items.every((c) => c.has_conflict === false));
});

test('移除不在清單裡的課，removed 為 false', async () => {
  const res = await call('DELETE', `/api/wishlist/${COURSE_B}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.removed, false);
});

test('課程 id 格式錯誤回 400', async () => {
  const res = await call('POST', '/api/wishlist', { body: { course_id: '../etc' } });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');

  const missing = await call('POST', '/api/wishlist', { body: {} });
  assert.equal(missing.status, 400);
});

test('不存在的課程不會被加入', async () => {
  const res = await call('POST', '/api/wishlist', { body: { course_id: 'NOPE999' } });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
  const list = await call('GET', '/api/wishlist');
  assert.ok(!list.body.items.some((c) => c.id === 'NOPE999'));
});

test('不同使用者的清單互不影響', async () => {
  const other = await call('GET', '/api/wishlist', { cookie: cookieB });
  assert.deepEqual(other.body.items, []);

  await call('POST', '/api/wishlist', { cookie: cookieB, body: { course_id: COURSE_C } });
  const mine = await call('GET', '/api/wishlist');
  assert.equal(mine.body.items.length, 2); // A 和 C
});

test('清空只清自己的清單', async () => {
  const res = await call('DELETE', '/api/wishlist');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.removed, 2);

  const mine = await call('GET', '/api/wishlist');
  assert.deepEqual(mine.body.items, []);
  const other = await call('GET', '/api/wishlist', { cookie: cookieB });
  assert.equal(other.body.items.length, 1);
});
