const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 課程資料庫在記憶體中，測試怎麼改都不會動到 courses.json；app.db 用暫存檔
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-admin-courses-test-'));
process.env.APP_DB_PATH = path.join(tmpDir, 'app.db');
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

const { courseDb, appDb } = require('../db');
const { hashPassword } = require('../middleware/auth');
const { createApp } = require('../app');

let server;
let base;
let admin;
let student;
let existingId; // 來源資料裡本來就有的課

async function call(method, url, { body, cookie = admin } = {}) {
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

async function login(username, password) {
  return (await call('POST', '/api/auth/login', { cookie: null, body: { username, password } })).cookie;
}

const NEW_COURSE = {
  name: '測試新課程',
  semester: '115-1',
  department: '資訊管理系',
  credits: 2,
  category: '專業選修(系所)',
  time_text: '二 3-4、四 1',
  classroom: 'F601、G209',
};

before(async () => {
  const insert = appDb.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)');
  insert.run('boss', await hashPassword('boss-pass-123'), 'admin');
  insert.run('stu1', await hashPassword('stu1-pass-123'), 'student');

  existingId = courseDb.prepare('SELECT id FROM courses ORDER BY id LIMIT 1').get().id;

  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login('boss', 'boss-pass-123');
  student = await login('stu1', 'stu1-pass-123');
});

after(() => {
  server.close();
  courseDb.close();
  appDb.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('沒登入回 401，學生回 403，課程不會被改', async () => {
  const before = courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n;
  const requests = [
    ['POST', '/api/admin/courses', NEW_COURSE],
    ['PATCH', `/api/admin/courses/${existingId}`, { teachers: '駭客' }],
    ['DELETE', `/api/admin/courses/${existingId}`],
  ];
  for (const [method, url, body] of requests) {
    assert.equal((await call(method, url, { body, cookie: null })).status, 401, `${method} ${url}`);
    const res = await call(method, url, { body, cookie: student });
    assert.equal(res.status, 403, `${method} ${url}`);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  }
  assert.equal(courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n, before);
  assert.notEqual(courseDb.prepare('SELECT teachers FROM courses WHERE id = ?').get(existingId).teachers, '駭客');
});

test('新增課程：回 201，id 是 A 開頭，時段和教室都建好，查得到', async () => {
  const res = await call('POST', '/api/admin/courses', { body: NEW_COURSE });
  assert.equal(res.status, 201);
  assert.match(res.body.id, /^A\d{5}$/);
  assert.equal(res.body.name, '測試新課程');
  assert.equal(res.body.grade, null, '沒給的欄位是 null');
  assert.deepEqual(res.body.timeslots, [
    { weekday: 2, start_period: 3, end_period: 4 },
    { weekday: 4, start_period: 1, end_period: 1 },
  ]);

  assert.equal(res.body.weeks, '全18週', '沒給週次預設全 18 週');

  // 記在 app.db，重建課程資料庫之後才會加回來
  const added = appDb.prepare('SELECT data FROM added_courses WHERE course_id = ?').get(res.body.id);
  assert.equal(JSON.parse(added.data).name, '測試新課程');

  const detail = await call('GET', `/api/courses/${res.body.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.time_text, '二 3-4、四 1');
});

test('新增課程：格式錯誤回 400，不會新增', async () => {
  const before = courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n;
  const bad = [
    { ...NEW_COURSE, name: '' },
    { ...NEW_COURSE, credits: 'abc' },
    { ...NEW_COURSE, category: '通識' },
    { ...NEW_COURSE, course_type: '必修' },
    { ...NEW_COURSE, time_text: '星期二 第三節' },
    { ...NEW_COURSE, time_text: '二 99' },
    { ...NEW_COURSE, time_text: '二 13-15' },
    { ...NEW_COURSE, id: 'X1' },
    { ...NEW_COURSE, name: '長'.repeat(101) },
    { ...NEW_COURSE, weeks: '第0~20週' },
    { ...NEW_COURSE, semester: '115學年' },
    { ...NEW_COURSE, division: '夜校' },
    (({ semester, ...rest }) => rest)(NEW_COURSE),
    [NEW_COURSE],
  ];
  for (const body of bad) {
    const res = await call('POST', '/api/admin/courses', { body });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n, before);
  assert.equal(appDb.prepare('SELECT COUNT(*) AS n FROM added_courses').get().n, 1, '只有上一個測試新增的');
});

test('修改課程：只改有傳的欄位，時段跟著更新，記在 course_overrides', async () => {
  const original = courseDb.prepare('SELECT * FROM courses WHERE id = ?').get(existingId);
  const res = await call('PATCH', `/api/admin/courses/${existingId}`, {
    body: { classroom: 'G209', time_text: '五 6-7', teachers: '王小明' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.classroom, 'G209');
  assert.equal(res.body.teachers, '王小明');
  assert.equal(res.body.name, original.name, '沒傳的欄位不變');
  assert.deepEqual(res.body.timeslots, [{ weekday: 5, start_period: 6, end_period: 7 }]);

  const overrides = appDb.prepare(
    'SELECT field_name, new_value FROM course_overrides WHERE course_id = ? ORDER BY field_name'
  ).all(existingId).map((r) => [r.field_name, r.new_value]);
  assert.deepEqual(overrides, [['classroom', 'G209'], ['teachers', '王小明'], ['time_text', '五 6-7']]);

  const detail = await call('GET', `/api/courses/${existingId}`);
  assert.equal(detail.body.teachers, '王小明');
});

test('修改課程：錯誤情況', async () => {
  const cases = [
    [`/api/admin/courses/${existingId}`, {}, 400, 'VALIDATION_ERROR'],
    [`/api/admin/courses/${existingId}`, { name: null }, 400, 'VALIDATION_ERROR'],
    [`/api/admin/courses/${existingId}`, { time_text: '五 15' }, 400, 'VALIDATION_ERROR'],
    [`/api/admin/courses/${existingId}`, { id: 'X1' }, 400, 'VALIDATION_ERROR'],
    [`/api/admin/courses/${existingId}`, { summary: '長'.repeat(3001) }, 400, 'VALIDATION_ERROR'],
    ['/api/admin/courses/not-exist-999', { teachers: 'x' }, 404, 'NOT_FOUND'],
    ['/api/admin/courses/bad%20id', { teachers: 'x' }, 400, 'VALIDATION_ERROR'],
  ];
  for (const [url, body, status, code] of cases) {
    const res = await call('PATCH', url, { body });
    assert.equal(res.status, status, `${url} ${JSON.stringify(body).slice(0, 40)}`);
    assert.equal(res.body.error.code, code);
  }
  assert.equal(courseDb.prepare('SELECT teachers FROM courses WHERE id = ?').get(existingId).teachers, '王小明');
});

test('刪除來源資料的課：從預選清單移除，記在 deleted_courses', async () => {
  const stuId = appDb.prepare("SELECT id FROM users WHERE username = 'stu1'").get().id;
  appDb.prepare('INSERT INTO wishlist (user_id, course_id) VALUES (?, ?)').run(stuId, existingId);

  const res = await call('DELETE', `/api/admin/courses/${existingId}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { deleted: existingId, removed_from_wishlists: 1 });

  assert.equal((await call('GET', `/api/courses/${existingId}`)).status, 404);
  assert.equal(courseDb.prepare('SELECT COUNT(*) AS n FROM course_timeslots WHERE course_id = ?').get(existingId).n, 0);
  assert.ok(appDb.prepare('SELECT 1 FROM deleted_courses WHERE course_id = ?').get(existingId));
  assert.equal(appDb.prepare('SELECT COUNT(*) AS n FROM course_overrides WHERE course_id = ?').get(existingId).n, 0);

  assert.equal((await call('DELETE', `/api/admin/courses/${existingId}`)).status, 404, '刪過的再刪是 404');
});

test('刪除管理者新增的課：從 added_courses 拿掉，不用記在 deleted_courses', async () => {
  const created = (await call('POST', '/api/admin/courses', { body: { ...NEW_COURSE, name: '要刪的課' } })).body;
  const res = await call('DELETE', `/api/admin/courses/${created.id}`);
  assert.equal(res.status, 200);
  assert.equal(appDb.prepare('SELECT COUNT(*) AS n FROM added_courses WHERE course_id = ?').get(created.id).n, 0);
  assert.equal(appDb.prepare('SELECT COUNT(*) AS n FROM deleted_courses WHERE course_id = ?').get(created.id).n, 0);
});

test('修改上課週次：週次遮罩跟著更新', async () => {
  const id = courseDb.prepare("SELECT id FROM courses WHERE weeks = '全18週' LIMIT 1").get().id;
  const res = await call('PATCH', `/api/admin/courses/${id}`, { body: { weeks: '第1~3,5週' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.weeks, '第1~3,5週');
  assert.equal(res.body.weeks_mask, 0b10111);
});

test('批次匯入：dry_run 只檢查，正式匯入會略過錯誤的列', async () => {
  const rows = [
    { ...NEW_COURSE, name: '匯入課程一' },
    { ...NEW_COURSE, name: '匯入課程二', weeks: '第1~9週' },
    { ...NEW_COURSE, name: '', credits: 2 },
  ];
  const before = courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n;

  const dry = await call('POST', '/api/admin/courses/import?dry_run=1', { body: { rows } });
  assert.equal(dry.status, 200);
  assert.deepEqual({ ...dry.body, errors: dry.body.errors.map((e) => e.row) }, { total: 3, valid: 2, imported: 0, errors: [3] });
  assert.equal(courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n, before, 'dry_run 不寫入');

  const real = await call('POST', '/api/admin/courses/import', { body: { rows } });
  assert.equal(real.body.imported, 2);
  assert.equal(courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n, before + 2);

  const student403 = await call('POST', '/api/admin/courses/import', { body: { rows }, cookie: student });
  assert.equal(student403.status, 403);
  const empty = await call('POST', '/api/admin/courses/import', { body: { rows: [] } });
  assert.equal(empty.status, 400);
});

test('重建課程資料庫時，管理者的新增、修改、刪除都會套回去', () => {
  const { buildCourseDb } = require('../../database/build');
  const { db } = buildCourseDb(appDb);
  const count = (sql, ...p) => db.prepare(sql).get(...p).n;
  assert.equal(count('SELECT COUNT(*) AS n FROM courses WHERE id = ?', existingId), 0, '刪除的課不會復活');
  assert.equal(count("SELECT COUNT(*) AS n FROM courses WHERE name LIKE '匯入課程%'"), 2, '新增 / 匯入的課會加回來');
  assert.equal(
    count('SELECT COUNT(*) AS n FROM courses WHERE id = ? AND weeks = ?', ...[courseDb.prepare("SELECT id FROM courses WHERE weeks = '第1~3,5週'").get().id, '第1~3,5週']),
    1, '修改的欄位會套回去',
  );
  db.close();
});
