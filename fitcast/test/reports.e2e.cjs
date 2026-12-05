const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { FIGURE } = require('./signup.cjs');
const { recommendationStats, weekStart } = require('../dist/admin/recommendation-stats');

test('recommendation stats count verdicts into fixed bands', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  assert.equal(weekStart(now), '2026-11-30');
  assert.equal(weekStart(new Date('2026-11-30T00:00:00Z')), '2026-11-30');
  assert.equal(weekStart(new Date('2026-11-29T23:59:00Z')), '2026-11-23');
  const row = (o) => ({ userId: 'u1', verdict: 'LIKE', eventType: 'CASUAL', temperatureC: 5, precipitation: 'NONE', score: 75, itemIds: [], createdAt: now, ...o });
  const rows = [
    row({ itemIds: ['a', 'b', 'gone'] }),
    row({ verdict: 'DISLIKE', eventType: 'PARTY', temperatureC: -3, precipitation: 'SNOW', score: null, itemIds: ['a'] }),
    row({ temperatureC: 25, score: 95, createdAt: new Date('2025-01-01T00:00:00Z') }),
    ...Array.from({ length: 7 }, (_, i) => row({ userId: 'u2', verdict: i ? 'LIKE' : 'DISLIKE' })),
  ];
  const s = recommendationStats(rows, new Map([['a', 'TSHIRT'], ['b', 'JEANS']]), [{ fromRecommendation: true, itemTypes: ['TSHIRT', 'JEANS', 'TSHIRT'] }, { fromRecommendation: false, itemTypes: ['TSHIRT'] }], now);
  assert.deepEqual(s.totals, { swipes: 10, likes: 8, dislikes: 2, users: 2, usersWithModel: 0, savedOutfits: 2, savedFromRecommendations: 1 });
  assert.equal(s.weekly.length, 12);
  assert.equal(s.weekly.at(-1).weekStart, '2026-11-30');
  assert.equal(s.weekly.reduce((n, w) => n + w.likes + w.dislikes, 0), 9);
  assert.deepEqual(s.byTemperature.map((b) => [b.likes, b.dislikes]), [[0, 1], [7, 1], [0, 0], [1, 0]]);
  assert.deepEqual(s.byPrecipitation.find((b) => b.key === 'SNOW'), { key: 'SNOW', likes: 0, dislikes: 1 });
  assert.equal(s.unscored, 1);
  assert.equal(s.byScore.reduce((n, b) => n + b.likes + b.dislikes, 0), 9);
  assert.deepEqual(s.byOccasion[0], { key: 'CASUAL', likes: 8, dislikes: 1 });
  assert.deepEqual(s.byGarmentType, [{ key: 'TSHIRT', likes: 1, dislikes: 1 }, { key: 'JEANS', likes: 1, dislikes: 0 }]);
  assert.deepEqual(s.savedByGarmentType, [{ key: 'TSHIRT', fromRecommendation: 1, manual: 1 }, { key: 'JEANS', fromRecommendation: 1, manual: 0 }]);
  assert.equal(recommendationStats([...rows, row({ userId: 'u2' })], new Map(), [], now).totals.usersWithModel, 1);
});

test('problem reports: users send them about their own items, admins list them and change status', async () => {
  const prisma = new PrismaClient();
  const server = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '3108' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  server.stdout.on('data', (c) => { out += c; });
  server.stderr.on('data', (c) => { out += c; });
  const base = 'http://127.0.0.1:3108';
  const email = `reports-${randomUUID()}@example.com`;
  const otherEmail = `reports-other-${randomUUID()}@example.com`;
  const call = (method, path, token, body) => fetch(base + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const register = async (address) => (await (await call('POST', '/auth/register', null, { email: address, password: randomUUID(), ...FIGURE })).json());
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(out);
      try { ready = (await call('GET', '/users/me')).status === 401; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
    assert.ok(ready, out);
    const me = await register(email);
    const other = await register(otherEmail);
    const mine = await prisma.wardrobeItem.create({ data: { userId: me.user.id, type: 'TSHIRT', dominantColor: 'blue', fitTag: 'GOOD', imageUrl: 'https://example.com/a.jpg' } });
    const theirs = await prisma.wardrobeItem.create({ data: { userId: other.user.id, type: 'JEANS', dominantColor: 'black', fitTag: 'GOOD', imageUrl: 'https://example.com/b.jpg' } });
    const good = { kind: 'FITTING_3D', message: 'The sleeve goes through the arm', page: '/fitting', itemIds: [mine.id], context: { figureId: 'figure-03', view: 'front', heightCm: 176, sample: false } };

    assert.equal((await call('POST', '/reports', null, good)).status, 401);
    for (const bad of [
      { ...good, kind: 'NOPE' }, { ...good, message: ' a ' }, { ...good, message: 'x'.repeat(1001) },
      { ...good, page: 'https://evil.example/x' }, { ...good, page: '/looks?token=1' },
      { ...good, itemIds: [theirs.id] }, { ...good, itemIds: ['not-a-uuid'] },
      { ...good, context: { nested: { a: 1 } } }, { ...good, context: { long: 'x'.repeat(201) } }, { ...good, context: { 'bad key': 1 } },
      { ...good, context: Object.fromEntries(Array.from({ length: 13 }, (_, i) => ['k' + i, i])) },
    ]) assert.equal((await call('POST', '/reports', me.accessToken, bad)).status, 400, JSON.stringify(bad).slice(0, 120));

    const created = await call('POST', '/reports', me.accessToken, { ...good, userId: other.user.id, status: 'RESOLVED' });
    assert.equal(created.status, 201);
    const report = await created.json();
    assert.equal(report.status, 'OPEN');
    const stored = await prisma.problemReport.findUnique({ where: { id: report.id } });
    assert.equal(stored.userId, me.user.id);
    assert.deepEqual(stored.itemIds, [mine.id]);
    assert.deepEqual(stored.context, good.context);
    const listMine = await (await call('GET', '/reports/mine', me.accessToken)).json();
    assert.deepEqual(listMine.map((r) => r.id), [report.id]);
    assert.deepEqual(await (await call('GET', '/reports/mine', other.accessToken)).json(), []);

    for (const [method, path, body] of [['GET', '/admin/reports'], ['GET', '/admin/recommendations/stats'], ['PATCH', `/admin/reports/${report.id}`, { status: 'RESOLVED' }]]) {
      assert.equal((await call(method, path, null, body)).status, 401);
      assert.equal((await call(method, path, me.accessToken, body)).status, 403);
    }

    execFileSync(process.execPath, ['--env-file=.env', 'scripts/set-admin.cjs', otherEmail], { stdio: 'pipe' });
    const admin = other.accessToken;
    const listed = await (await call('GET', '/admin/reports?status=OPEN', admin)).json();
    const row = listed.reports.find((r) => r.id === report.id);
    assert.ok(row);
    assert.equal(row.user.email, email);
    assert.ok(!('passwordHash' in row.user));
    assert.deepEqual(row.items.map((i) => i.id), [mine.id]);
    assert.ok(listed.counts.OPEN >= 1);
    assert.equal((await call('GET', '/admin/reports?status=WHATEVER', admin)).status, 400);
    assert.equal((await call('PATCH', `/admin/reports/${report.id}`, admin, { status: 'DONE' })).status, 400);
    assert.equal((await call('PATCH', `/admin/reports/${randomUUID()}`, admin, { status: 'RESOLVED' })).status, 404);
    const overviewBefore = (await (await call('GET', '/admin/overview', admin)).json()).openReports;
    assert.equal((await call('PATCH', `/admin/reports/${report.id}`, admin, { status: 'RESOLVED' })).status, 200);
    const changed = await prisma.problemReport.findUnique({ where: { id: report.id } });
    assert.equal(changed.status, 'RESOLVED');
    assert.equal(changed.statusChangedById, other.user.id);
    assert.ok(changed.statusChangedAt);
    assert.equal((await (await call('GET', '/admin/overview', admin)).json()).openReports, overviewBefore - 1);
    const resolved = await (await call('GET', '/admin/reports?status=RESOLVED', admin)).json();
    assert.equal(resolved.reports.find((r) => r.id === report.id).statusChangedBy.email, otherEmail);

    await prisma.wardrobeItem.delete({ where: { id: mine.id } });
    const afterDelete = (await (await call('GET', '/admin/reports', admin)).json()).reports.find((r) => r.id === report.id);
    assert.equal(afterDelete.items.length, 0);
    assert.equal(afterDelete.missingItems, 1);

    const statsResponse = await call('GET', '/admin/recommendations/stats', admin);
    assert.equal(statsResponse.status, 200);
    const stats = await statsResponse.json();
    assert.equal(stats.totals.swipes, await prisma.outfitFeedback.count());
    assert.equal(stats.totals.likes, await prisma.outfitFeedback.count({ where: { verdict: 'LIKE' } }));
    assert.equal(stats.weekly.length, 12);

    const { itemIds, ...plain } = good;
    for (let i = 1; i < 20; i++) assert.equal((await call('POST', '/reports', me.accessToken, plain)).status, 201);
    assert.equal((await call('POST', '/reports', me.accessToken, plain)).status, 429);
    assert.equal((await call('POST', '/reports', admin, plain)).status, 201);
  } finally {
    server.kill();
    await prisma.user.deleteMany({ where: { email: { in: [email, otherEmail] } } });
    await prisma.$disconnect();
  }
});
