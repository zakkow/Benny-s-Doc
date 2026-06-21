#!/usr/bin/env node

/**
 * BenefitGuard rule validator.
 *
 * Validates income-treatment rule files against rules/schema.json and
 * household-composition rule files against rules/household-schema.json.
 * Also checks that incomeTypeId values in income files exist in
 * income-types.json, and that no duplicate incomeTypeId exists within
 * a single file.
 *
 * Usage: node scripts/validate-rules.js [files...]
 *   If no files given, validates all six expected program files.
 *   Otherwise validates the listed files.
 */

import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

let exitCode = 0;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function loadJSON(path) {
  const text = readFileSync(path, "utf-8");
  return JSON.parse(text);
}

function tryLoadJSON(path) {
  if (!existsSync(path)) return null;
  return loadJSON(path);
}

// ---------------------------------------------------------------------------
// Load schemas and reference data
// ---------------------------------------------------------------------------

let incomeSchema, householdSchema, incomeTypes;
try {
  incomeSchema = loadJSON(resolve(rootDir, "rules/schema.json"));
  householdSchema = loadJSON(resolve(rootDir, "rules/household-schema.json"));
  incomeTypes = tryLoadJSON(resolve(rootDir, "rules/income-types.json"));
} catch (err) {
  console.error(`FATAL: Could not load schema files: ${err.message}`);
  process.exit(1);
}

// Map of known income type IDs for cross-reference checks
const knownIncomeTypeIds = new Set(
  (incomeTypes?.types ?? incomeTypes ?? []).map((t) =>
    typeof t === "string" ? t : t.id
  )
);

// ---------------------------------------------------------------------------
// JSON Schema draft-07 validation (minimal inline — no dependency needed)
// ---------------------------------------------------------------------------

function validateAgainstSchema(value, schema) {
  const errors = [];
  checkAgainstSchema(value, schema, schema, "#", errors);
  return errors;
}

function checkAgainstSchema(value, schema, rootSchema, path, errors) {
  if (schema === null || schema === undefined) return;

  // Handle allOf
  if (schema.allOf) {
    for (const sub of schema.allOf) {
      checkAgainstSchema(value, sub, rootSchema, path, errors);
    }
  }

  // Type check
  if (schema.type === "object" && (typeof value !== "object" || value === null || Array.isArray(value))) {
    errors.push({ path, message: `expected object, got ${typeof value}` });
    return;
  }

  if (schema.type === "string" && typeof value !== "string") {
    errors.push({ path, message: `expected string, got ${typeof value}` });
    return;
  }

  if (schema.type === "boolean" && typeof value !== "boolean") {
    errors.push({ path, message: `expected boolean, got ${typeof value}` });
    return;
  }

  // Enum check — run before the object/non-object split since it applies to strings
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({ path, message: `value "${value}" not in enum [${schema.enum.join(", ")}]` });
  }

  // Pattern check — same reasoning, applies to strings before object handling
  if (schema.pattern && typeof value === "string") {
    const re = new RegExp(schema.pattern);
    if (!re.test(value)) {
      errors.push({ path, message: `"${value}" does not match pattern ${schema.pattern}` });
    }
  }

  if (typeof value !== "object" || value === null) return;

  const obj = value;

  // Required check
  if (Array.isArray(schema.required)) {
    for (const key of schema.required) {
      if (!(key in obj)) {
        errors.push({ path: `${path}`, message: `missing required property "${key}"` });
      }
    }
  }

  // Properties check
  if (schema.properties) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (key in obj) {
        checkAgainstSchema(obj[key], propSchema, rootSchema, `${path}.${key}`, errors);
      }
    }
  }

  // Additional properties check
  if (schema.additionalProperties === false && schema.properties) {
    const allowed = new Set(Object.keys(schema.properties));
    for (const key of Object.keys(obj)) {
      if (!allowed.has(key)) {
        errors.push({ path: `${path}`, message: `unexpected property "${key}"` });
      }
    }
  }

}

// ---------------------------------------------------------------------------
// File-type detection
// ---------------------------------------------------------------------------

function classifyFile(filePath) {
  const name = filePath.replace(/\\/g, "/").split("/").pop().toLowerCase();
  if (name.endsWith("-household.json")) return "household";
  // Income treatment files: snap.json, medicaid-magi.json, tanf.json
  if (["snap.json", "medicaid-magi.json", "tanf.json"].includes(name)) return "income";
  // Test fixtures and unknown files — infer from content
  return "unknown";
}

// ---------------------------------------------------------------------------
// Validation logic
// ---------------------------------------------------------------------------

function validateIncomeFile(filePath, entries) {
  const fileName = filePath.replace(/\\/g, "/").split("/").pop();
  let fileOk = true;

  if (!Array.isArray(entries)) {
    console.error(`  FAIL: ${fileName} — expected an array of rule objects`);
    return false;
  }

  // Check for duplicate incomeTypeId
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.incomeTypeId)) {
      console.error(`  FAIL: ${fileName} — duplicate incomeTypeId "${entry.incomeTypeId}"`);
      fileOk = false;
    }
    seen.add(entry.incomeTypeId);

    // Check incomeTypeId exists in income-types.json
    if (!knownIncomeTypeIds.has(entry.incomeTypeId)) {
      console.error(`  FAIL: ${fileName} — incomeTypeId "${entry.incomeTypeId}" not found in income-types.json`);
      fileOk = false;
    }

    // Validate against schema
    const schemaErrors = validateAgainstSchema(entry, incomeSchema);
    for (const err of schemaErrors) {
      console.error(`  FAIL: ${fileName} — ${err.path}: ${err.message}`);
      fileOk = false;
    }
  }

  return fileOk;
}

function validateHouseholdFile(filePath, entries) {
  const fileName = filePath.replace(/\\/g, "/").split("/").pop();
  let fileOk = true;

  if (!Array.isArray(entries)) {
    console.error(`  FAIL: ${fileName} — expected an array of rule objects`);
    return false;
  }

  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.rule)) {
      console.error(`  FAIL: ${fileName} — duplicate rule "${entry.rule}"`);
      fileOk = false;
    }
    seen.add(entry.rule);

    const schemaErrors = validateAgainstSchema(entry, householdSchema);
    for (const err of schemaErrors) {
      console.error(`  FAIL: ${fileName} — ${err.path}: ${err.message}`);
      fileOk = false;
    }
  }

  return fileOk;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);

// If no args, use the six expected program files
if (args.length === 0) {
  const illinoisDir = resolve(rootDir, "rules/illinois");
  const incomeFiles = ["snap.json", "medicaid-magi.json", "tanf.json"].map(
    (f) => resolve(illinoisDir, f)
  );
  const householdFiles = ["snap-household.json", "tanf-household.json", "medicaid-household.json"].map(
    (f) => resolve(illinoisDir, f)
  );
  args.push(...incomeFiles, ...householdFiles);
}

for (const filePath of args) {
  const resolvedPath = resolve(rootDir, filePath);
  const fileName = filePath.replace(/\\/g, "/").split("/").pop();

  if (!existsSync(resolvedPath)) {
    console.log(`SKIP: ${fileName} — file does not exist yet`);
    continue;
  }

  let entries;
  try {
    entries = loadJSON(resolvedPath);
  } catch (err) {
    console.error(`FAIL: ${fileName} — could not parse JSON (${err.message})`);
    exitCode = 1;
    continue;
  }

  const fileType = classifyFile(filePath);

  let ok;
  if (fileType === "income") {
    ok = validateIncomeFile(filePath, entries);
  } else if (fileType === "household") {
    ok = validateHouseholdFile(filePath, entries);
  } else {
    // Unknown type — try to infer from content
    if (Array.isArray(entries) && entries.length > 0) {
      const first = entries[0];
      if (first.incomeTypeId !== undefined) {
        ok = validateIncomeFile(filePath, entries);
      } else if (first.model !== undefined) {
        ok = validateHouseholdFile(filePath, entries);
      } else if (first.rule !== undefined) {
        // Could be either — try household first (more specific)
        ok = validateHouseholdFile(filePath, entries);
      } else {
        console.error(`FAIL: ${fileName} — could not determine file type from content`);
        ok = false;
      }
    } else if (Array.isArray(entries) && entries.length === 0) {
      console.log(`OK: ${fileName} — empty array (valid)`);
      ok = true;
    } else {
      console.error(`FAIL: ${fileName} — expected an array`);
      ok = false;
    }
  }

  if (ok) {
    console.log(`PASS: ${fileName}`);
  } else {
    exitCode = 1;
  }
}

process.exit(exitCode);