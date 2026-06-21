/**
 * Verifies fixes for scope labels, conflict-card flag, and explanation loading.
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseHTML } from "linkedom";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

const incomeTypes = JSON.parse(
  readFileSync(resolve(rootDir, "rules/income-types.json"), "utf-8")
);
const labelById = Object.fromEntries(incomeTypes.map((t) => [t.id, t.displayLabel]));

function getIncomeTypeLabel(incomeTypeId) {
  return labelById[incomeTypeId] || incomeTypeId;
}

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.log(`  FAIL: ${label}`);
    failed++;
  }
}

console.log("\n=== Fix 1: scope statement uses display labels ===\n");

const scopeIds = ["tanf_cash", "self_employment", "child_support_paid"];
const scopeText = scopeIds.map(getIncomeTypeLabel).join(", ");

assert(!scopeText.includes("tanf_cash"), "scope text excludes raw tanf_cash ID");
assert(!scopeText.includes("self_employment"), "scope text excludes raw self_employment ID");
assert(scopeText.includes("TANF cash assistance"), "scope text includes TANF cash assistance label");
assert(scopeText.includes("Self-employment income"), "scope text includes Self-employment income label");

console.log("\n=== Fix 2 & 3: conflict card DOM (linkedom) ===\n");

global.fetch = async (url) => {
  if (String(url).includes("income-types.json")) {
    return { json: async () => incomeTypes };
  }
  throw new Error(`Unexpected fetch: ${url}`);
};

const { window } = parseHTML("<!DOCTYPE html><html><body></body></html>");
global.document = window.document;
global.requestAnimationFrame = (cb) => cb();

const labelsUrl = pathToFileURL(
  resolve(rootDir, "js/utils/income-type-labels.js")
).href;
const { loadIncomeTypeLabels } = await import(labelsUrl);
await loadIncomeTypeLabels();

const conflictCardUrl = pathToFileURL(
  resolve(rootDir, "js/components/conflict-card.js")
).href;

const { createConflictCard } = await import(conflictCardUrl);

const card = createConflictCard(
  {
    incomeTypeId: "child_support_received",
    programs: ["tanf", "medicaid"],
    divergence: {
      tanf: { counted: true, treatment: "counted", deduction: null },
      medicaid: { counted: false, treatment: "exempt", deduction: null },
    },
    citations: [],
  },
  { amountText: "$400/month", explanationState: "loading" }
);

assert(
  card.querySelector(".conflict-flag-link") !== null,
  "conflict card renders Flag This as Inaccurate link"
);
assert(
  card.querySelector(".conflict-label").textContent === "Child support received",
  "conflict card label uses income-types.json displayLabel"
);

const loadingBar = card.querySelector(".conflict-explanation-loading");
assert(loadingBar !== null, "loading bar visible while explanationState is loading");

card.updateExplanation(null);
assert(
  card.querySelector(".conflict-explanation-loading") === null,
  "loading bar removed after failed/null explanation"
);
assert(
  card.querySelector(".conflict-explanation")?.hidden === true,
  "explanation section hidden after failed/null explanation"
);

card.updateExplanation("Programs diverge because MAGI follows IRS rules.");
assert(
  card.querySelector(".conflict-explanation-text")?.textContent.includes("MAGI"),
  "explanation text renders after successful update"
);
assert(
  card.querySelector(".conflict-explanation-loading") === null,
  "loading bar gone after successful explanation"
);

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
process.exit(failed > 0 ? 1 : 0);
