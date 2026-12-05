const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { PrismaClient, Prisma } = require('@prisma/client');
const { FIGURE } = require('./signup.cjs');

test('profile keeps the gender and figure of the 3D mannequin per user', async () => {
  const prisma = new PrismaClient();
  const server = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, PORT: '3107', RECOMMENDATION_SERVICE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  server.stdout.on('data', (c) => { out += c; });
  server.stderr.on('data', (c) => { out += c; });
  const base = 'http://127.0.0.1:3107';
  const emails = [`profile-a-${randomUUID()}@example.com`, `profile-b-${randomUUID()}@example.com`];
  const password = randomUUID();
  const json = (t) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${t}` });
  const shape = {
    linked: false, heightCm: 168, weightZ: 0.5, pins: { chest: 1.2 },
    weights: { chest: 0.3, waist: -0.2, hip: 0.4, shoulders: 0, arms: 0.1, thighs: -0.5 },
  };
  const signUp = (body) => fetch(base + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const available = async (body) => {
    const res = await fetch(base + '/auth/email-available', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(out);
      try { ready = (await fetch(base + '/users/me')).status === 401; } catch {}
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, out);

    assert.deepEqual(await available({ email: emails[0] }), { status: 200, body: { available: true } });
    for (const bad of [{}, { email: 'not-an-email' }, { email: 42 }]) assert.equal((await available(bad)).status, 400, JSON.stringify(bad));

    const account = { email: emails[0], password };
    for (const bad of [
      { ...account },
      { ...account, bodyShape: shape },
      { ...account, sex: 'FEMALE' },
      { ...account, sex: 'OTHER', bodyShape: shape },
      { ...account, sex: null, bodyShape: shape },
      { ...account, sex: 'FEMALE', bodyShape: null },
      { ...account, sex: 'FEMALE', bodyShape: [] },
      { ...account, sex: 'FEMALE', bodyShape: 'tall' },
      { ...account, sex: 'FEMALE', bodyShape: { ...shape, heightCm: 230 } },
      { ...account, sex: 'FEMALE', bodyShape: { ...shape, pins: undefined } },
      { ...account, sex: 'FEMALE', bodyShape: { ...shape, weights: undefined } },
      { ...account, sex: 'FEMALE', bodyShape: shape, name: 'x'.repeat(81) },
    ]) assert.equal((await signUp(bad)).status, 400, JSON.stringify(bad));
    assert.equal(await prisma.user.count({ where: { email: emails[0] } }), 0);

    let r = await signUp({
      ...account, name: '  Ann ', city: ' Testville ', bio: 'not here', sex: 'FEMALE',
      bodyShape: { ...shape, extra: 1, pins: { ...shape.pins, elbow: 3 } },
    });
    assert.equal(r.status, 201);
    const a = (await r.json()).accessToken;
    r = await signUp({ email: emails[1], password, name: '   ', ...FIGURE });
    assert.equal(r.status, 201);
    const b = (await r.json()).accessToken;
    assert.equal((await signUp({ ...account, ...FIGURE })).status, 409);
    assert.deepEqual(await available({ email: emails[0] }), { status: 200, body: { available: false } });
    assert.deepEqual(await available({ email: emails[1], password: 'x' }), { status: 200, body: { available: false } });

    const me = async (t = a) => (await fetch(base + '/users/me', { headers: json(t) })).json();
    const patch = (body, t = a) => fetch(base + '/users/me', { method: 'PATCH', headers: json(t), body: JSON.stringify(body) });

    let p = await me();
    assert.equal(p.name, 'Ann');
    assert.equal(p.city, 'Testville');
    assert.equal(p.bio, null);
    assert.equal(p.sex, 'FEMALE');
    assert.deepEqual(p.bodyShape, { version: 1, ...shape });
    p = await me(b);
    assert.equal(p.name, null);
    assert.equal(p.sex, 'MALE');
    assert.deepEqual(p.bodyShape, { version: 1, ...FIGURE.bodyShape });

    r = await patch({ name: 'Ann', city: 'Testville', bio: 'Casual, navy and gray' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).bio, 'Casual, navy and gray');

    const next = { ...shape, heightCm: 172, pins: {} };
    r = await patch({ sex: 'MALE', bodyShape: next });
    assert.equal(r.status, 200);
    p = await r.json();
    assert.equal(p.sex, 'MALE');
    assert.deepEqual(p.bodyShape, { version: 1, ...next });
    r = await patch({ name: 'A2', city: 'Testville', bio: '' });
    assert.equal(r.status, 200);
    p = await r.json();
    assert.equal(p.sex, 'MALE');
    assert.equal(p.bodyShape.heightCm, 172);

    for (const bad of [
      { sex: 'OTHER' },
      { sex: null },
      { bodyShape: null },
      { sex: null, bodyShape: null },
      { bodyShape: { ...shape, heightCm: 230 } },
      { bodyShape: { ...shape, heightCm: 170.5 } },
      { bodyShape: { ...shape, weightZ: 9 } },
      { bodyShape: { ...shape, weights: { ...shape.weights, waist: 2.5 } } },
      { bodyShape: { ...shape, weights: { chest: 0 } } },
      { bodyShape: { ...shape, weights: undefined } },
      { bodyShape: { ...shape, pins: undefined } },
      { bodyShape: { ...shape, pins: { chest: 'x' } } },
      { bodyShape: { ...shape, linked: 'yes' } },
      { bodyShape: [] },
      { bodyShape: 'tall' },
    ]) assert.equal((await patch(bad)).status, 400, JSON.stringify(bad));
    p = await me();
    assert.equal(p.sex, 'MALE');
    assert.equal(p.bodyShape.heightCm, 172);

    p = await me(b);
    assert.equal(p.sex, 'MALE');
    assert.equal(p.bodyShape.heightCm, 175);

    await prisma.user.update({ where: { email: emails[1] }, data: { sex: null, bodyShape: Prisma.DbNull } });
    p = await me(b);
    assert.equal(p.sex, null);
    assert.equal(p.bodyShape, null);
    r = await patch({ sex: 'FEMALE', bodyShape: shape }, b);
    assert.equal(r.status, 200);
    p = await r.json();
    assert.equal(p.sex, 'FEMALE');
    assert.deepEqual(p.bodyShape, { version: 1, ...shape });
  } finally {
    server.kill();
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  }
});
