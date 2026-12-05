# FitCast

FitCast is a web app that builds a digital wardrobe from photos of your real clothes and suggests outfits based on the
weather, the occasion, fit and colour coordination. Outfits can be previewed on a 3D figure.

The web app and API live in `fitcast/` (Next.js, NestJS, PostgreSQL and a Python recommendation service). The
repository root is the 3D module (Vite, TypeScript, Three.js).

## Run locally with Docker

You need Docker with Docker Compose.

```bash
cd fitcast
docker compose up --build -d
```

The first build takes a few minutes. Then open http://localhost:3001.

To add demo accounts and data, and to see the generated logins:

```bash
docker compose exec api node scripts/seed-demo.cjs
docker compose exec api cat .demo-accounts.local.json
```

To stop:

```bash
docker compose down
```

If a port is already taken, set `WEB_PORT`, `API_PORT`, `DB_PORT` or `REC_PORT` in `fitcast/.env` and run the build
command again.
