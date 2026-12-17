# Altamo — Ceramics & Tableware E-Commerce Store

A full-stack pnpm monorepo for an e-commerce storefront specialising in ceramics, tableware, and decorative objects.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS v4, Wouter, TanStack Query, Framer Motion |
| Backend | Express 5, Drizzle ORM, Pino logging |
| Database | PostgreSQL (Replit built-in) |
| Build | pnpm workspaces, esbuild |

## Project structure

```
artifacts/
  altamo/          # React/Vite frontend (port 23126 in dev, proxied by artifact router)
  api-server/      # Express API server (port 8080)
  mockup-sandbox/  # Design/prototyping sandbox
lib/
  api-client-react/   # Generated API client (Orval)
  api-spec/           # OpenAPI spec + Orval config
  api-zod/            # Generated Zod schemas
  db/                 # Drizzle ORM schema + client
```

## How to run

The project uses Replit's artifact workflow system. Two workflows are managed automatically:

- **`artifacts/altamo: web`** — starts the Vite dev server. Replit's artifact router proxies the preview.
- **`artifacts/api-server: api`** — builds then starts the Express server on port 8080.

Run both from the workflow panel or use the **Project** run button.

### Manual start (shell)

```bash
# Install dependencies
pnpm install

# Frontend
PORT=5000 BASE_PATH=/ pnpm --dir artifacts/altamo run dev

# API server
PORT=8080 pnpm --dir artifacts/api-server run dev
```

## Database

Replit's built-in PostgreSQL is pre-configured — `DATABASE_URL` is injected automatically. The schema lives in `lib/db/src/schema/`; use `pnpm --filter @workspace/db run push` to apply additive development-schema changes. Replit applies production schema changes during Publish.

## API

The Express server exposes health, inventory/order management, and product-copy routes in `artifacts/api-server/src/routes/`. The API client in `lib/api-client-react` is generated from the OpenAPI spec via Orval — run `pnpm --dir lib/api-spec run codegen` after updating the spec.

## User preferences

- Keep the existing pnpm monorepo structure.
- Do not migrate to a different package manager or restructure artifacts.

## Project documentation

- [Будущее размещение ALTAMO в России](docs/russian-hosting-requirements.md) — предварительно согласованный вариант, технические требования и границы дальнейших работ. Сверяться перед обсуждением или выполнением переноса.
- [Временная пауза продажи подарочных карт](docs/gift-cards-temporary-pause.md) — как возобновить интерфейс продажи и что проверить перед запуском.
