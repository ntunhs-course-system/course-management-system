const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-test-'));
process.env.APP_DB_PATH = path.join(tmpDir, 'app.db');
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

const { appDb } = require('../db');
const { hashPassword } = require('../middleware/auth');
const { createApp } = require('../app');

let server;
let base;

async function call(method, url, { body, cookie } = {}) {
  const upperMethod = method.toUpperCase();
  let requestCookie = cookie;
  let csrfToken;

  // 修改資料的請求，先取得 CSRF Token
  if (!['GET', 'HEAD', 'OPTIONS'].includes(upperMethod)) {
    const csrfRes = await fetch(base + '/api/auth/csrf', {
      headers: requestCookie ? { Cookie: requestCookie } : {},
    });

    const csrfBody = await csrfRes.json();

    if (!csrfRes.ok || !csrfBody.csrfToken) {
      throw new Error('測試無法取得 CSRF Token');
    }

    csrfToken = csrfBody.csrfToken;

    const csrfCookie = csrfRes.headers.get('set-cookie');

    if (csrfCookie) {
      requestCookie = csrfCookie.split(';')[0];
    }
  }

  const headers = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (requestCookie) {
    headers.Cookie = requestCookie;
  }

  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const res = await fetch(base + url, {
    method: upperMethod,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const setCookie = res.headers.get('set-cookie');

  return {
    status: res.status,
    body: await res.json(),
    cookie: setCookie && setCookie.split(';')[0],
  };
}

// 課程 API 要登入，用另一個帳號登入，避免被其他測試登出
let readerCookie;
const get = (url) => call('GET', url, { cookie: readerCookie });

before(async () => {
  const insert = appDb.prepare('INSERT INTO users (username, password_hash, role, is_active) VALUES (?, ?, ?, ?)');
  insert.run('admin1', await hashPassword('admin-pass-123'), 'admin', 1);
  insert.run('stu1', await hashPassword('student-pass-123'), 'student', 1);
  insert.run('gone', await hashPassword('disabled-pass-123'), 'student', 0);
  insert.run('reader', await hashPassword('reader-pass-123'), 'student', 1);

  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  readerCookie = (await call('POST', '/api/auth/login', { body: { username: 'reader', password: 'reader-pass-123' } })).cookie;
});

after(() => {
  server.close();
  appDb.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('登入成功後 /api/auth/me 回傳使用者，登出後失效', async () => {
  const login = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, 'student');
  assert.ok(login.cookie, '應該發 session cookie');
  assert.equal(login.body.user.password_hash, undefined, '不能回傳密碼');

  const me = await call('GET', '/api/auth/me', { cookie: login.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.body.username, 'stu1');

  await call('POST', '/api/auth/logout', { cookie: login.cookie });
  const after = await call('GET', '/api/auth/me', { cookie: login.cookie });
  assert.equal(after.status, 401);
});

test('伺服器重開後不用重新登入，登出會刪掉資料庫裡的登入狀態', async () => {
  const login = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
  const countSessions = () => appDb.prepare('SELECT COUNT(*) AS n FROM sessions').get().n;
  const before = countSessions();

  // 開一台新的伺服器（新的程式、同一個 app.db），模擬重開
  const restarted = createApp().listen(0);
  await new Promise((r) => restarted.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${restarted.address().port}/api/auth/me`, {
      headers: { Cookie: login.cookie },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).username, 'stu1');
  } finally {
    restarted.close();
  }

  await call('POST', '/api/auth/logout', { cookie: login.cookie });
  assert.equal(countSessions(), before - 1);
});

test('過期的登入狀態不能用', async () => {
  const login = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
  appDb.prepare('UPDATE sessions SET expires = ?').run(Date.now() - 1000);
  const me = await call('GET', '/api/auth/me', { cookie: login.cookie });
  assert.equal(me.status, 401);
  assert.equal(me.body.error.code, 'SESSION_EXPIRED');

  // 其他測試要用的 reader 也被弄過期了，重新登入
  readerCookie = (await call('POST', '/api/auth/login', { body: { username: 'reader', password: 'reader-pass-123' } })).cookie;
});

test('密碼錯、帳號不存在、帳號停用都回一樣的錯誤', async () => {
  const wrong = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'nope-nope' } });
  const missing = await call('POST', '/api/auth/login', { body: { username: 'nobody', password: 'nope-nope' } });
  const disabled = await call('POST', '/api/auth/login', { body: { username: 'gone', password: 'disabled-pass-123' } });
  for (const r of [wrong, missing, disabled]) {
    assert.equal(r.status, 401);
    assert.equal(r.body.error.code, 'INVALID_CREDENTIALS');
  }
});

test('帳號超過 50 字、密碼超過 72 bytes 回 400', async () => {
  const longName = await call('POST', '/api/auth/login', { body: { username: 'a'.repeat(51), password: 'student-pass-123' } });
  assert.equal(longName.status, 400);
  const longPw = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'x'.repeat(73) } });
  assert.equal(longPw.status, 400);
  // 25 個中文字 = 75 bytes，字數沒超過但 bytes 超過
  const zhPw = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: '密'.repeat(25) } });
  assert.equal(zhPw.status, 400);
  const ok = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
  assert.equal(ok.status, 200);
});

test('沒登入不能用 /api/auth/me', async () => {
  const r = await call('GET', '/api/auth/me');
  assert.equal(r.status, 401);
});

test('沒登入不能用課程 API', async () => {
  for (const url of ['/api/courses', '/api/courses/filters', '/api/courses/abc']) {
    assert.equal((await call('GET', url)).status, 401, url);
  }
});

test('課程查詢：關鍵字、篩選、分頁', async () => {
  const all = await get('/api/courses?semester=115-1&page_size=5');
  assert.equal(all.status, 200);
  assert.ok(all.body.total > 1000);
  assert.equal(all.body.items.length, 5);

  // 多選：兩個系所 + 兩個年級（同一條件內是「或」，不同條件之間是「且」）
  const depts = encodeURIComponent('資訊管理系,護理系');
  const multi = await get(`/api/courses?semester=115-1&department=${depts}&grade=1,2&page_size=100`);
  assert.equal(multi.status, 200);
  assert.ok(multi.body.total > 0);
  assert.ok(multi.body.items.every((c) => ['資訊管理系', '護理系'].includes(c.department) && [1, 2].includes(c.grade)));
  const countOf = async (dept) => (await get(`/api/courses?semester=115-1&department=${encodeURIComponent(dept)}&grade=1,2`)).body.total;
  assert.equal(multi.body.total, (await countOf('資訊管理系')) + (await countOf('護理系')));

  // 必修／選修由課別自動算出
  const req = await get(`/api/courses?semester=115-1&category=${encodeURIComponent('專業必修(系所)')}&weekday=2&page_size=50`);
  assert.ok(req.body.items.every((c) => c.course_type === '必修'));

  const kw = await get(`/api/courses?semester=115-1&keyword=${encodeURIComponent('資訊')}`);
  assert.ok(kw.body.total > 0);
});

test('課程查詢：參數格式錯誤回 400，關鍵字 % 不會變萬用字元', async () => {
  assert.equal((await get('/api/courses?semester=115-1&weekday=9')).status, 400);
  assert.equal((await get('/api/courses?semester=115-1&page_size=999')).status, 400);
  assert.equal((await get('/api/courses?semester=115-1&grade=1,abc')).status, 400);
  const pct = await get('/api/courses?semester=115-1&keyword=%25');
  assert.equal(pct.status, 200);
  assert.equal(pct.body.total, 0);
  const inj = await get(`/api/courses?semester=115-1&keyword=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(inj.body.total, 0);
});

test('單一課程與查詢條件選項', async () => {
  const list = await get('/api/courses?semester=115-1&page_size=1');
  const id = list.body.items[0].id;
  const one = await get(`/api/courses/${encodeURIComponent(id)}`);
  assert.equal(one.status, 200);
  assert.ok(Array.isArray(one.body.timeslots));

  assert.equal((await get('/api/courses/does-not-exist')).status, 404);

  const filters = await get('/api/courses/filters?semester=115-1');
  assert.equal(filters.status, 200);
  assert.ok(filters.body.departments.includes('資訊管理系'));
  assert.ok(filters.body.categories.length > 0);
});

test('一定要指定學期，學期清單可以查', async () => {
  assert.equal((await get('/api/courses')).status, 400);
  assert.equal((await get('/api/courses?semester=')).status, 400);

  // 沒指定學期時，選項以最新的學期為準
  const filters = await get('/api/courses/filters');
  assert.equal(filters.status, 200);
  assert.ok(filters.body.semesters.includes('115-1'));
  assert.equal(filters.body.semester, filters.body.semesters[0]);

  const none = await get('/api/courses?semester=999-9');
  assert.equal(none.status, 200);
  assert.equal(none.body.total, 0);
});

test('登入成功不算進嘗試次數', async () => {
  for (let i = 0; i < 7; i++) {
    const r = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
    assert.equal(r.status, 200, `第 ${i + 1} 次正確登入應該成功`);
  }
});

test('傳送的資料太大回 413，不是 500', async () => {
  const r = await call('POST', '/api/auth/login', { body: { username: 'a', password: 'x'.repeat(200000) } });
  assert.equal(r.status, 413);
});

test('課程查詢：翻頁不會重複或漏掉課程', async () => {
  const first = await get('/api/courses?semester=115-1&page_size=50');
  const total = first.body.total;
  const seen = new Set();
  for (let p = 1; (p - 1) * 50 < total; p++) {
    const r = await get(`/api/courses?semester=115-1&page_size=50&page=${p}`);
    for (const c of r.body.items) {
      assert.ok(!seen.has(c.id), `課程 ${c.id} 在不同頁重複出現`);
      seen.add(c.id);
    }
  }
  assert.equal(seen.size, total);
});

test('課程比較：依順序回傳完整資料，找不到的放 not_found', async () => {
  const list = await get('/api/courses?semester=115-1&page_size=3');
  const [a, b, c] = list.body.items.map((x) => x.id);

  const r = await get(`/api/courses/compare?ids=${c},${a},${b},${a}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items.map((x) => x.id), [c, a, b], '依傳入順序、重複的只算一次');
  assert.ok(r.body.items.every((x) => Array.isArray(x.timeslots) && 'summary' in x));
  assert.deepEqual(r.body.not_found, []);

  const missing = await get(`/api/courses/compare?ids=${a},nope123`);
  assert.equal(missing.status, 200);
  assert.deepEqual(missing.body.not_found, ['nope123']);

  const noLogin = await call('GET', `/api/courses/compare?ids=${a}`);
  assert.equal(noLogin.status, 401);
  assert.equal(noLogin.body.error.code, 'NOT_LOGGED_IN');
});

test('課程比較：參數錯誤回 400', async () => {
  for (const url of [
    '/api/courses/compare',
    '/api/courses/compare?ids=',
    '/api/courses/compare?ids=,,',
    '/api/courses/compare?ids=1,2,3,4',
    `/api/courses/compare?ids=${encodeURIComponent("1' OR '1")}`,
    '/api/courses/compare?ids=a&ids=b',
  ]) {
    const r = await get(url);
    assert.equal(r.status, 400, url);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR', url);
  }
});

test('課程查詢：節次、課別篩選與課號查詢', async () => {
  const p = await get('/api/courses?semester=115-1&weekday=1&period=13&page_size=50');
  assert.equal(p.status, 200);
  assert.ok(p.body.total > 0);
  for (const c of p.body.items) {
    const one = await get(`/api/courses/${c.id}`);
    assert.ok(one.body.timeslots.some((t) => t.weekday === 1 && t.start_period <= 13 && t.end_period >= 13), c.id);
  }
  assert.equal((await get('/api/courses?semester=115-1&period=15')).status, 400);

  const cat = await get(`/api/courses?semester=115-1&category=${encodeURIComponent('通識必修(通識)')}&page_size=50`);
  assert.ok(cat.body.total > 0);
  assert.ok(cat.body.items.every((c) => c.category === '通識必修(通識)'));

  // 課號就是 Excel 的科目代號，可以直接查到
  const no = await get('/api/courses?semester=115-1&keyword=1078');
  assert.ok(no.body.items.some((c) => c.course_no === '1078' && c.name === '人文與社會科學統計'));

  // 多選星期 + 節次：星期一或三、第 1 節
  const wp = await get('/api/courses?semester=115-1&weekday=1,3&period=1&page_size=100');
  for (const c of wp.body.items) {
    const one = await get(`/api/courses/${c.id}`);
    assert.ok(one.body.timeslots.some((t) => [1, 3].includes(t.weekday) && t.start_period <= 1), c.id);
  }
});

test('課程資料：課號都是 4 碼的科目代號', async () => {
  const { courseDb } = require('../db');
  const rows = courseDb.prepare('SELECT course_no FROM courses').all();
  assert.ok(rows.every((r) => /^\d{4}$/.test(r.course_no)));
});

test('查詢結果標示是否已預選、是否衝堂、是否停開', async () => {
  // reader 預選一門星期二 3-4 節、全 18 週的課
  const base = (await get(`/api/courses?semester=115-1&keyword=${encodeURIComponent('人文與社會科學統計')}`)).body.items[0];
  const add = await call('POST', '/api/wishlist', { cookie: readerCookie, body: { course_id: base.id } });
  assert.equal(add.status, 201);

  const same = await get(`/api/courses/${base.id}`);
  assert.equal(same.body.in_wishlist, true);
  assert.equal(same.body.conflict, false, '自己不會跟自己衝堂');

  const tue = await get('/api/courses?semester=115-1&weekday=2&period=3&page_size=50');
  const others = tue.body.items.filter((c) => c.id !== base.id);
  assert.ok(others.length > 0 && others.every((c) => c.conflict), '同時段的其他課都標示衝堂');

  const cancelled = await get(`/api/courses?semester=115-1&keyword=${encodeURIComponent('論文寫作與評論')}`);
  const stopped = cancelled.body.items.find((c) => c.restriction && c.restriction.includes('停開'));
  assert.ok(stopped && stopped.cancelled);
  const addStopped = await call('POST', '/api/wishlist', { cookie: readerCookie, body: { course_id: stopped.id } });
  assert.equal(addStopped.status, 400, '停開的課不能加入預選');

  await call('DELETE', '/api/wishlist', { cookie: readerCookie });
});

test('單週、雙週上課的課程同時段不算衝堂', async () => {
  // 嬰幼兒遊戲（單週）與 嬰幼兒教保政策與法規（雙週）都在星期六 1-4 節
  const find = async (name) => (await get(`/api/courses?semester=115-1&keyword=${encodeURIComponent(name)}`)).body.items
    .find((c) => c.time_text === '六 1-4');
  const odd = await find('嬰幼兒遊戲');
  const even = await find('嬰幼兒教保政策與法規');
  assert.ok(odd && even);
  await call('POST', '/api/wishlist', { cookie: readerCookie, body: { course_id: odd.id } });
  const res = await call('POST', '/api/wishlist', { cookie: readerCookie, body: { course_id: even.id } });
  assert.deepEqual(res.body.conflicts, []);
  assert.ok(res.body.items.every((c) => c.has_conflict === false));
  await call('DELETE', '/api/wishlist', { cookie: readerCookie });
});

// 會把 admin1 鎖 15 分鐘，所以放最後
test('同一個帳號失敗超過 5 次會被擋，其他帳號不受影響', async () => {
  let last;
  for (let i = 0; i < 6; i++) {
    last = await call('POST', '/api/auth/login', { body: { username: 'admin1', password: 'wrong-pass' } });
  }
  assert.equal(last.status, 429);

  const locked = await call('POST', '/api/auth/login', { body: { username: 'admin1', password: 'admin-pass-123' } });
  assert.equal(locked.status, 429, '被鎖住時密碼正確也不能登入');

  const other = await call('POST', '/api/auth/login', { body: { username: 'stu1', password: 'student-pass-123' } });
  assert.equal(other.status, 200, '同一個 IP 的其他帳號還是可以登入');
});
