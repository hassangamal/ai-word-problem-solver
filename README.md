# AI Word Problem Solver

A one-page tutor for English and Arabic word problems involving addition, subtraction, multiplication, and division. Students can type a problem, take a photo, or upload an image. Workers AI transcribes photos and GPT-OSS interprets the story; the Worker computes the equations and final number using exact arithmetic. No OpenAI account or API key is required.

## Try an image

Download either sample and choose **Upload image** on the [live solver](https://hassangamal.github.io/ai-word-problem-solver/). The site reads and solves it automatically.

- [English sample](docs/sample-problem-en.jpg) — expected answer: **5 EGP**.
- [Arabic sample](docs/sample-problem-ar.jpg) — expected answer: **10 جنيه**, displayed right-to-left.

## API contract

`POST /solve` with `Content-Type: application/json` and `{ "problem": "..." }`. The trimmed problem must be 1–2,000 characters; the entire body is capped at 16 KiB.

`POST /solve/photo` with `Content-Type: image/jpeg` and the JPEG bytes, capped at 512 KiB. The page resizes and encodes input photos before uploading them. The endpoint returns the same solution with a `transcription` field, or `422` with `unreadable_image` if the model cannot read a complete problem. Review the transcription shown on the page: verified arithmetic does not guarantee the photo was read correctly.

- `200`, `status: "solved"`: `language` (`en` or `ar`), `problemSummary`, `givenInformation`, `question`, `operation`, `equation`, `steps` (each with `explanation` and `equation`), and `finalAnswer`.
- `200`, `status: "clarify"` or `"unsupported"`: `language` and a student-friendly `message`.
- Errors return `{ "error": "code" }`: invalid input (`400`), origin forbidden (`403`), path not found (`404`), wrong method (`405`), oversized body (`413`), wrong content type (`415`), rate limited or daily quota exhausted (`429`), invalid model response (`502`), service unavailable (`503`), or model timeout (`504`).

Arithmetic is checked independently; interpretation of the story and selection of the operation still depend on the model. Exact fractions are displayed when a decimal would repeat.

## Run locally

Use Node.js 22 or later and Python 3. From the project root:

1. In `worker`, run `npx wrangler@4 login`, then `npx wrangler@4 dev --port 8787 --var FRONTEND_ORIGIN:http://localhost:8000`. Inference runs on Cloudflare and uses your account’s daily allowance.
2. From the project root in a second terminal, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and open `http://localhost:8000`. The frontend uses the local Worker automatically.
3. Run `node --test worker/worker.test.mjs` from the root for contract tests with a stubbed AI binding. These tests do not require login or consume the free quota.

## Publish

1. Create or use a personal Cloudflare account on **Workers Free**. Run `cd worker`, `npx wrangler@4 login`, and `npx wrangler@4 deploy`. If prompted, register a personal `workers.dev` subdomain. The configured frontend origin is `https://hassangamal.github.io`; update it in `wrangler.toml` for a different GitHub owner.
2. Set `productionWorker` in `docs/app.js` to the deployed Worker origin, such as `https://ai-word-problem-solver.example.workers.dev`. Commit and push the change. In GitHub **Settings → Pages**, select **Deploy from a branch → main → /docs**.
3. Open the Pages URL and solve the English and Arabic examples. Also try a shopping problem that omits the price and upload a clear photo of a single problem. On a phone, check that **Take photo** opens the camera when the browser supports direct capture.

The public endpoint uses an approximate per-IP limit; students sharing a network may share that limit. CORS only controls browser access. On Workers Free, [Workers AI has a daily allowance](https://developers.cloudflare.com/workers-ai/platform/pricing/) that resets at 00:00 UTC. Keep the account on Workers Free to avoid usage charges. At the end of the two-week run, disable the Worker’s public `workers.dev` route in **Settings → Domains & Routes**.
