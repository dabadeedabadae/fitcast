const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { FIGURE } = require('./signup.cjs');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const DAY = 24 * 3600_000;
const hourIso = (ms) => new Date(ms).toISOString().slice(0, 16);

function mockOpenMeteo() {
  const start = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const hours = Array.from({ length: 16 * 24 }, (_, i) => start + i * 3600_000);
  const days = Array.from({ length: 16 }, (_, i) => new Date(start + i * DAY).toISOString().slice(0, 10));
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (url.pathname === '/geo') return res.end(JSON.stringify({ results: [{ name: 'Testville', country: 'Testland', latitude: 10, longitude: 20, timezone: 'UTC' }] }));
    res.end(JSON.stringify({
      utc_offset_seconds: 0,
      current: { time: hourIso(Date.now()), temperature_2m: 18, weather_code: 1 },
      hourly: { time: hours.map(hourIso), temperature_2m: hours.map(() => 18), weather_code: hours.map(() => 1) },
      daily: { time: days, weather_code: days.map(() => 1), temperature_2m_max: days.map(() => 20), temperature_2m_min: days.map(() => 14), precipitation_probability_max: days.map(() => 5) },
    }));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

const freshness = (o) => (o.breakdown.factors ?? []).find((f) => f.key === 'freshness');

test('"Wore it today": the worn items get the freshness factor in the next recommendations', async () => {
  const serviceUrl = process.env.RECOMMENDATION_SERVICE_URL;
  assert.ok(serviceUrl, 'RECOMMENDATION_SERVICE_URL must point at a running recommendation-service');
  const mock = await mockOpenMeteo();
  const server = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, PORT: '3107', OPEN_METEO_GEOCODING_URL: `http://127.0.0.1:${mock.port}/geo`, OPEN_METEO_FORECAST_URL: `http://127.0.0.1:${mock.port}/forecast` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  server.stdout.on('data', (c) => { out += c; });
  server.stderr.on('data', (c) => { out += c; });
  const base = 'http://127.0.0.1:3107';
  const prisma = new PrismaClient();
  const email = `worn-${randomUUID()}@example.com`;
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(out);
      try { ready = (await fetch(base + '/outfits')).status === 401; } catch {}
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, out);
    const reg = await fetch(base + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: randomUUID(), ...FIGURE }) });
    const token = (await reg.json()).accessToken;
    const json = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const send = (method, path, body) => fetch(base + path, { method, headers: json, body: JSON.stringify(body) });
    await send('PATCH', '/users/me', { city: 'Testville' });
    const add = async (type, dominantColor) => {
      const f = new FormData();
      Object.entries({ type, dominantColor, fitTag: 'GOOD' }).forEach(([k, v]) => f.append(k, v));
      f.append('image', new Blob([PNG], { type: 'image/png' }), 'x.png');
      const r = await fetch(base + '/wardrobe', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: f });
      assert.equal(r.status, 201, await r.clone().text());
      return (await r.json()).id;
    };
    for (const [t, c] of [['TSHIRT', 'white'], ['TSHIRT', 'navy'], ['TSHIRT', 'gray'], ['JEANS', 'blue'], ['PANTS', 'black'],
      ['PANTS', 'beige'], ['SHOES', 'white']]) await add(t, c);
    const recommend = async () => {
      const r = await send('POST', '/recommendations', { eventType: 'CASUAL', limit: 10 });
      assert.equal(r.status, 200, await r.clone().text());
      return r.json();
    };

    assert.equal((await fetch(base + '/outfits/worn', { method: 'POST' })).status, 401);
    assert.equal((await send('POST', '/outfits/worn', { itemIds: [] })).status, 400);
    assert.equal((await send('POST', '/outfits/worn', { itemIds: ['not-a-uuid'] })).status, 400);
    assert.equal((await send('POST', '/outfits/worn', { itemIds: [randomUUID()] })).status, 404);

    const r1 = await recommend();
    assert.equal(r1.status, 'OK');
    assert.ok(r1.outfits.length >= 3, String(r1.outfits.length));
    assert.ok(r1.outfits.every((o) => !freshness(o)), 'nothing was worn yet');

    const saved = r1.outfits[0];
    const s = await send('POST', '/outfits', { eventType: 'CASUAL', itemIds: saved.items.map((i) => i.id) });
    assert.equal(s.status, 201, await s.clone().text());
    assert.ok((await recommend()).outfits.every((o) => !freshness(o)), 'saving is not wearing');

    const worn = r1.outfits[0];
    const wornIds = worn.items.map((i) => i.id);
    for (let i = 0; i < 2; i++) {
      const w = await send('POST', '/outfits/worn', { itemIds: wornIds });
      assert.equal(w.status, 201, await w.clone().text());
      assert.deepEqual((await w.json()).itemIds, [...wornIds].sort());
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    assert.equal(await prisma.wornOutfit.count({ where: { userId: user.id } }), 1);

    const wornClothes = new Set(worn.items.filter((i) => i.type !== 'SHOES').map((i) => i.id));
    const r2 = await recommend();
    const withWorn = r2.outfits.filter((o) => o.items.some((i) => wornClothes.has(i.id)));
    const without = r2.outfits.filter((o) => !o.items.some((i) => wornClothes.has(i.id)));
    assert.ok(withWorn.length > 0, 'some outfits reuse the worn items');
    for (const o of withWorn) {
      const f = freshness(o);
      assert.ok(f, `worn items, no freshness: ${JSON.stringify(o.breakdown)}`);
      assert.ok(f.points < 0 && /worn this week/.test(f.note), JSON.stringify(f));
    }
    for (const o of without) assert.ok(!freshness(o), 'items not worn have no freshness');

    await prisma.wornOutfit.updateMany({ where: { userId: user.id }, data: { wornOn: new Date(Date.now() - 8 * DAY) } });
    assert.ok((await recommend()).outfits.every((o) => !freshness(o)), 'worn 8 days ago is not this week');
  } finally {
    server.kill();
    mock.server.close();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
});
