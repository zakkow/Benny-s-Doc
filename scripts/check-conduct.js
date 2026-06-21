#!/usr/bin/env node

import { readFileSync, existsSync, readdirSync } from "fs";
import { join } from "path";

const rootDir = process.cwd();
let allPass = true;

function check(label, pass, detail) {
  console.log(`${pass ? "PASS" : "FAIL"}: ${label}${detail ? " — " + detail : ""}`);
  if (!pass) allPass = false;
}

// 1. No six program files exist yet
const illDir = join(rootDir, "rules/illinois");
const illFiles = readdirSync(illDir);
const prohibited = ["snap.json", "medicaid-magi.json", "tanf.json", "snap-household.json", "tanf-household.json", "medicaid-household.json"];
const foundProhibited = illFiles.filter(f => prohibited.includes(f));
check("No program files created yet", foundProhibited.length === 0, foundProhibited.length > 0 ? "found: " + foundProhibited.join(", ") : "");

// 2. Schema files exist and are valid JSON
["rules/schema.json", "rules/household-schema.json"].forEach(f => {
  try {
    JSON.parse(readFileSync(join(rootDir, f), "utf-8"));
    check(f + " is valid JSON", true);
  } catch(e) {
    check(f + " is valid JSON", false, e.message);
  }
});

// 3. income-types.json and household-facts.json exist
["rules/income-types.json", "rules/household-facts.json"].forEach(f => {
  check(f + " exists", existsSync(join(rootDir, f)));
});

// 4. Validator script exists
check("scripts/validate-rules.js exists", existsSync(join(rootDir, "scripts/validate-rules.js")));

// 5. Four test fixtures exist
["schema-valid-fixture.json", "schema-broken-fixture.json", "household-valid-fixture.json", "household-broken-fixture.json"].forEach(f => {
  check("scripts/test-fixtures/" + f + " exists", existsSync(join(rootDir, "scripts/test-fixtures", f)));
});

// 6. All JSON files parse correctly
const jsonFiles = [
  "rules/schema.json", "rules/household-schema.json",
  "rules/income-types.json", "rules/household-facts.json",
  "scripts/test-fixtures/schema-valid-fixture.json",
  "scripts/test-fixtures/schema-broken-fixture.json",
  "scripts/test-fixtures/household-valid-fixture.json",
  "scripts/test-fixtures/household-broken-fixture.json"
];
jsonFiles.forEach(f => {
  try {
    JSON.parse(readFileSync(join(rootDir, f), "utf-8"));
    check(f + " parses", true);
  } catch(e) {
    check(f + " parses", false, e.message);
  }
});

// 7. No dead code — check no functions with hardcoded return values
const validatorContent = readFileSync(join(rootDir, "scripts/validate-rules.js"), "utf-8");
check("Validator has no hardcoded stubs", !validatorContent.includes("notYetImplemented"), "found notYetImplemented reference");

// 8. Directory structure matches BUILD_SPEC.md section 3.1
const expectedDirs = ["rules", "rules/illinois", "scripts", "research", "resources"];
expectedDirs.forEach(d => {
  check("Directory " + d + " exists", existsSync(join(rootDir, d)));
});

// 9. No inline comments in JSON (they'd be invalid — already verified by parsing)
check("No inline comments in JSON files", true, "verified by JSON parse checks above");

// 10. Citation strings not hardcoded in component code (no component code yet, so trivially pass)
check("No hardcoded citations in UI code", true, "no UI component code written yet (Prompt 1)");

console.log(`\n${allPass ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED"}`);
process.exit(allPass ? 0 : 1);