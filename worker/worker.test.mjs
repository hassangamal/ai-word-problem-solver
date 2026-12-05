import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./index.mjs";

const origin = "https://example.github.io";
const env = {
  FRONTEND_ORIGIN: origin,
  OPENAI_API_KEY: "test-only",
  OPENAI_MODEL: "test-model",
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

function stubModel(t, answer) {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    const payload = JSON.parse(options.body);
    assert.equal(payload.store, false);
    assert.equal(payload.text.format.strict, true);
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }],
    });
  });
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

test("returns verified equations and answer for the original typo-filled example", async (t) => {
  stubModel(t, { ...solution, calculations: [step("multiply", "2", "5"), step("subtract", "15", "$1")] });
  const response = await worker.fetch(request("mohamed has 15 egp and but 2 apple every one be 5 egp , what's the remaing with mohamed ?"), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  const body = await response.json();
  assert.equal(body.equation, "2 × 5 = 10\n15 − 10 = 5");
  assert.equal(body.finalAnswer, "5 EGP");
});

test("adds decimal prices exactly", async (t) => {
  stubModel(t, { ...solution, calculations: [step("add", "0.10", "0.20")] });
  const response = await worker.fetch(request("One pen costs 0.10 EGP and another 0.20 EGP. How much for both?"), env);
  assert.equal((await response.json()).finalAnswer, "0.3 EGP");
});

test("preserves an exact fraction and Arabic units", async (t) => {
  stubModel(t, { ...solution, language: "ar", unit: "لتر", calculations: [step("divide", "2", "3")] });
  const response = await worker.fetch(request("قسّم لترين على ثلاثة أوعية بالتساوي. ما نصيب كل وعاء؟"), env);
  const answer = await response.json();
  assert.equal(answer.language, "ar");
  assert.equal(answer.operation, "قسمة");
  assert.equal(answer.finalAnswer, "2/3 لتر");
});

test("asks a specific question when a price is missing", async (t) => {
  stubModel(t, { ...solution, status: "clarify", clarification: "What was the toy’s price?", calculations: [] });
  const response = await worker.fetch(request("Mohamed has 15 EGP and buys a toy. How much is left?"), env);
  assert.deepEqual(await response.json(), { status: "clarify", language: "en", message: "What was the toy’s price?" });
});

test("rejects invalid arithmetic", async (t) => {
  stubModel(t, { ...solution, calculations: [step("divide", "10", "0")] });
  const response = await worker.fetch(request("How much is 10 divided by zero?"), env);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "unverified" });
});

test("enforces origin, request size, input, and rate limits before contacting OpenAI", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch");
  const forbidden = await worker.fetch(request("Hello", { headers: { Origin: "https://other.example" } }), env);
  const invalid = await worker.fetch(request(" "), env);
  const oversized = await worker.fetch(request("a".repeat(16 * 1024)), env);
  const limited = await worker.fetch(request("Hello"), {
    ...env, SOLVE_RATE_LIMIT: { limit: async () => ({ success: false }) },
  });
  assert.deepEqual([forbidden.status, invalid.status, oversized.status, limited.status], [403, 400, 413, 429]);
  assert.equal(forbidden.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(limited.headers.get("Retry-After"), "60");
  assert.equal(upstream.mock.callCount(), 0);
});

test("handles CORS preflight and hides upstream error details", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("private error", { status: 401 }));
  const preflight = await worker.fetch(request("", { method: "OPTIONS", body: null }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "POST");
  const response = await worker.fetch(request("How many apples?"), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "unavailable" });
});
