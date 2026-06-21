#!/usr/bin/env node

/**
 * Synthetic household sweep — execution and aggregation.
 *
 * Runs every generated household through the differential engine
 * (composition + income comparison only — no AI calls).
 * Aggregates conflicts by income type, program pair, and household
 * fact combinations.
 *
 * BUILD_SPEC.md §6.3
 */

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

// Load rule data
const snapRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/snap.json"), "utf-8"));
const medicaidRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/medicaid-magi.json"), "utf-8"));
const tanfRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/tanf.json"), "utf-8"));
const snapHouseholdRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/snap-household.json"), "utf-8"));
const tanfHouseholdRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/tanf-household.json"), "utf-8"));
const medicaidHouseholdRules = JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/medicaid-household.json"), "utf-8"));

const ruleFiles = {
  snap: snapRules,
  medicaidMagi: medicaidRules,
  tanf: tanfRules,
  snapHousehold: snapHouseholdRules,
  tanfHousehold: tanfHouseholdRules,
  medicaidHousehold: medicaidHouseholdRules,
};

// Import engines
const compositionEngine = await import("../js/engine/household-composition.js");
const incomeEngine = await import("../js/engine/income-comparison.js");
const { generateSweep } = await import("../js/engine/synthetic-sweep.js");

// ---------------------------------------------------------------------------
// Aggregation buckets
// ---------------------------------------------------------------------------

const incomeTypeCounts = {};       // { incomeTypeId: count }
const programPairCounts = {};      // { "snap+tanf": count, "snap+medicaid": count, "tanf+medicaid": count }
const factCombinationCounts = {};  // { "fact1+fact2+...": count }
const compositionConflictCounts = {}; // { "snap+medicaid": count }
const totalByIncomeType = {};      // { incomeTypeId: { total: N, conflictCount: N } }

const PROGRAMS = ["snap", "tanf", "medicaid"];

function addDisagreeingProgramPairs(statusByProgram, counts, isInclusion = false) {
  for (let i = 0; i < PROGRAMS.length; i++) {
    for (let j = i + 1; j < PROGRAMS.length; j++) {
      const left = statusByProgram[PROGRAMS[i]];
      const right = statusByProgram[PROGRAMS[j]];

      if (left === undefined || right === undefined) {
        continue;
      }

      const leftValue = isInclusion ? left : !left.notCovered && left;
      const rightValue = isInclusion ? right : !right.notCovered && right;

      if (isInclusion) {
        if (leftValue !== rightValue) {
          const pair = [PROGRAMS[i], PROGRAMS[j]].sort().join("+");
          counts[pair] = (counts[pair] || 0) + 1;
        }
        continue;
      }

      if (
        leftValue.counted !== rightValue.counted ||
        leftValue.treatment !== rightValue.treatment ||
        (leftValue.deduction || null) !== (rightValue.deduction || null)
      ) {
        const pair = [PROGRAMS[i], PROGRAMS[j]].sort().join("+");
        counts[pair] = (counts[pair] || 0) + 1;
      }
    }
  }
}

let totalHouseholds = 0;
let householdsWithConflicts = 0;
let totalCompositionConflicts = 0;
let totalIncomeConflicts = 0;

// ---------------------------------------------------------------------------
// Run the sweep
// ---------------------------------------------------------------------------

const SWEEP_SIZE = 3000;
console.log(`Generating ${SWEEP_SIZE} synthetic households...`);
const households = generateSweep(SWEEP_SIZE);

console.log("Running through differential engine...\n");

for (let i = 0; i < households.length; i++) {
  const h = households[i];

  // Composition check
  const compositionInput = {
    members: h.members,
    residenceFacts: h.residenceFacts || {},
    taxFacts: h.taxFacts || {},
  };
  const compResult = compositionEngine.runCompositionCheck(compositionInput, {
    snapHousehold: ruleFiles.snapHousehold,
    tanfHousehold: ruleFiles.tanfHousehold,
    medicaidHousehold: ruleFiles.medicaidHousehold,
  });

  // Income comparison
  const incomeResult = incomeEngine.runIncomeComparison(
    { incomeItems: h.incomeItems },
    { snap: ruleFiles.snap, medicaidMagi: ruleFiles.medicaidMagi, tanf: ruleFiles.tanf },
    compResult.households
  );

  const hasCompositionConflict = compResult.conflicts.length > 0;
  const hasIncomeConflict = incomeResult.conflicts.length > 0;

  if (hasCompositionConflict || hasIncomeConflict) {
    householdsWithConflicts++;
  }

  totalCompositionConflicts += compResult.conflicts.length;
  totalIncomeConflicts += incomeResult.conflicts.length;

  // --- Aggregate by income type ---
  for (const conflict of incomeResult.conflicts) {
    incomeTypeCounts[conflict.incomeTypeId] = (incomeTypeCounts[conflict.incomeTypeId] || 0) + 1;

    // Track total appearances vs conflicts for each income type
    if (!totalByIncomeType[conflict.incomeTypeId]) {
      totalByIncomeType[conflict.incomeTypeId] = { total: 0, conflictCount: 0 };
    }
    totalByIncomeType[conflict.incomeTypeId].conflictCount++;
  }

  // Track total appearances of each income type across all households
  for (const item of h.incomeItems) {
    if (!totalByIncomeType[item.incomeTypeId]) {
      totalByIncomeType[item.incomeTypeId] = { total: 0, conflictCount: 0 };
    }
    totalByIncomeType[item.incomeTypeId].total++;
  }

  // --- Aggregate by program pair ---
  for (const conflict of incomeResult.conflicts) {
    addDisagreeingProgramPairs(conflict.divergence, programPairCounts);
  }

  // --- Aggregate composition conflicts by program pair ---
  for (const conflict of compResult.conflicts) {
    addDisagreeingProgramPairs(conflict.inclusion, compositionConflictCounts, true);
  }

  // --- Aggregate by household fact combination ---
  const activeFacts = [];
  if (h.facts) {
    for (const [key, val] of Object.entries(h.facts)) {
      if (val) activeFacts.push(key);
    }
  }
  if (activeFacts.length > 0) {
    const factKey = activeFacts.sort().join("+");
    if (hasIncomeConflict || hasCompositionConflict) {
      factCombinationCounts[factKey] = (factCombinationCounts[factKey] || 0) + 1;
    }
  }

  totalHouseholds++;
}

// ---------------------------------------------------------------------------
// Print results
// ---------------------------------------------------------------------------

console.log("=".repeat(60));
console.log("SWEEP RESULTS");
console.log("=".repeat(60));
console.log(`\nTotal households generated: ${totalHouseholds}`);
console.log(`Households with at least one conflict: ${householdsWithConflicts} (${((householdsWithConflicts / totalHouseholds) * 100).toFixed(1)}%)`);
console.log(`Total composition conflicts found: ${totalCompositionConflicts}`);
console.log(`Total income conflicts found: ${totalIncomeConflicts}`);

console.log("\n" + "-".repeat(60));
console.log("CONFLICTS BY INCOME TYPE");
console.log("-".repeat(60));

const sortedIncomeTypes = Object.entries(incomeTypeCounts)
  .sort((a, b) => b[1] - a[1]);

for (const [type, count] of sortedIncomeTypes) {
  const stats = totalByIncomeType[type] || { total: 0, conflictCount: 0 };
  const pct = stats.total > 0 ? ((stats.conflictCount / stats.total) * 100).toFixed(1) : "0.0";
  console.log(`  ${type}: ${count} conflicts (${stats.total} appearances, ${pct}% conflict rate)`);
}

console.log("\n" + "-".repeat(60));
console.log("CONFLICTS BY PROGRAM PAIR (income)");
console.log("-".repeat(60));

const sortedPairs = Object.entries(programPairCounts)
  .sort((a, b) => b[1] - a[1]);

for (const [pair, count] of sortedPairs) {
  console.log(`  ${pair}: ${count}`);
}

console.log("\n" + "-".repeat(60));
console.log("COMPOSITION CONFLICTS BY PROGRAM PAIR");
console.log("-".repeat(60));

const sortedCompPairs = Object.entries(compositionConflictCounts)
  .sort((a, b) => b[1] - a[1]);

if (sortedCompPairs.length === 0) {
  console.log("  (none found — composition conflicts require specific fact patterns)");
} else {
  for (const [pair, count] of sortedCompPairs) {
    console.log(`  ${pair}: ${count}`);
  }
}

console.log("\n" + "-".repeat(60));
console.log("CONFLICTS BY HOUSEHOLD FACT COMBINATION (top 15)");
console.log("-".repeat(60));

const sortedFacts = Object.entries(factCombinationCounts)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15);

if (sortedFacts.length === 0) {
  console.log("  (no fact combinations recorded)");
} else {
  for (const [facts, count] of sortedFacts) {
    console.log(`  ${facts}: ${count}`);
  }
}

console.log("\n" + "-".repeat(60));
console.log("DETAIL: Income type × program pair matrix");
console.log("-".repeat(60));

// Build a matrix: income type × program pair
const matrix = {};
for (const hh of households) {
  const compInput = {
    members: hh.members,
    residenceFacts: hh.residenceFacts || {},
    taxFacts: hh.taxFacts || {},
  };
  const compResult = compositionEngine.runCompositionCheck(compInput, {
    snapHousehold: ruleFiles.snapHousehold,
    tanfHousehold: ruleFiles.tanfHousehold,
    medicaidHousehold: ruleFiles.medicaidHousehold,
  });
  const incomeResult = incomeEngine.runIncomeComparison(
    { incomeItems: hh.incomeItems },
    { snap: ruleFiles.snap, medicaidMagi: ruleFiles.medicaidMagi, tanf: ruleFiles.tanf },
    compResult.households
  );

  for (const conflict of incomeResult.conflicts) {
    const pair = conflict.programs.sort().join("+");
    const key = `${conflict.incomeTypeId} | ${pair}`;
    matrix[key] = (matrix[key] || 0) + 1;
  }
}

const sortedMatrix = Object.entries(matrix).sort((a, b) => b[1] - a[1]);
for (const [key, count] of sortedMatrix) {
  console.log(`  ${key}: ${count}`);
}

console.log("\nDone.");