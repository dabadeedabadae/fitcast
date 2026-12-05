const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { FIGURE } = require('./signup.cjs');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('wardrobe CRUD is per-owner and validates input', async () => {
  const prisma = new PrismaClient();
  const server = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, PORT: '3103', RECOMMENDATION_SERVICE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  server.stdout.on('data', (c) => { out += c; });
  server.stderr.on('data', (c) => { out += c; });
  const base = 'http://127.0.0.1:3103';
  const emails = [`wardrobe-a-${randomUUID()}@example.com`, `wardrobe-b-${randomUUID()}@example.com`];
  const password = randomUUID();
  const auth = (t) => ({ Authorization: `Bearer ${t}` });
  const form = (fields, image = PNG, type = 'image/png') => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    if (image) f.append('image', new Blob([image], { type }), 'shirt.png');
    return f;
  };
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(out);
      try { ready = (await fetch(base + '/wardrobe')).status === 401; } catch {}
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, out);
    const tokens = [];
    for (const email of emails) {
      const r = await fetch(base + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, ...FIGURE }) });
      assert.equal(r.status, 201);
      tokens.push((await r.json()).accessToken);
    }
    const [a, b] = tokens;
    const post = (fd, t = a) => fetch(base + '/wardrobe', { method: 'POST', headers: auth(t), body: fd });

    assert.equal((await post(form({ type: 'TSHIRT', dominantColor: 'red', fitTag: 'GOOD' }, Buffer.from('<?php echo 1;'), 'image/png'))).status, 400);
    assert.equal((await post(form({ type: 'CAPE', dominantColor: 'red', fitTag: 'GOOD' }))).status, 400);
    assert.equal((await post(form({ type: 'TSHIRT', dominantColor: '#ff0000', fitTag: 'GOOD' }))).status, 400);
    assert.equal((await fetch(base + '/wardrobe', { method: 'POST', body: form({ type: 'TSHIRT', dominantColor: 'red', fitTag: 'GOOD' }) })).status, 401);

    const created = await post(form({ type: 'TSHIRT', dominantColor: ' Grey ', fitTag: 'GOOD' }));
    assert.equal(created.status, 201, await created.clone().text());
    const item = await created.json();
    assert.equal(item.dominantColor, 'gray');
    assert.match(item.imageUrl, /^\/uploads\/wardrobe\/[0-9a-f-]{36}\.png$/);
    assert.equal((await fetch(base + item.imageUrl)).status, 200);
    assert.ok(!('userId' in item));
    await post(form({ type: 'JEANS', dominantColor: 'navy', fitTag: 'LOOSE' }));

    const listA = await (await fetch(base + '/wardrobe', { headers: auth(a) })).json();
    assert.equal(listA.length, 2);
    assert.deepEqual(await (await fetch(base + '/wardrobe', { headers: auth(b) })).json(), []);

    const patchAs = (t, body, id = item.id) => fetch(base + '/wardrobe/' + id, { method: 'PATCH', headers: { ...auth(t), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await patchAs(b, { fitTag: 'TIGHT' })).status, 404);
    assert.equal((await fetch(base + '/wardrobe/' + item.id, { method: 'DELETE', headers: auth(b) })).status, 404);
    assert.equal((await patchAs(a, { fitTag: 'TIGHT' }, 'not-a-uuid')).status, 400);
    const patched = await patchAs(a, { fitTag: 'TIGHT', userId: randomUUID() });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).fitTag, 'TIGHT');

    const P = (x, y) => ({ x, y });
    const names = ['neck_left', 'neck_right', 'neck_bottom', 'shoulder_left', 'shoulder_right', 'armpit_left', 'armpit_right', 'cuff_left_top', 'cuff_left_bottom', 'cuff_right_top', 'cuff_right_bottom', 'hem_left', 'hem_right'];
    const pkg = (over = {}) => ({
      version: 1, category: 'tshirt', baseColor: '#AA3344', maskQuality: 'ok', landmarkStatus: 'ok', anchorIssues: [], needsReview: false, provider: 'u2netp',
      anchors: { width: 400, height: 500, points: Object.fromEntries(names.map((n, i) => [n, P(100 + i * 10, 100 + i * 20)])), rows: [0, 1, 2, 3].map((i) => ({ left: P(100, 400 - i * 50), right: P(300, 400 - i * 50) })) },
      ...over,
    });
    const with3d = (p, type = 'TSHIRT', texture = PNG) => { const f = form({ type, dominantColor: 'red', fitTag: 'GOOD', garment3d: JSON.stringify(p) }); if (texture) f.append('texture', new Blob([texture], { type: 'image/png' }), 't.png'); return f; };
    const ok3d = await post(with3d(pkg()));
    assert.equal(ok3d.status, 201, await ok3d.clone().text());
    const item3d = await ok3d.json();
    assert.equal(item3d.garment3d.needsReview, false);
    assert.equal(item3d.garment3d.baseColor, '#aa3344');
    assert.match(item3d.textureUrl, /^\/uploads\/wardrobe\/[0-9a-f-]{36}\.png$/);
    const forced = await (await post(with3d(pkg({ landmarkStatus: 'uncertain', needsReview: false })))).json();
    assert.equal(forced.garment3d.needsReview, true, 'server must not trust needsReview=false with uncertain points');
    const bad = [
      pkg({ anchors: { ...pkg().anchors, points: { ...pkg().anchors.points, hem_left: P(99999, 1) } } }),
      pkg({ anchors: { ...pkg().anchors, points: { ...pkg().anchors.points, extra: P(1, 1) } } }),
      pkg({ baseColor: 'red' }),
      pkg({ version: 2 }),
    ];
    for (const b of bad) assert.equal((await post(with3d(b))).status, 400, JSON.stringify(b).slice(0, 80));
    assert.equal((await post(form({ type: 'TSHIRT', dominantColor: 'red', fitTag: 'GOOD', garment3d: '{not json' }))).status, 400);
    assert.equal((await post(with3d(pkg(), 'TSHIRT', null))).status, 400, 'package without texture');
    assert.equal((await post(with3d(pkg(), 'JEANS'))).status, 400, 'package only for t-shirts');
    assert.equal((await post(with3d(pkg(), 'TSHIRT', Buffer.from('nope')))).status, 400, 'texture bytes are checked');
    const okTop = await post(with3d(pkg({ category: 'top' }), 'SHIRT'));
    assert.equal(okTop.status, 201, await okTop.clone().text());
    assert.equal((await okTop.json()).garment3d.category, 'top');
    for (const t of ['HOODIE', 'SWEATER', 'BLAZER', 'JACKET', 'COAT']) assert.equal((await post(with3d(pkg({ category: 'top' }), t))).status, 201, `top package for ${t}`);
    assert.equal((await post(with3d(pkg({ category: 'top' }), 'TSHIRT'))).status, 400, 'long-sleeve package not for a T-shirt');
    assert.equal((await post(with3d(pkg(), 'SHIRT'))).status, 400, 'T-shirt package not for a shirt');
    assert.equal((await post(with3d(pkg({ category: 'dress' }), 'SHIRT'))).status, 400, 'unknown category');
    const userPts = await (await post(with3d(pkg({ category: 'top', pointsSource: 'user' }), 'HOODIE'))).json();
    assert.equal(userPts.garment3d.pointsSource, 'user', 'points placed by the person are kept as such');
    assert.equal(item3d.garment3d.pointsSource, 'auto', 'older packages default to estimator points');
    assert.equal((await post(with3d(pkg({ category: 'top', pointsSource: 'robot' }), 'SHIRT'))).status, 400, 'unknown points source');
    const topRows = await (await fetch(base + '/wardrobe', { headers: auth(a) })).json();
    for (const r of topRows.filter((x) => x.garment3d?.category === 'top')) await fetch(base + '/wardrobe/' + r.id, { method: 'DELETE', headers: auth(a) });
    const pnames = ['waist_left', 'waist_right', 'crotch', 'hip_left', 'hip_right', 'hem_left_outer', 'hem_left_inner', 'hem_right_inner', 'hem_right_outer'];
    const ppkg = (over = {}, anchorsOver = {}) => ({
      version: 1, category: 'pants', baseColor: '#334455', maskQuality: 'ok', landmarkStatus: 'ok', anchorIssues: [], needsReview: false, provider: 'u2netp',
      anchors: { width: 400, height: 500, points: Object.fromEntries(pnames.map((n, i) => [n, P(100 + i * 20, 50 + i * 40)])),
        seat: [0, 1, 2, 3, 4].map((i) => ({ left: P(100, 200 - i * 30), right: P(300, 200 - i * 30) })),
        legLeft: [...Array(9).keys()].map((i) => ({ outer: P(100, 200 + i * 30), inner: P(190, 200 + i * 30) })),
        legRight: [...Array(9).keys()].map((i) => ({ inner: P(210, 200 + i * 30), outer: P(300, 200 + i * 30) })), ...anchorsOver },
      ...over,
    });
    const okPants = await post(with3d(ppkg(), 'PANTS'));
    assert.equal(okPants.status, 201, await okPants.clone().text());
    const pantsItem = await okPants.json();
    assert.equal(pantsItem.garment3d.category, 'pants');
    assert.equal((await post(with3d(ppkg(), 'JEANS'))).status, 201, 'trousers package is valid for jeans');
    assert.equal((await post(with3d(ppkg(), 'TSHIRT'))).status, 400, 'trousers package not for a T-shirt');
    assert.equal((await post(with3d(ppkg({}, { seat: [] }), 'PANTS'))).status, 400, 'wrong number of seat rows');
    assert.equal((await post(with3d(ppkg({}, { rows: [] }), 'PANTS'))).status, 400, 'extra anchor field');
    assert.equal((await post(with3d(ppkg({ pointsSource: 'user' }), 'PANTS'))).status, 400, 'no manual points for trousers yet');
    const pantsRows = await (await fetch(base + '/wardrobe', { headers: auth(a) })).json();
    for (const r of pantsRows.filter((x) => x.garment3d?.category === 'pants')) await fetch(base + '/wardrobe/' + r.id, { method: 'DELETE', headers: auth(a) });

    const texFile = join(process.cwd(), item3d.textureUrl);
    assert.ok(existsSync(texFile));
    assert.equal((await fetch(base + '/wardrobe/' + item3d.id, { method: 'DELETE', headers: auth(a) })).status, 200);
    assert.ok(!existsSync(texFile), 'texture removed with the item');
    await fetch(base + '/wardrobe/' + forced.id, { method: 'DELETE', headers: auth(a) });

    const plain = await post(form({ type: 'SWEATER', dominantColor: 'green', colorHex: ' #2E8B57 ', fitTag: 'GOOD' }, null));
    assert.equal(plain.status, 201, await plain.clone().text());
    const plainItem = await plain.json();
    assert.equal(plainItem.imageUrl, null);
    assert.equal(plainItem.colorHex, '#2e8b57');
    assert.equal(plainItem.dominantColor, 'green');
    assert.equal(plainItem.garment3d, null);
    const noHex = await (await post(form({ type: 'SHOES', dominantColor: 'black', fitTag: 'GOOD' }, null))).json();
    assert.equal(noHex.colorHex, null, 'a palette colour alone keeps no picked colour');
    assert.equal(noHex.imageUrl, null);
    for (const bad of ['red', '#12345', '#1234567', '#ggg000', 'rgb(1,2,3)']) {
      assert.equal((await post(form({ type: 'TSHIRT', dominantColor: 'red', colorHex: bad, fitTag: 'GOOD' }, null))).status, 400, `colorHex ${bad}`);
    }
    const noPhoto3d = form({ type: 'TSHIRT', dominantColor: 'red', fitTag: 'GOOD', garment3d: JSON.stringify(pkg()) }, null);
    noPhoto3d.append('texture', new Blob([PNG], { type: 'image/png' }), 't.png');
    assert.equal((await post(noPhoto3d)).status, 400, '3D package without the photo');
    assert.equal((await post(form({ type: 'TSHIRT', dominantColor: 'red', fitTag: 'GOOD', attributes: JSON.stringify({ pattern: 'solid' }) }, null))).status, 400, 'attributes without the photo');
    let pp = await patchAs(a, { colorHex: '#00AA00' }, plainItem.id);
    assert.equal(pp.status, 200);
    assert.equal((await pp.json()).colorHex, '#00aa00');
    assert.equal((await patchAs(a, { colorHex: 'green' }, plainItem.id)).status, 400);
    pp = await (await patchAs(a, { dominantColor: 'blue' }, plainItem.id)).json();
    assert.equal(pp.dominantColor, 'blue');
    assert.equal(pp.colorHex, null);
    pp = await (await patchAs(a, { dominantColor: 'red', colorHex: '#b22222' }, plainItem.id)).json();
    assert.equal(pp.colorHex, '#b22222');
    pp = await (await patchAs(a, { colorHex: null }, plainItem.id)).json();
    assert.equal(pp.colorHex, null);
    assert.equal(pp.dominantColor, 'red');
    assert.equal((await patchAs(b, { colorHex: '#000000' }, plainItem.id)).status, 404);
    for (const x of [plainItem, noHex]) assert.equal((await fetch(base + '/wardrobe/' + x.id, { method: 'DELETE', headers: auth(a) })).status, 200);

    const file = join(process.cwd(), item.imageUrl);
    assert.ok(existsSync(file));
    assert.equal((await fetch(base + '/wardrobe/' + item.id, { method: 'DELETE', headers: auth(a) })).status, 200);
    assert.ok(!existsSync(file));
    assert.equal((await (await fetch(base + '/wardrobe', { headers: auth(a) })).json()).length, 1);
  } finally {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
    const leftovers = await prisma.wardrobeItem.findMany({ where: { userId: { in: users.map((u) => u.id) } }, select: { imageUrl: true, textureUrl: true } });
    for (const l of leftovers) for (const u of [l.imageUrl, l.textureUrl]) { if (!u) continue; try { require('node:fs').unlinkSync(join(process.cwd(), u)); } catch {} }
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
    server.kill();
  }
});
