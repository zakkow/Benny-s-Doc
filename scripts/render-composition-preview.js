import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseHTML } from "linkedom";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const incomeTypes = JSON.parse(
  readFileSync(resolve(rootDir, "rules/income-types.json"), "utf-8")
);

global.fetch = async (url) => {
  if (String(url).includes("income-types.json")) {
    return { json: async () => incomeTypes };
  }
  throw new Error(`Unexpected fetch: ${url}`);
};

const { window } = parseHTML("<!DOCTYPE html><html><body></body></html>");
global.document = window.document;
global.requestAnimationFrame = (cb) => cb();

const engine = await import(pathToFileURL(resolve(rootDir, "js/engine/household-composition.js")).href);
const labels = await import(pathToFileURL(resolve(rootDir, "js/utils/income-type-labels.js")).href);
await labels.loadIncomeTypeLabels();
const { createConflictCard } = await import(pathToFileURL(resolve(rootDir, "js/components/conflict-card.js")).href);

const ruleFiles = {
  snapHousehold: JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/snap-household.json"), "utf-8")),
  tanfHousehold: JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/tanf-household.json"), "utf-8")),
  medicaidHousehold: JSON.parse(readFileSync(resolve(rootDir, "rules/illinois/medicaid-household.json"), "utf-8")),
};

const spouseHousehold = {
  members: [
    { id: "person1", relationship: "self", age: 30 },
    { id: "person2", relationship: "spouse", age: 24 },
  ],
  residenceFacts: { separateFoodPrep: false, elderlyDisabledSeparate: false, hasDependentChild: false },
  taxFacts: {
    filerId: "person1",
    spouseFilerId: null,
    dependentIds: [],
    nonFilerIds: ["person2"],
  },
};

function describePerson(personId, members) {
  const member = members.find((m) => m.id === personId);
  const parts = [personId.replace("person", "Person ")];
  if (member.relationship && member.relationship !== "self") parts.push(member.relationship);
  if (member.age) parts.push(`${member.age} years old`);
  return parts.join(", ");
}

function formatProgramName(prog) {
  return { snap: "SNAP", tanf: "TANF", medicaid: "Medicaid (MAGI)" }[prog] || prog;
}

function compareHouseholdsOld(households) {
  const conflicts = [];
  const programNames = ["snap", "tanf", "medicaid"];
  for (let i = 0; i < programNames.length; i++) {
    for (let j = i + 1; j < programNames.length; j++) {
      const progA = programNames[i];
      const progB = programNames[j];
      const setA = new Set(households[progA] || []);
      const setB = new Set(households[progB] || []);
      for (const personId of new Set([...setA, ...setB])) {
        const inA = setA.has(personId);
        const inB = setB.has(personId);
        if (inA !== inB) {
          conflicts.push({
            personId,
            programs: [inA ? progA : progB, inA ? progB : progA],
          });
        }
      }
    }
  }
  return conflicts;
}

function renderOldCardsText(household, households, conflicts) {
  return conflicts
    .filter((c) => c.personId === "person2")
    .map((conflict, index) => {
      const lines = [
        `┌─ Card ${index + 1} ─────────────────────────────────────`,
        describePerson(conflict.personId, household.members),
      ];
      for (const prog of conflict.programs) {
        const included = households[prog].includes(conflict.personId);
        lines.push(
          `  [${formatProgramName(prog)}]  ${included ? "Included in Household" : "Not Included in Household"}`
        );
      }
      lines.push("  Flag This as Inaccurate");
      lines.push("└──────────────────────────────────────────────────");
      return lines.join("\n");
    });
}

function renderNewCardsText(result, household) {
  return result.conflicts
    .filter((c) => c.personId === "person2")
    .map((conflict, index) => {
      const card = createConflictCard(
        {
          personId: conflict.personId,
          programs: conflict.programs,
          inclusion: conflict.inclusion,
          citations: conflict.citations,
        },
        { labelType: "composition", labelText: describePerson(conflict.personId, household.members) }
      );

      const lines = [
        `┌─ Card ${index + 1} ─────────────────────────────────────`,
        describePerson(conflict.personId, household.members),
      ];

      for (const row of card.querySelectorAll(".composition-status-row")) {
        const cells = row.querySelectorAll("span");
        lines.push(`  ${cells[0].textContent} — ${cells[1].textContent}`);
      }

      for (const cite of card.querySelectorAll(".citation-block")) {
        lines.push(`  ${cite.textContent.replace(/\s+/g, " ").trim()}`);
      }

      lines.push("  Flag This as Inaccurate");
      lines.push("└──────────────────────────────────────────────────");
      return lines.join("\n");
    });
}

const result = engine.runCompositionCheck(
  {
    members: spouseHousehold.members,
    residenceFacts: spouseHousehold.residenceFacts,
    taxFacts: spouseHousehold.taxFacts,
  },
  ruleFiles
);

const oldConflicts = compareHouseholdsOld(result.households);
const oldCards = renderOldCardsText(spouseHousehold, result.households, oldConflicts);
const newCards = renderNewCardsText(result, spouseHousehold);

console.log("BEFORE (pairwise — 2 cards for Person 2):\n");
oldCards.forEach((text) => console.log(`${text}\n`));
console.log(`Total cards: ${oldCards.length}`);

console.log("\nAFTER (grouped by person — 1 card for Person 2):\n");
newCards.forEach((text) => console.log(`${text}\n`));
console.log(`Total cards: ${newCards.length}`);
