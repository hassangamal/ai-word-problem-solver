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
const maxPhotoSize = 512 * 1024;
let pending;

const copy = {
  en: {
    solution: "Solution", summary: "Understanding the problem", given: "Given information",
    question: "Question", operation: "Mathematical operation", equation: "Equation",
    steps: "Step-by-step explanation", answer: "Final answer", working: "Solving…",
    empty: "Type a problem, try an example, or add a photo to get started.", finished: "Solution ready.",
    clarify: "A detail is missing", unsupported: "Try a different problem",
    input: "Enter a problem with 1–2,000 characters.",
    rate: "Too many requests. Wait a minute and try again.",
    daily: "The solver has reached its free daily limit. Try again after 00:00 UTC.",
    unverified: "We couldn’t verify a solution. Try rephrasing the problem.",
    unavailable: "The solver is unavailable right now. Try again later.",
    transcription: "Read from your photo", reading: "Reading and solving your photo…",
    photoFormat: "This image couldn’t be opened. Try a JPEG or PNG photo.",
    photoSize: "This photo is too large. Try cropping it to just the problem.",
    unreadable: "I couldn’t read one complete problem. Try a clearer photo that shows the whole question.",
  },
  ar: {
    solution: "الحل", summary: "فهم المسألة", given: "المعطيات",
    question: "المطلوب", operation: "العملية الحسابية", equation: "المعادلة",
    steps: "خطوات الحل", answer: "الإجابة النهائية", working: "جارٍ الحل…",
    empty: "اكتب مسألة أو جرّب مثالًا أو أضف صورة للبدء.", finished: "الحل جاهز.",
    clarify: "نحتاج إلى معلومة إضافية", unsupported: "جرّب مسألة أخرى",
    input: "اكتب مسألة لا تزيد عن ٢٠٠٠ حرف.",
    rate: "طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.",
    daily: "بلغنا الحد المجاني اليومي. حاول مرة أخرى بعد منتصف الليل بالتوقيت العالمي.",
    unverified: "لم نتمكن من التحقق من الحل. جرّب إعادة صياغة المسألة.",
    unavailable: "الحل غير متاح الآن. حاول مرة أخرى لاحقًا.",
    transcription: "النص المقروء من صورتك", reading: "جارٍ قراءة الصورة وحل المسألة…",
    photoFormat: "تعذّر فتح الصورة. جرّب صورة بصيغة JPEG أو PNG.",
    photoSize: "الصورة كبيرة جدًا. جرّب قصّها لتشمل المسألة فقط.",
    unreadable: "تعذّرت قراءة مسألة كاملة. جرّب صورة أوضح تُظهر السؤال كاملًا.",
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
  if (data.status === "solved") {
    appendText(group(labels.answer, "answer"), "p", data.finalAnswer).dir = "auto";
  }
  if (data.transcription) {
    appendText(group(labels.transcription), "p", data.transcription).dir = "auto";
    results.hidden = false;
  }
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
  results.hidden = false;
  setStatus(labels.finished);
}

async function runSolve(language, payload, photo = false) {
  const labels = copy[language];
  setLanguage(language);
  results.replaceChildren();
  results.hidden = true;
  if (!workerOrigin) {
    setStatus(labels.unavailable, true);
    return;
  }
  const controller = new AbortController();
  pending = controller;
  solve.disabled = true;
  setStatus(photo ? labels.reading : labels.working, false, true);
  try {
    const body = await payload();
    if (pending !== controller) return;
    if (!body || (photo && body.size > maxPhotoSize)) {
      setStatus(labels.photoSize, true);
      return;
    }
    const response = await fetch(`${workerOrigin}${photo ? "/solve/photo" : "/solve"}`, {
      method: "POST",
      headers: { "Content-Type": photo ? "image/jpeg" : "application/json" },
      body,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(photo ? 60_000 : 30_000)]),
    });
    const data = await response.json();
    if (pending !== controller) return;
    if (response.ok) {
      render(data);
    } else {
      const messages = {
        invalid_input: labels.input, rate_limited: labels.rate,
        daily_limit: labels.daily, unverified: labels.unverified,
        invalid_image: labels.photoFormat, body_too_large: photo ? labels.photoSize : labels.input,
        unreadable_image: labels.unreadable,
      };
      setStatus(Object.hasOwn(messages, data.error) ? messages[data.error] : labels.unavailable, true);
    }
  } catch (error) {
    if (pending === controller) {
      setStatus(error.name === "EncodingError" ? labels.photoFormat : labels.unavailable, true);
    }
  } finally {
    if (pending === controller) {
      pending = undefined;
      solve.disabled = false;
    }
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (pending) return;
  const value = problem.value.trim();
  const language = /\p{Script=Arabic}/u.test(value) ? "ar" : "en";
  if (!value || value.length > 2000) {
    reset(problem.value);
    setLanguage(language);
    setStatus(copy[language].input, true);
    return;
  }
  void runSolve(language, () => JSON.stringify({ problem: value }));
});

async function preparePhoto(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = (quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    const jpeg = await encode(0.86);
    return jpeg?.size > maxPhotoSize ? await encode(0.65) : jpeg;
  } finally {
    bitmap.close();
  }
}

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

for (const [buttonId, inputId] of [["take-photo", "camera"], ["upload-photo", "photo"]]) {
  const input = document.querySelector(`#${inputId}`);
  document.querySelector(`#${buttonId}`).addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;
    input.value = "";
    const language = output.lang === "ar" ? "ar" : "en";
    reset(problem.value);
    void runSolve(language, async () => {
      try {
        return await preparePhoto(file);
      } catch {
        throw new DOMException("The browser could not decode the photo.", "EncodingError");
      }
    }, true);
  });
}

document.querySelector("#example-en").addEventListener("click", () => {
  reset("Mohamed has 15 EGP. He buys two apples for 5 EGP each. How much money does he have remaining?");
  form.requestSubmit();
});
document.querySelector("#example-ar").addEventListener("click", () => {
  reset("مع محمد ١٥ جنيهًا. اشترى لعبة بـ٥ جنيهات. كم بقي معه؟");
  form.requestSubmit();
});
