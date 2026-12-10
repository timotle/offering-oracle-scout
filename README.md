# DealScreen AI (app)

The Lovable frontend for DealScreen AI: upload a commercial real estate offering memorandum (PDF) and get an evidence-backed screening report in about 10 to 15 seconds. Every number links to the OM page it came from.

- Live app: https://offering-oracle-scout.lovable.app
- Backend workflows, docs, slides and videos: https://github.com/timotle/DealScreenAI

Lovable syncs the `main` branch of this repo. Work on a branch, open a pull request, and merge only when CI is green. Publish from Lovable after merging (Publish, then Publish changes).

## Stack

TanStack Start, React and TypeScript (Vite), Tailwind and shadcn/ui, built with bun. The app reads PDF text in the browser (pdf.js, with tesseract.js OCR for scanned pages) and calls three n8n webhooks:

| Webhook | Set in | Used for |
|---|---|---|
| `dealscreen-analyze` | `src/lib/deal-analysis.ts` (`ANALYZE_URL`) | The screening report |
| `dealscreen-chat` | `src/lib/roadmap.ts` (`CHAT_URL`) | Ask the OM |
| `dealscreen-pipeline` | `src/lib/roadmap.ts` (`PIPELINE_URL`) | Team pipeline |

Compare deals is stored in the browser (localStorage).

## Develop

```sh
bun install
bun run dev
```

## Tests

| Command | What it runs |
|---|---|
| `bun run test:unit` | Unit tests in `tests/unit` |
| `bun run test:integration` | Analyze, compare, Ask the OM, PDF export and pipeline flows against an in-memory fake of the n8n webhooks (`tests/integration`) |
| `bun run test:e2e` | Playwright end-to-end tests in Chromium with the webhooks mocked (`tests/e2e/*.e2e.ts`) |
| `bun run test:coverage` | Unit and integration tests with coverage |
| `bun run typecheck` / `bun run lint:ci` / `bun run build` | Type check, lint, production build |

No test calls the real n8n or OpenAI. GitHub Actions (`.github/workflows/ci.yml`) runs all of the above on every pull request and every push to `main`.
