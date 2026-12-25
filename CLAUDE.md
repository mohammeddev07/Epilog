# Epilog

- Human-only: never run `wrangler deploy`, `wrangler pages deploy`, or any `wrangler d1 … --remote`. Never push or merge to `release`, or dispatch the Release workflow; both deploy to production.
- Never commit, print or upload `.env.catalog.local`; it holds live TMDB/IGDB credentials.
- Never edit an existing file in `worker/migrations/`; add a new numbered one. Releases apply migrations to the live D1 database before deploying the Worker.
- Privacy contract: sync sends only tracking records and catalog IDs. Catalog titles, descriptions and artwork never go to D1; the one exception is the user-entered `label` for titles without a catalog ID. Ask before syncing or storing anything new, and keep `src/screens/Privacy.tsx` accurate.
