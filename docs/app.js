const productionWorker = "https://ai-word-problem-solver.hassangamal358.workers.dev";
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const workerOrigin = local ? "http://localhost:8787" : productionWorker;
const form = document.querySelector("#solver");
const problem = document.querySelector("#problem");
const solve = document.querySelector("#solve");
const status = document.querySelector("#status");
const output = document.querySelector("#output");
const title = document.querySelector("#output-title");
const results = document.querySelector("#results");
let pending;

const copy = {
  en: {
    solution: "Solution", summary: "Understanding the problem", given: "Given information",
    question: "Question", operation: "Mathematical operation", equation: "Equation",
    steps: "Step-by-step explanation", answer: "Final answer", working: "Solving…",
    empty: "Enter a word problem above to see the solution here.", finished: "Solution ready.",
    clarify: "A detail is missing", unsupported: "Try a different problem",
    input: "Enter a problem with 1–2,000 characters.",
    rate: "Too many requests. Wait a minute and try again.",
    daily: "The solver has reached its free daily limit. Try again after 00:00 UTC.",
    unverified: "We couldn’t verify a solution. Try rephrasing the problem.",
    unavailable: "The solver is unavailable right now. Try again later.",
  },
  ar: {
    solution: "الحل", summary: "فهم المسألة", given: "المعطيات",
    question: "المطلوب", operation: "العملية الحسابية", equation: "المعادلة",
    steps: "خطوات الحل", answer: "الإجابة النهائية", working: "جارٍ الحل…",
    empty: "اكتب مسألة كلامية أعلاه لعرض الحل هنا.", finished: "الحل جاهز.",
    clarify: "نحتاج إلى معلومة إضافية", unsupported: "جرّب مسألة أخرى",
    input: "اكتب مسألة لا تزيد عن ٢٠٠٠ حرف.",
    rate: "طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.",
    daily: "بلغنا الحد المجاني اليومي. حاول مرة أخرى بعد منتصف الليل بالتوقيت العالمي.",
    unverified: "لم نتمكن من التحقق من الحل. جرّب إعادة صياغة المسألة.",
    unavailable: "الحل غير متاح الآن. حاول مرة أخرى لاحقًا.",
  },
};

function setLanguage(language) {
  output.lang = language;
  output.dir = language === "ar" ? "rtl" : "ltr";
  title.textContent = copy[language].solution;
}

function setStatus(message, error = false, busy = false) {
  status.toggleAttribute("data-error", error);
  status.setAttribute("aria-busy", String(busy));
  status.textContent = message;
}

function appendText(parent, tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function group(label, className = "") {
  const section = appendText(results, "section", "", `result-group ${className}`);
  appendText(section, "h3", label);
  return section;
}

function render(data) {
  setLanguage(data.language);
  const labels = copy[data.language];
  if (data.status !== "solved") {
    setStatus(`${labels[data.status]}: ${data.message}`);
    return;
  }
  appendText(group(labels.summary), "p", data.problemSummary);
  const facts = appendText(group(labels.given), "ul", "");
  for (const item of data.givenInformation) appendText(facts, "li", item);
  appendText(group(labels.question), "p", data.question);
  appendText(group(labels.operation), "p", data.operation);
  appendText(group(labels.equation), "p", data.equation, "equation").dir = "ltr";
  const steps = appendText(group(labels.steps), "ol", "");
  for (const { explanation, equation } of data.steps) {
    const item = appendText(steps, "li", explanation);
    appendText(item, "div", equation, "equation").dir = "ltr";
  }
  appendText(group(labels.answer, "answer"), "p", data.finalAnswer).dir = "auto";
  results.hidden = false;
  setStatus(labels.finished);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (pending) return;
  const value = problem.value.trim();
  const language = /\p{Script=Arabic}/u.test(value) ? "ar" : "en";
  const labels = copy[language];
  setLanguage(language);
  results.replaceChildren();
  results.hidden = true;
  if (!value || value.length > 2000) {
    setStatus(labels.input, true);
    problem.focus();
    return;
  }
  if (!workerOrigin) {
    setStatus(labels.unavailable, true);
    return;
  }
  const controller = new AbortController();
  pending = controller;
  solve.disabled = true;
  setStatus(labels.working, false, true);
  try {
    const response = await fetch(`${workerOrigin}/solve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ problem: value }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
    });
    const data = await response.json();
    if (pending !== controller) return;
    if (response.ok) {
      render(data);
    } else {
      const messages = {
        invalid_input: labels.input, rate_limited: labels.rate,
        daily_limit: labels.daily, unverified: labels.unverified,
      };
      setStatus(Object.hasOwn(messages, data.error) ? messages[data.error] : labels.unavailable, true);
    }
  } catch {
    if (pending === controller) setStatus(labels.unavailable, true);
  } finally {
    if (pending === controller) {
      pending = undefined;
      solve.disabled = false;
    }
  }
});

function reset(value) {
  pending?.abort();
  pending = undefined;
  solve.disabled = false;
  problem.value = value;
  results.replaceChildren();
  results.hidden = true;
  setLanguage("en");
  setStatus(copy.en.empty);
  problem.focus();
}

document.querySelector("#clear").addEventListener("click", () => reset(""));
document.querySelector("#example-en").addEventListener("click", () => {
  reset("Mohamed has 15 EGP. He buys two apples for 5 EGP each. How much money does he have remaining?");
  form.requestSubmit();
});
document.querySelector("#example-ar").addEventListener("click", () => {
  reset("مع محمد ١٥ جنيهًا. اشترى لعبة بـ٥ جنيهات. كم بقي معه؟");
  form.requestSubmit();
});
