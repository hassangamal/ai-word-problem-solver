import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./index.mjs";

const origin = "https://example.github.io";
const env = {
  FRONTEND_ORIGIN: origin,
  SOLVE_RATE_LIMIT: { limit: async () => ({ success: true }) },
};

function request(problem, options = {}) {
  return new Request("https://solver.example/solve", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ problem }),
    ...options,
  });
}

function withModel(answer) {
  return {
    ...env,
    AI: { async run(model, input) {
      assert.equal(model, "@cf/openai/gpt-oss-20b");
      assert.equal(input.messages[1].role, "user");
      assert.equal(input.response_format.type, "json_schema");
      return { response: answer };
    } },
  };
}

const solution = {
  status: "solved",
  language: "en",
  problemSummary: "A shopping problem.",
  givenInformation: ["The starting amount is 15 EGP."],
  question: "How much is left?",
  unit: "EGP",
  clarification: "",
};
const step = (operation, left, right) => ({ operation, left, right, explanation: "Work out this amount." });

test("returns verified equations and answer for the original typo-filled example", async () => {
  const bindings = withModel({ ...solution, calculations: [step("multiply", "2", "5"), step("subtract", "15", "$1")] });
  const response = await worker.fetch(request("mohamed has 15 egp and but 2 apple every one be 5 egp , what's the remaing with mohamed ?"), bindings);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  const body = await response.json();
  assert.equal(body.equation, "2 × 5 = 10\n15 − 10 = 5");
  assert.equal(body.finalAnswer, "5 EGP");
});

test("adds decimal prices exactly", async () => {
  const bindings = withModel(JSON.stringify({ ...solution, calculations: [step("add", "0.10", "0.20")] }));
  const response = await worker.fetch(request("One pen costs 0.10 EGP and another 0.20 EGP. How much for both?"), bindings);
  assert.equal((await response.json()).finalAnswer, "0.3 EGP");
});

test("preserves an exact fraction and Arabic units", async () => {
  const bindings = withModel({ ...solution, language: "ar", unit: "لتر", calculations: [step("divide", "2", "3")] });
  const response = await worker.fetch(request("قسّم لترين على ثلاثة أوعية بالتساوي. ما نصيب كل وعاء؟"), bindings);
  const answer = await response.json();
  assert.equal(answer.language, "ar");
  assert.equal(answer.operation, "قسمة");
  assert.equal(answer.finalAnswer, "2/3 لتر");
});

test("asks a specific question when a price is missing", async () => {
  const bindings = withModel({ ...solution, status: "clarify", clarification: "What was the toy’s price?", calculations: [] });
  const response = await worker.fetch(request("Mohamed has 15 EGP and buys a toy. How much is left?"), bindings);
  assert.deepEqual(await response.json(), { status: "clarify", language: "en", message: "What was the toy’s price?" });
});

test("rejects invalid arithmetic", async () => {
  const bindings = withModel({ ...solution, calculations: [step("divide", "10", "0")] });
  const response = await worker.fetch(request("How much is 10 divided by zero?"), bindings);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "unverified" });
});

test("enforces origin, request size, input, and rate limits before contacting OpenAI", async (t) => {
  const upstream = t.mock.fn();
  const bindings = { ...env, AI: { run: upstream } };
  const forbidden = await worker.fetch(request("Hello", { headers: { Origin: "https://other.example" } }), bindings);
  const invalid = await worker.fetch(request(" "), bindings);
  const oversized = await worker.fetch(request("a".repeat(16 * 1024)), bindings);
  const limited = await worker.fetch(request("Hello"), {
    ...bindings, SOLVE_RATE_LIMIT: { limit: async () => ({ success: false }) },
  });
  assert.deepEqual([forbidden.status, invalid.status, oversized.status, limited.status], [403, 400, 413, 429]);
  assert.equal(forbidden.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(limited.headers.get("Retry-After"), "60");
  assert.equal(upstream.mock.callCount(), 0);
});

test("handles CORS preflight and hides upstream error details", async () => {
  const preflight = await worker.fetch(request("", { method: "OPTIONS", body: null }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "POST");
  const response = await worker.fetch(request("How many apples?"), {
    ...env, AI: { async run() { throw new Error("private error"); } },
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "unavailable" });
});

test("reports the daily free quota separately from per-IP rate limiting", async () => {
  const response = await worker.fetch(request("How many apples?"), {
    ...env, AI: { async run() { throw new Error("3036: daily free allocation exhausted"); } },
  });
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "daily_limit" });
});

function photoRequest(bytes = Uint8Array.of(255, 216, 255, 255, 217)) {
  return new Request("https://solver.example/solve/photo", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "image/jpeg" },
    body: bytes,
  });
}

test("transcribes a photo and sends the original-language text to the verified solver", async () => {
  const transcription = "مع محمد ١٥ جنيهًا. أنفق ٥ جنيهات. كم بقي معه؟";
  const bindings = withModel({ ...solution, language: "ar", unit: "جنيه", calculations: [step("subtract", "15", "5")] });
  const response = await worker.fetch(photoRequest(), {
    ...env,
    AI: { async run(model, input) {
      if (model === "@cf/google/gemma-4-26b-a4b-it") {
        assert.match(input.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
        return { choices: [{ finish_reason: "stop", message: { content: transcription } }] };
      }
      assert.equal(input.messages[1].content, transcription);
      return bindings.AI.run(model, input);
    } },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.transcription, transcription);
  assert.equal(body.finalAnswer, "10 جنيه");
});

test("rejects invalid, oversized, and unreadable photos without running the arithmetic model", async (t) => {
  const run = t.mock.fn(async () => ({ choices: [{ message: { content: "UNREADABLE" } }] }));
  const bindings = { ...env, AI: { run } };
  const invalid = await worker.fetch(photoRequest(Uint8Array.of(1, 2, 3)), bindings);
  const oversized = await worker.fetch(photoRequest(new Uint8Array(512 * 1024 + 1)), bindings);
  const unreadable = await worker.fetch(photoRequest(), bindings);
  assert.deepEqual([invalid.status, oversized.status, unreadable.status], [400, 413, 422]);
  assert.deepEqual(await unreadable.json(), { error: "unreadable_image" });
  assert.equal(run.mock.callCount(), 1);
});
