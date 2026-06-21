export function formatCurrency(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) {
    return "$0";
  }

  const hasCents = Math.round(value * 100) % 100 !== 0;

  return (
    "$" +
    value.toLocaleString("en-US", {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

export function formatCurrencyMonthly(amount) {
  return `${formatCurrency(amount)}/month`;
}

export function parseCurrency(input) {
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : 0;
  }

  const cleaned = String(input).replace(/[$,\s]/g, "");
  if (cleaned === "") {
    return 0;
  }

  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function attachCurrencyInput(input) {
  input.type = "text";
  input.inputMode = "decimal";
  input.placeholder = "$0";

  input.addEventListener("focus", () => {
    const parsed = parseCurrency(input.value);
    if (parsed > 0) {
      input.value = String(parsed);
    }
  });

  input.addEventListener("blur", () => {
    const parsed = parseCurrency(input.value);
    if (parsed > 0 || input.value.trim() !== "") {
      input.value = formatCurrency(parsed);
    }
  });
}
