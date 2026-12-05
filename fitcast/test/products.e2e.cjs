const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FIGURE } = require('./signup.cjs');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PrismaClient, GarmentType } = require('@prisma/client');

const COLORS = ['black', 'white', 'gray', 'beige', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple', 'pink'];

test('the product catalog: 50–100 real items, each with a type, colour, wear, price, shop, link and picture', () => {
  const catalog = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'recommendations', 'products.json'), 'utf8'));
  assert.ok(catalog.length >= 50 && catalog.length <= 100, String(catalog.length));
  assert.equal(new Set(catalog.map((p) => p.id)).size, catalog.length, 'ids are unique');
  for (const p of catalog) {
    assert.ok(Object.values(GarmentType).includes(p.type), `type ${p.type}`);
    assert.ok(COLORS.includes(p.color), `colour ${p.color}`);
    assert.ok(['men', 'women', 'unisex'].includes(p.wear), `wear ${p.wear}`);
    assert.ok(typeof p.price === 'number' && p.price > 0, `price ${p.price}`);
    assert.match(p.currency, /^[A-Z]{3}$/);
    assert.ok(p.name && p.shop, JSON.stringify(p));
    assert.match(p.url, /^https:\/\//);
    assert.match(p.image, /^https:\/\//);
    if (p.type === 'SKIRT' || p.type === 'DRESS') assert.notEqual(p.wear, 'men');
  }
});

test('GET /recommendations/products: 2–3 products of the type, colour and wear, cheapest first; [] when none', async () => {
  const server = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '3108' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  server.stdout.on('data', (c) => { out += c; });
  server.stderr.on('data', (c) => { out += c; });
  const base = 'http://127.0.0.1:3108';
  const prisma = new PrismaClient();
  const email = `shop-${randomUUID()}@example.com`;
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
    const get = (query, t = token) => fetch(`${base}/recommendations/products?${new URLSearchParams(query)}`,
      { headers: t ? { Authorization: `Bearer ${t}` } : {} });

    assert.equal((await get({ type: 'SHOES', color: 'black' }, null)).status, 401);
    assert.equal((await get({ type: 'BOAT', color: 'black' })).status, 400);
    assert.equal((await get({ type: 'SHOES', color: 'teal' })).status, 400);
    assert.equal((await get({ type: 'SHOES', color: 'black', wear: 'kids' })).status, 400);
    assert.equal((await get({ color: 'black' })).status, 400);

    const catalog = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'recommendations', 'products.json'), 'utf8'));
    const pairs = [...new Set(catalog.map((p) => `${p.type}:${p.color}`))];
    for (const pair of pairs) {
      const [type, color] = pair.split(':');
      for (const wear of ['all', 'men', 'women']) {
        const r = await get({ type, color, wear });
        assert.equal(r.status, 200, await r.clone().text());
        const list = await r.json();
        const expected = catalog.filter((p) => p.type === type && p.color === color && (wear === 'all' || p.wear === wear || p.wear === 'unisex'));
        assert.equal(list.length, Math.min(3, expected.length), `${pair} ${wear}`);
        for (const p of list) {
          assert.equal(p.type, type); assert.equal(p.color, color);
          if (wear !== 'all') assert.ok(p.wear === wear || p.wear === 'unisex', `${pair} ${wear}: ${p.wear}`);
          assert.ok(p.price > 0 && p.url && p.image && p.shop && p.name, JSON.stringify(p));
        }
        assert.deepEqual(list.map((p) => p.price), [...list.map((p) => p.price)].sort((a, b) => a - b), 'cheapest first');
      }
    }
    const missing = ['SKIRT', 'COAT', 'BLAZER'].flatMap((t) => COLORS.map((c) => [t, c])).find(([t, c]) => !pairs.includes(`${t}:${c}`));
    assert.ok(missing, 'some type and colour is not in the catalog');
    const none = await get({ type: missing[0], color: missing[1] });
    assert.equal(none.status, 200);
    assert.deepEqual(await none.json(), []);
  } finally {
    server.kill();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
});
