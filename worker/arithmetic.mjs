const operators = {
  add: { symbol: "+", apply: ([a, b], [c, d]) => [a * d + c * b, b * d] },
  subtract: { symbol: "−", apply: ([a, b], [c, d]) => [a * d - c * b, b * d] },
  multiply: { symbol: "×", apply: ([a, b], [c, d]) => [a * c, b * d] },
  divide: { symbol: "÷", apply: ([a, b], [c, d]) => [a * d, b * c] },
};

function reduce([numerator, denominator]) {
  if (denominator === 0n) throw new Error("Division by zero");
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  let a = numerator < 0n ? -numerator : numerator;
  let b = denominator;
  while (b !== 0n) [a, b] = [b, a % b];
  return [numerator / a, denominator / a];
}

function operand(value, previous) {
  if (typeof value !== "string") throw new Error("Invalid operand");
  if (/^\$[1-8]$/.test(value)) {
    const result = previous[Number(value.slice(1)) - 1];
    if (!result) throw new Error("Invalid step reference");
    return result;
  }
  if (!/^-?\d{1,12}(?:\.\d{1,8})?$/.test(value)) throw new Error("Invalid number");
  const fraction = value.split(".")[1] ?? "";
  return reduce([BigInt(value.replace(".", "")), 10n ** BigInt(fraction.length)]);
}

function format([numerator, denominator]) {
  if (denominator === 1n) return String(numerator);
  const absolute = numerator < 0n ? -numerator : numerator;
  let remainder = absolute % denominator;
  let decimals = "";
  while (remainder !== 0n && decimals.length < 8) {
    remainder *= 10n;
    decimals += remainder / denominator;
    remainder %= denominator;
  }
  if (remainder !== 0n) return `${numerator}/${denominator}`;
  return `${numerator < 0n ? "-" : ""}${absolute / denominator}.${decimals}`;
}

function formatOperand(value) {
  const text = format(value);
  return text.startsWith("-") || text.includes("/") ? `(${text})` : text;
}

export function calculate(steps) {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 8) {
    throw new Error("Invalid calculation steps");
  }
  const previous = [];
  const checkedSteps = steps.map(({ operation, left, right, explanation }) => {
    if (!Object.hasOwn(operators, operation) || typeof explanation !== "string" || !explanation.trim()) {
      throw new Error("Invalid calculation step");
    }
    const operator = operators[operation];
    const a = operand(left, previous);
    const b = operand(right, previous);
    const result = reduce(operator.apply(a, b));
    previous.push(result);
    return { explanation, equation: `${formatOperand(a)} ${operator.symbol} ${formatOperand(b)} = ${format(result)}` };
  });
  return { steps: checkedSteps, result: format(previous.at(-1)) };
}
