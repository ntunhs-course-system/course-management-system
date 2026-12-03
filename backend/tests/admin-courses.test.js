const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 會改到課程資料，所以複製一份 courses.db 來測，不能動到真的
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-admin-courses-test-'));
const sourceCourseDb = ['../../database/courses.db', '../../courses.db']
  .map((p) => path.resolve(__dirname, p))
  .find((p) => fs.existsSync(p));
fs.copyFileSync(sourceCourseDb, path.join(tmpDir, 'courses.db'));
process.env.COURSE_DB_PATH = path.join(tmpDir, 'courses.db');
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
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, body: await res.json(), cookie: setCookie && setCookie.split(';')[0] };
}

async function login(username, password) {
  return (await call('POST', '/api/auth/login', { cookie: null, body: { username, password } })).cookie;
}

const NEW_COURSE = {
  name: '測試新課程',
  semester: '115-1',
  department: '資訊管理系',
  credits: 2,
  course_type: '選修',
  time_text: '二 3-4、四 1',
  classroom: 'F601、G209',
};

before(async () => {
  // 資料表直接用資料組 init_app_db.py 裡的 SQL，兩邊才不會不一樣
  const py = fs.readFileSync(path.resolve(__dirname, '../../database/init_app_db.py'), 'utf8');
  appDb.exec(py.match(/SCHEMA_SQL = """([\s\S]*?)"""/)[1]);
  appDb.exec(`INSERT INTO buildings VALUES (5, '教學大樓', 'G', 58.5, 40.5), (6, '學思樓', 'F', 43.5, 36.5)`);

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

  // 記在 app.db，重建 courses.db 之後才會加回來
  const added = appDb.prepare('SELECT data FROM added_courses WHERE course_id = ?').get(res.body.id);
  assert.equal(JSON.parse(added.data).name, '測試新課程');
  const room = appDb.prepare('SELECT building_id, floor FROM classrooms WHERE code = ?').get('F601');
  assert.deepEqual({ ...room }, { building_id: 6, floor: 6 });

  const detail = await call('GET', `/api/courses/${res.body.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.time_text, '二 3-4、四 1');
});

test('新增課程：格式錯誤回 400，不會新增', async () => {
  const before = courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get().n;
  const bad = [
    { ...NEW_COURSE, name: '' },
    { ...NEW_COURSE, credits: 'abc' },
    { ...NEW_COURSE, course_type: '通識' },
    { ...NEW_COURSE, time_text: '星期二 第三節' },
    { ...NEW_COURSE, time_text: '二 99' },
    { ...NEW_COURSE, time_text: '二 13-15' },
    { ...NEW_COURSE, id: 'X1' },
    { ...NEW_COURSE, name: '長'.repeat(201) },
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
    [`/api/admin/courses/${existingId}`, { summary: '長'.repeat(2001) }, 400, 'VALIDATION_ERROR'],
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
