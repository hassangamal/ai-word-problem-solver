# AI Word Problem Solver

A one-page tutor for English and Arabic word problems involving addition, subtraction, multiplication, and division. GPT interprets the story; the Worker computes the equations and final number using exact arithmetic.

## API contract

`POST /solve` with `Content-Type: application/json` and `{ "problem": "..." }`. The trimmed problem must be 1–2,000 characters; the entire body is capped at 16 KiB.

- `200`, `status: "solved"`: `language` (`en` or `ar`), `problemSummary`, `givenInformation`, `question`, `operation`, `equation`, `steps` (each with `explanation` and `equation`), and `finalAnswer`.
- `200`, `status: "clarify"` or `"unsupported"`: `language` and a student-friendly `message`.
- Errors return `{ "error": "code" }`: invalid input (`400`), origin forbidden (`403`), path not found (`404`), wrong method (`405`), oversized body (`413`), wrong content type (`415`), rate limited (`429`), invalid upstream response (`502`), service unavailable (`503`), or upstream timeout (`504`).

Arithmetic is checked independently; interpretation of the story and selection of the operation still depend on the model. Exact fractions are displayed when a decimal would repeat.

## Run locally

Use Node.js 22 or later and Python 3. From the project root:

1. Create `worker/.dev.vars` with `OPENAI_API_KEY=your_key`. This ignored file is only for local development.
2. Run `cd worker` and `npx wrangler@4 dev --port 8787 --var FRONTEND_ORIGIN:http://localhost:8000`.
3. From the project root in a second terminal, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and open `http://localhost:8000`. The frontend uses the local Worker automatically.
4. Run `node --test worker/worker.test.mjs` from the root for contract tests using a stubbed OpenAI response.

## Publish

1. In your personal Cloudflare account, run `cd worker`, `npx wrangler@4 login`, and `npx wrangler@4 deploy`. If prompted, register a personal `workers.dev` subdomain. The configured frontend origin is `https://hassangamal.github.io`; update it in `wrangler.toml` for a different GitHub owner.
2. In that same directory run `npx wrangler@4 secret put OPENAI_API_KEY`. Paste your OpenAI project API key into the CLI prompt, or set a **Secret** named `OPENAI_API_KEY` in the Worker dashboard under **Settings → Variables and Secrets**. Keep production credentials out of GitHub and chat.
3. Set `productionWorker` in `docs/app.js` to the deployed Worker origin, such as `https://ai-word-problem-solver.example.workers.dev`. Commit and push the change. In GitHub **Settings → Pages**, select **Deploy from a branch → main → /docs**.
4. Open the Pages URL and solve the sample problem. Also try `مع محمد ١٥ جنيهًا. اشترى لعبة بـ٥ جنيهات. كم بقي معه؟` and a shopping problem that omits the price.

The public endpoint uses an approximate per-IP limit; students sharing a network may share that limit. CORS only controls browser access. Use a dedicated OpenAI project key and monitor usage during the two-week run. At the end, disable the Worker’s public `workers.dev` route in **Settings → Domains & Routes** and revoke the project key if it is no longer needed.
