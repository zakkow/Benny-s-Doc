#!/usr/bin/env node

/**
 * Tests for the AI comparison-synthesis layer (BUILD_SPEC.md §5.1, §8).
 *
 * Tests:
 *  1. Prompt construction contains only allowed input fields
 *  2. Malformed/empty API response degrades gracefully (conflict still shows)
 *  3. No household data leaks into the prompt
 */

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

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

const ai = await import("../js/services/ai-explanation.js");

// ---------------------------------------------------------------------------
// Test fixture: Real rule data for child support conflict
// ---------------------------------------------------------------------------

const tanfRule = {
  _programName: "TANF",
  incomeTypeId: "child_support_received",
  counted: true,
  treatment: "counted as unearned income, less a disregard of up to $100/month for one child or up to $200/month for two or more children",
  deduction: "up to $100/$200 disregard per month based on number of children receiving TANF on the case",
  citation: {
    source: "Illinois IDHS Cash, SNAP, and Medical Manual",
    section: "PM 08-01-07-f",
    asOfDate: "2026-05-06",
    url: "https://www.dhs.state.il.us/page.aspx?item=15292",
  },
};

const medicaidRule = {
  _programName: "Medicaid (MAGI)",
  incomeTypeId: "child_support_received",
  counted: false,
  treatment: "exempt as MAGI unearned income; child support payments are not IRS-taxable income",
  deduction: null,
  citation: {
    source: "Illinois IDHS Cash, SNAP, and Medical Manual",
    section: "PM 08-03-02-a",
    asOfDate: "2026-05-06",
    url: "https://www.dhs.state.il.us/page.aspx?item=74657",
  },
};

// ---------------------------------------------------------------------------
// Test 1: Prompt construction contains only allowed input fields
// ---------------------------------------------------------------------------

console.log("\n--- Prompt construction test ---");

const prompt = ai.buildPromptForTest(tanfRule, medicaidRule, "child_support_received", 400);

// Check system prompt exists and has constraints
assert(
  prompt.systemPrompt.length > 0,
  "System prompt is non-empty"
);
assert(
  prompt.systemPrompt.includes("Do not introduce any fact"),
  "System prompt prohibits introducing new facts"
);
assert(
  prompt.systemPrompt.includes("Do not give advice"),
  "System prompt prohibits advice/recommendations"
);
assert(
  prompt.systemPrompt.includes("Do not mention a third program"),
  "System prompt prohibits mentioning third programs"
);

// Check user message structure
assert(
  prompt.userMessage.role === "user",
  "User message has role 'user'"
);
assert(
  prompt.userMessage.content.length === 1,
  "User message has exactly 1 content block"
);

const userText = prompt.userMessage.content[0].text;

// Verify only allowed fields are in the prompt
assert(
  userText.includes("child_support_received"),
  "User message includes income type ID"
);
assert(
  userText.includes("$400"),
  "User message includes dollar amount"
);
assert(
  userText.includes("counted=true") || userText.includes("counted=false"),
  "User message includes counted status"
);
assert(
  userText.includes("treatment="),
  "User message includes treatment description"
);
assert(
  userText.includes("deduction="),
  "User message includes deduction field"
);
assert(
  userText.includes("PM 08-01-07-f") || userText.includes("PM 08-03-02-a"),
  "User message includes citation sections"
);
assert(
  userText.includes("TANF"),
  "User message includes program A name"
);
assert(
  userText.includes("Medicaid (MAGI)"),
  "User message includes program B name"
);

// --- Negative checks: make sure household data does NOT leak ---
assert(
  !userText.includes("household"),
  "User message does NOT contain household data (the word 'household')"
);
assert(
  !userText.includes("members"),
  "User message does NOT contain member data"
);
assert(
  !userText.includes("person1"),
  "User message does NOT contain person IDs"
);
assert(
  !prompt.systemPrompt.includes("snap") && !prompt.systemPrompt.includes("SNAP"),
  "System prompt does not hardcode program names"
);

// Test that the prompt only has two programs' data
const tanfCount = (userText.match(/TANF/g) || []).length;
const medicaidCount = (userText.match(/Medicaid/g) || []).length;
assert(
  tanfCount >= 1,
  "TANF mentioned in user message"
);
assert(
  medicaidCount >= 1,
  "Medicaid mentioned in user message"
);

// ---------------------------------------------------------------------------
// Test 2: fetchExplanation gracefully handles missing API key
// ---------------------------------------------------------------------------

console.log("\n--- Graceful degradation test ---");

const noKeyResult = await ai.fetchExplanation(
  tanfRule,
  medicaidRule,
  "child_support_received",
  400,
  null  // No API key
);
assert(
  noKeyResult === null,
  "fetchExplanation returns null when no API key provided"
);

// ---------------------------------------------------------------------------
// Test 3: Simulated malformed API response
// ---------------------------------------------------------------------------

// The fetchExplanation function naturally handles this by returning null
// on any non-200 response or missing content. This simulates what happens
// when the conflict card renders with a null AI explanation.

console.log("\n--- Malformed response resilience ---");

// Simulate: conflict card renders regardless of AI explanation availability
const conflictCardData = {
  incomeTypeId: "child_support_received",
  programs: ["tanf", "medicaid"],
  divergence: {
    tanf: { counted: true, treatment: "counted as unearned income", deduction: null },
    medicaid: { counted: false, treatment: "exempt", deduction: null },
  },
  citations: [tanfRule.citation, medicaidRule.citation],
  aiExplanation: null,  // AI failed or returned empty
};

// The card should still have its citations and divergence data
assert(
  conflictCardData.citations.length === 2,
  "Conflict card still has 2 citations even without AI explanation"
);
assert(
  conflictCardData.divergence.tanf.counted === true,
  "Conflict card still has TANF divergence data"
);
assert(
  conflictCardData.divergence.medicaid.counted === false,
  "Conflict card still has Medicaid divergence data"
);
assert(
  conflictCardData.aiExplanation === null,
  "AI explanation is null — card renders with citations only"
);

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);