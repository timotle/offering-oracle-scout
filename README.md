# DealScreen AI (app)

The Lovable frontend for DealScreen AI: upload a commercial real estate offering memorandum (PDF) and get an evidence-backed screening report in about 10 to 15 seconds. Every number links to the OM page it came from.

- Live app: https://offering-oracle-scout.lovable.app
- Backend workflows, docs, slides and videos: https://github.com/timotle/DealScreenAI

Lovable syncs the `main` branch of this repo. Work on a branch, open a pull request, and merge only when CI is green. Publish from Lovable after merging (Publish, then Publish changes).

## Stack

TanStack Start, React and TypeScript (Vite), Tailwind and shadcn/ui, built with bun. The app reads PDF text in the browser (pdf.js, with tesseract.js OCR for scanned pages) and calls three webhooks. They run the n8n workflows of the DealScreenAI repo, either in n8n or on its own small server. Their address comes from `VITE_N8N_BASE_URL` (see `.env.example`; the default is the author's server on Vercel):

| Webhook | Set in | Used for |
|---|---|---|
| `dealscreen-analyze` | `src/lib/deal-analysis.ts` (`ANALYZE_URL`) | The screening report |
| `dealscreen-chat` | `src/lib/roadmap.ts` (`CHAT_URL`) | Ask the OM |
| `dealscreen-pipeline` | `src/lib/roadmap.ts` (`PIPELINE_URL`) | Team pipeline |

Compare deals and underwriting assumptions are stored in the browser (localStorage).

## Where things are

| File | What it does |
|---|---|
| `src/lib/underwriting.ts` | IRR, DSCR, price for a target return, scenarios and sensitivity tables. Plain arithmetic, no AI |
| `src/components/PageViewer.tsx` | The cited PDF page with the quoted line highlighted |
| `src/components/CrossChecks.tsx` | Checks of the OM against itself, made by the n8n verification code |
| `src/data/sample-report.json` | The fictional sample report. Rebuild it from the DealScreenAI repo with `node n8n/eval/sample-reports.mjs ../offering-oracle-scout` |

Reports made before the stricter verification have no confidence or cross-checks. The app still opens them.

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
