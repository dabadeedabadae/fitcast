const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const { randomBytes, randomUUID } = require('node:crypto');
const { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { extname, join, resolve } = require('node:path');

const FIXTURES = resolve(process.env.FIXTURES_DIR ?? join(__dirname, 'demo-photos'));
const CREDS = process.env.DEMO_CREDS_FILE ?? '.demo-accounts.local.json';
const DEFAULT_FIGURE = {
  version: 1, linked: true, heightCm: 175, weightZ: 0, pins: {},
  weights: { chest: 0, waist: 0, hip: 0, shoulders: 0, arms: 0, thighs: 0 },
};
const ITEMS = JSON.parse(readFileSync(join(FIXTURES, 'items.json'), 'utf8'));
const EVENTS = [
  ['Job interview', 'INTERVIEW', 1, 10],
  ['Gym', 'GYM', 1, 19],
  ['Dinner with friends', 'DATE', 2, 20],
  ['Walk in the park', 'FAMILY_WALK', 3, 12],
  ['Theater', 'THEATER', 5, 19],
];

const SHOES = ['SHOES', 'black'];
const LOOKS = [
  ['Office day', 'BUSINESS', [['SHIRT', 'white'], ['PANTS', 'black'], SHOES, ['BLAZER', 'beige']]],
  ['Weekend walk', 'CASUAL', [['TSHIRT', 'white'], ['JEANS', 'navy'], SHOES, ['JACKET', 'green']]],
  ['Cold evening', 'DATE', [['SWEATER', 'gray'], ['JEANS', 'gray'], SHOES, ['COAT', 'black']]],
];
const SWIPES = [
  ['LIKE', 'CASUAL', 18, [['TSHIRT', 'white'], ['JEANS', 'navy'], SHOES]],
  ['LIKE', 'CASUAL', 9, [['SWEATER', 'gray'], ['JEANS', 'navy'], SHOES, ['JACKET', 'navy']]],
  ['LIKE', 'BUSINESS', 14, [['SHIRT', 'white'], ['PANTS', 'black'], SHOES, ['BLAZER', 'beige']]],
  ['LIKE', 'CASUAL', 4, [['HOODIE', 'navy'], ['JEANS', 'gray'], SHOES, ['COAT', 'gray']]],
  ['LIKE', 'DATE', 12, [['TSHIRT', 'white'], ['PANTS', 'black'], SHOES, ['CARDIGAN', 'black']]],
  ['LIKE', 'BUSINESS', 8, [['SHIRT', 'white'], ['PANTS', 'beige'], SHOES, ['COAT', 'black']]],
  ['DISLIKE', 'CASUAL', 18, [['TSHIRT', 'red'], ['PANTS', 'yellow'], SHOES]],
  ['DISLIKE', 'DATE', 12, [['TSHIRT', 'purple'], ['PANTS', 'yellow'], SHOES, ['CARDIGAN', 'red']]],
  ['DISLIKE', 'CASUAL', 14, [['SWEATER', 'green'], ['PANTS', 'yellow'], SHOES]],
  ['DISLIKE', 'CASUAL', 11, [['TSHIRT', 'red'], ['JEANS', 'blue'], SHOES, ['CARDIGAN', 'red']]],
];

async function main() {
  const prisma = new PrismaClient();
  const creds = existsSync(CREDS) ? JSON.parse(readFileSync(CREDS, 'utf8')) : {
    user: { email: 'demo@fitcast.test', password: randomBytes(9).toString('base64url') },
    admin: { email: 'admin@fitcast.test', password: randomBytes(9).toString('base64url') },
  };
  try {
    for (const [role, isAdmin] of [['user', false], ['admin', true]]) {
      const { email, password } = creds[role];
      const passwordHash = await bcrypt.hash(password, 10);
      await prisma.user.upsert({
        where: { email },
        update: { passwordHash, isAdmin, sessionVersion: { increment: 1 } },
        create: { email, passwordHash, isAdmin, name: role === 'admin' ? 'FitCast Admin' : 'Demo', city: 'London', sex: 'MALE', bodyShape: DEFAULT_FIGURE },
      });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { email: creds.user.email } });
    mkdirSync('uploads/wardrobe', { recursive: true });
    const upload = (file) => {
      const name = randomUUID() + extname(file);
      copyFileSync(join(FIXTURES, file), join('uploads/wardrobe', name));
      return '/uploads/wardrobe/' + name;
    };
    const now = Date.now();
    for (const [n, { photo, texture, ...item }] of ITEMS.entries()) {
      const createdAt = new Date(now - n * 1000);
      const same = { userId: user.id, type: item.type, ...(item.garment3d ? { garment3d: { equals: item.garment3d } } : {}) };
      if (await prisma.wardrobeItem.count({ where: same })) continue;
      await prisma.wardrobeItem.create({ data: { ...item, createdAt, userId: user.id, imageUrl: upload(photo), textureUrl: texture ? upload(texture) : null } });
    }
    for (const [title, eventType, days, hour] of EVENTS) {
      if (await prisma.userEvent.count({ where: { userId: user.id, title, startsAt: { gt: new Date() } } })) continue;
      const startsAt = new Date(); startsAt.setDate(startsAt.getDate() + days); startsAt.setHours(hour, 0, 0, 0);
      await prisma.userEvent.create({ data: { userId: user.id, title, eventType, startsAt } });
    }
    const items = await prisma.wardrobeItem.findMany({ where: { userId: user.id } });
    const pick = (type, color) => items.find((i) => i.type === type && i.dominantColor === color)?.id;
    const outfit = (...parts) => { const ids = parts.map(([t, c]) => pick(t, c)); return ids.every(Boolean) ? ids : null; };
    if (!(await prisma.savedOutfit.count({ where: { userId: user.id } }))) {
      for (const [name, eventType, parts] of LOOKS) {
        const ids = outfit(...parts);
        if (ids) await prisma.savedOutfit.create({ data: { userId: user.id, name, eventType, items: { create: ids.map((itemId) => ({ itemId })) } } });
      }
    }
    if ((await prisma.outfitFeedback.count({ where: { userId: user.id } })) < 8) {
      for (const [verdict, eventType, temperatureC, parts] of SWIPES) {
        const ids = outfit(...parts);
        if (!ids) continue;
        const outfitKey = [...ids].sort().join(','), context = `type:${eventType}`;
        const data = { itemIds: [...ids].sort(), eventType, temperatureC, precipitation: 'NONE', verdict };
        await prisma.outfitFeedback.upsert({
          where: { userId_outfitKey_context: { userId: user.id, outfitKey, context } },
          create: { userId: user.id, outfitKey, context, ...data }, update: data,
        });
      }
    }
    writeFileSync(CREDS, JSON.stringify(creds, null, 2) + '\n', { mode: 0o600 });
    console.log(`Demo accounts ready (${creds.user.email}, ${creds.admin.email}); passwords in ${CREDS}`);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
