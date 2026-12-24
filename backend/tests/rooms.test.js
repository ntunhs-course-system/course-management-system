const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-rooms-test-'));
process.env.APP_DB_PATH = path.join(tmpDir, 'app.db');
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

const { appDb } = require('../db');
const { hashPassword } = require('../middleware/auth');
const { createApp } = require('../app');

let server;
let base;
let cookie;

/** 發 GET 請求；withCookie = false 時模擬沒登入 */
async function get(url, withCookie = true) {
  const res = await fetch(base + url, { headers: withCookie ? { Cookie: cookie } : {} });
  return { status: res.status, body: await res.json() };
}

before(async () => {
  appDb.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
    .run('roomer', await hashPassword('roomer-pass-123'), 'student');
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'roomer', password: 'roomer-pass-123' }),
  });
  cookie = res.headers.get('set-cookie').split(';')[0];
});

after(() => {
  server.close();
  appDb.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('教室 API 要先登入', async () => {
  for (const url of ['/api/rooms/buildings', '/api/rooms?codes=F601']) {
    assert.equal((await get(url, false)).status, 401, url);
  }
});

test('GET /api/rooms/buildings 依編號回傳 14 棟大樓與座標', async () => {
  const res = await get('/api/rooms/buildings');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((b) => b.id), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.ok(res.body.every((b) => b.x > 0 && b.y > 0));
});

test('GET /api/rooms?codes= 回傳大樓與樓層，重複的只算一次', async () => {
  const res = await get(`/api/rooms?codes=${encodeURIComponent('F601、IB01、F601、C303、校外實習')}`);
  assert.equal(res.status, 200);
  const byCode = Object.fromEntries(res.body.items.map((r) => [r.code, r]));
  assert.deepEqual(Object.keys(byCode), ['F601', 'IB01', 'C303', '校外實習']);
  assert.equal(byCode.F601.building_name, '學思樓');
  assert.equal(byCode.F601.floor, 6);
  assert.equal(byCode.IB01.building_name, '樂育樓', 'IB 開頭算樂育樓');
  assert.equal(byCode.IB01.floor, null);
  assert.equal(byCode.C303.has_location, false, 'C 開頭沒有對應大樓');
  assert.equal(byCode['校外實習'].room_type, 'special');
});

test('教室參數錯誤回 400', async () => {
  const tooMany = Array.from({ length: 11 }, (_, i) => `F${100 + i}`).join('、');
  for (const url of ['/api/rooms', '/api/rooms?codes=', `/api/rooms?codes=${tooMany}`, `/api/rooms?codes=${'F'.repeat(21)}`]) {
    const res = await get(url);
    assert.equal(res.status, 400, url);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});
