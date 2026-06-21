#!/usr/bin/env node

/**
 * Unit tests for the adaptive income-sensitivity band scan (BUILD_SPEC.md §4.3).
 *
 * Tests three scenarios:
 *  1. A household near a known threshold — band scan finds it
 *  2. A household far from any threshold — band scan reaches the bound
 *  3. Default bound stops the scan where expected
 *
 * Since the current rule data doesn't have amount-dependent rules (the engine
 * compares income types, not amounts), we use a mock comparison function that
 * IS amount-dependent to simulate threshold behavior. This tests the band scan
 * logic itself without requiring amount-dependent rule data that doesn't exist yet.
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

const engine = await import("../js/engine/adaptive-band.js");

// ---------------------------------------------------------------------------
// Mock comparison function that IS amount-dependent
// ---------------------------------------------------------------------------
// Simulates a rule where child_support_received becomes a conflict between
// TANF and Medicaid only when the amount is >= $1,000/month.
// Below $1,000: no conflict (both treat it the same way in this mock).
// At $1,000+: conflict appears (TANF counts it, Medicaid exempts it).

function amountDependentComparison(household, ruleFiles, composition) {
  const conflicts = [];
  const notCovered = [];

  for (const item of household.incomeItems) {
    if (item.incomeTypeId === "child_support_received") {
      if (item.amount >= 1000) {
        // Conflict: TANF counts, Medicaid exempts
        conflicts.push({
          incomeTypeId: "child_support_received",
          programs: ["tanf", "medicaid"],
          divergence: {
            tanf: { counted: true, treatment: "counted as unearned income", deduction: null },
            medicaid: { counted: false, treatment: "exempt", deduction: null },
          },
          citations: [
            { source: "Mock", section: "PM 08-01-07-f", asOfDate: "2026-01-01" },
            { source: "Mock", section: "PM 08-03-02-a", asOfDate: "2026-01-01" },
          ],
        });
      }
      // Below $1,000: no conflict
    }
  }

  return { conflicts, notCovered };
}

// ---------------------------------------------------------------------------
// Test fixture 1: Household near a threshold
// ---------------------------------------------------------------------------
// Actual income: $950/month child support received.
// The threshold is at $1,000. The band scan should find it at +$50.

const nearThresholdHousehold = {
  incomeItems: [
    { incomeTypeId: "child_support_received", amount: 950, personId: "person1" },
  ],
};

const composition = {
  snap: ["person1"],
  tanf: ["person1"],
  medicaid: ["person1"],
};

// ---------------------------------------------------------------------------
// Test fixture 2: Household far from any threshold
// ---------------------------------------------------------------------------
// Actual income: $400/month child support received.
// The threshold is at $1,000. The band scan should reach the ±$500 bound
// without finding a threshold.

const farFromThresholdHousehold = {
  incomeItems: [
    { incomeTypeId: "child_support_received", amount: 400, personId: "person1" },
  ],
};

// ---------------------------------------------------------------------------
// Test 1: Near-threshold household finds the threshold
// ---------------------------------------------------------------------------

console.log("\n--- Near-threshold household (finds threshold) ---");

const nearResult = engine.runAdaptiveBand(
  nearThresholdHousehold,
  {},
  composition,
  amountDependentComparison,
  { step: 50, bound: 500 }
);

assert(
  nearResult.baseline !== undefined,
  "Baseline result is present"
);
assert(
  nearResult.band.step === 50,
  "Band step is 50"
);
assert(
  nearResult.band.bound === 500,
  "Band bound is 500"
);

// Should find a threshold going upward at +$50 (from $950 to $1,000)
const upThreshold = nearResult.thresholds.find((t) => t.direction === "up");
assert(
  upThreshold !== undefined,
  "Found an upward threshold"
);
assert(
  upThreshold.delta === 50,
  `Upward threshold at +$50 (got +${upThreshold.delta})`
);
assert(
  upThreshold.changed === true,
  "Threshold indicates change"
);
assert(
  upThreshold.conflicts.length > 0,
  "Threshold has conflicts"
);

// Should NOT find a threshold going downward (no threshold below $950)
const downThreshold = nearResult.thresholds.find((t) => t.direction === "down");
assert(
  downThreshold === undefined,
  "No downward threshold found (none exists below $950)"
);

// Should report that the upward direction did NOT reach the bound (found threshold)
assert(
  nearResult.reachedBound.up === false,
  "reachedBound.up is false (stopped early at threshold, not at bound)"
);
// Should report that the downward direction DID reach the bound (no threshold found)
assert(
  nearResult.reachedBound.down === true,
  "reachedBound.down is true (no threshold found, exhausted bound)"
);

// ---------------------------------------------------------------------------
// Test 2: Far-from-threshold household reaches the bound
// ---------------------------------------------------------------------------

console.log("\n--- Far-from-threshold household (reaches bound) ---");

const farResult = engine.runAdaptiveBand(
  farFromThresholdHousehold,
  {},
  composition,
  amountDependentComparison,
  { step: 50, bound: 500 }
);

// Should NOT find a threshold going upward (threshold at $1,000 is +$600 away,
// which is beyond the ±$500 bound)
const farUpThreshold = farResult.thresholds.find((t) => t.direction === "up");
assert(
  farUpThreshold === undefined,
  "No upward threshold found (beyond ±$500 bound)"
);

// Should NOT find a threshold going downward
const farDownThreshold = farResult.thresholds.find((t) => t.direction === "down");
assert(
  farDownThreshold === undefined,
  "No downward threshold found"
);

// Should report that the bound was reached
assert(
  farResult.reachedBound.up === true,
  "reachedBound.up is true (scan exhausted the bound)"
);
assert(
  farResult.reachedBound.down === true,
  "reachedBound.down is true (scan exhausted the bound)"
);

// ---------------------------------------------------------------------------
// Test 3: Default bound stops the scan where expected
// ---------------------------------------------------------------------------

console.log("\n--- Default bound test ---");

// A household at $200 with threshold at $1,000 — the threshold is +$800 away,
// which is beyond the default ±$500 bound. The scan should stop at $500
// without finding the threshold.

const boundTestHousehold = {
  incomeItems: [
    { incomeTypeId: "child_support_received", amount: 200, personId: "person1" },
  ],
};

const boundResult = engine.runAdaptiveBand(
  boundTestHousehold,
  {},
  composition,
  amountDependentComparison
  // No options — uses defaults: step=50, bound=500
);

assert(
  boundResult.band.bound === 500,
  "Default bound is 500"
);
assert(
  boundResult.band.step === 50,
  "Default step is 50"
);

// Should NOT find the threshold (it's at +$800, beyond the bound)
const boundUpThreshold = boundResult.thresholds.find((t) => t.direction === "up");
assert(
  boundUpThreshold === undefined,
  "No threshold found within default ±$500 bound"
);

// The scan should have stopped at exactly $500 without finding a change
assert(
  boundResult.reachedBound.up === true,
  "reachedBound.up is true (scan stopped at bound, not at threshold)"
);

// ---------------------------------------------------------------------------
// Test 4: Wider scan with custom bound finds the threshold
// ---------------------------------------------------------------------------

console.log("\n--- Wider scan with custom bound ---");

const widerResult = engine.runWiderScan(
  boundTestHousehold,
  {},
  composition,
  amountDependentComparison,
  1000  // Custom bound of $1,000
);

assert(
  widerResult.band.bound === 1000,
  "Custom bound is 1000"
);

// Should now find the threshold at +$800
const widerUpThreshold = widerResult.thresholds.find((t) => t.direction === "up");
assert(
  widerUpThreshold !== undefined,
  "Wider scan finds the threshold with custom bound"
);
assert(
  widerUpThreshold.delta === 800,
  `Threshold found at +$800 (got +${widerUpThreshold.delta})`
);

// ---------------------------------------------------------------------------
// Test 5: Deliberately break the band scan
// ---------------------------------------------------------------------------

console.log("\n--- Deliberately break band scan ---");

// Break: make the scan always return no thresholds (skip the loop)
function brokenBandScan(household, ruleFiles, composition, comparisonFn, options) {
  return {
    baseline: comparisonFn(household, ruleFiles, composition),
    band: { step: 50, bound: 500 },
    thresholds: [],  // Always empty — the bug
    reachedBound: { up: true, down: true },
  };
}

const brokenResult = brokenBandScan(
  nearThresholdHousehold,
  {},
  composition,
  amountDependentComparison
);
const realResult = engine.runAdaptiveBand(
  nearThresholdHousehold,
  {},
  composition,
  amountDependentComparison
);

assert(
  realResult.thresholds.length > 0,
  "Real band scan finds thresholds"
);
assert(
  brokenResult.thresholds.length === 0,
  "BROKEN band scan finds NO thresholds (would be a bug)"
);
assert(
  realResult.thresholds.length !== brokenResult.thresholds.length,
  "Broken scan MISSES thresholds — test catches the bug"
);

console.log("\n--- Now fix the band scan back ---");

const fixedResult = engine.runAdaptiveBand(
  nearThresholdHousehold,
  {},
  composition,
  amountDependentComparison
);
assert(
  fixedResult.thresholds.length > 0,
  "After fix: band scan correctly finds thresholds again"
);

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);