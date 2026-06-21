
const HOUSEHOLD_SIZE_DISTRIBUTION = [
  { size: 1, weight: 0.285 },   // 28-29%
  { size: 2, weight: 0.345 },   // 34-35%
  { size: 3, weight: 0.155 },   // 15-16%
  { size: 4, weight: 0.125 },   // 12-13%
  { size: 5, weight: 0.055 },   // 5+ person share, split: 5-person ~5.5%
  { size: 6, weight: 0.025 },   // 6-person ~2%
  { size: 7, weight: 0.010 },   // 7+ person ~0.5%
];

const INCOME_BRACKET_DISTRIBUTION = [
  { min: 0,      max: 25000,   weight: 0.145, label: "Under $25,000" },
  { min: 25000,  max: 50000,   weight: 0.167, label: "$25,000 to $49,999" },
  { min: 50000,  max: 75000,   weight: 0.151, label: "$50,000 to $74,999" },
  { min: 75000,  max: 100000,  weight: 0.118, label: "$75,000 to $99,999" },
  { min: 100000, max: 150000,  weight: 0.163, label: "$100,000 to $149,999" },
  { min: 150000, max: 200000,  weight: 0.095, label: "$150,000 to $199,999" },
  { min: 200000, max: Infinity, weight: 0.161, label: "$200,000 and above" },
];

const INCOME_TYPE_WEIGHTS = [
  { id: "earned_income", weight: 0.40 },
  { id: "child_support_received", weight: 0.12 },
  { id: "self_employment", weight: 0.10 },
  { id: "ssdi", weight: 0.08 },
  { id: "ssi", weight: 0.06 },
  { id: "unemployment", weight: 0.06 },
  { id: "social_security", weight: 0.05 },
  { id: "lump_sum", weight: 0.04 },
  { id: "tanf_cash", weight: 0.03 },
  { id: "pension", weight: 0.03 },
  { id: "veterans_benefits", weight: 0.02 },
  { id: "eitc_refund", weight: 0.01 },
];

function weightedSelect(items) {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function incomeInBracket(bracket) {
  if (bracket.max === Infinity) {
    return 200000 + Math.floor(Math.random() * 300000 * Math.random());
  }
  const range = bracket.max - bracket.min;
  const position = Math.sqrt(Math.random());
  return Math.floor(bracket.min + range * position);
}

function assignRelationship(age, isFirstNonPrimary) {
  if (age >= 18) {
    return isFirstNonPrimary ? "spouse" : "child";
  }
  return age < 18 ? "child" : "child";
}

export function generateHousehold() {
  const sizeEntry = weightedSelect(HOUSEHOLD_SIZE_DISTRIBUTION);
  const householdSize = sizeEntry.size;

  const bracket = weightedSelect(INCOME_BRACKET_DISTRIBUTION);
  const totalAnnualIncome = incomeInBracket(bracket);
  const totalMonthlyIncome = Math.round(totalAnnualIncome / 12);

  const members = [{ id: "person1", relationship: "self", age: randInt(22, 65) }];

  for (let i = 2; i <= householdSize; i++) {
    const age = householdSize <= 2
      ? randInt(22, 70)  // Small household: adults
      : randInt(3, 40);  // Larger household: mix of ages
    members.push({
      id: `person${i}`,
      relationship: assignRelationship(age, i === 2),
      age,
    });
  }

  const incomeCount = Math.min(householdSize, 1 + Math.floor(Math.random() * 2));
  const incomeItems = [];
  const usedIncomeTypes = new Set();

  for (let i = 0; i < incomeCount; i++) {
    let incomeType;
    const available = INCOME_TYPE_WEIGHTS.filter((t) => !usedIncomeTypes.has(t.id));
    if (available.length > 0) {
      incomeType = weightedSelect(available);
    } else {
      incomeType = weightedSelect(INCOME_TYPE_WEIGHTS);
    }
    usedIncomeTypes.add(incomeType.id);

    const person = members[Math.floor(Math.random() * members.length)];
    const monthlyAmount = Math.max(50, Math.round(
      (totalMonthlyIncome / incomeCount) * (0.3 + Math.random() * 0.7)
    ));

    incomeItems.push({
      incomeTypeId: incomeType.id,
      amount: monthlyAmount,
      personId: person.id,
    });
  }

  const facts = {
    separateFoodPrep: Math.random() < 0.1,
    elderlyDisabledSeparate: Math.random() < 0.05,
    hasDependentChild: members.some((m) => m.age !== undefined && m.age < 18),
    receives_child_support: incomeItems.some((i) => i.incomeTypeId === "child_support_received"),
    pays_child_support: false,
    self_employed: incomeItems.some((i) => i.incomeTypeId === "self_employment"),
    has_disability_member: incomeItems.some((i) =>
      ["ssdi", "ssi"].includes(i.incomeTypeId)
    ),
  };

  const taxFacts = {
    filerId: "person1",
    spouseFilerId: members.some((m) => m.relationship === "spouse") ? "person2" : null,
    dependentIds: members.filter((m) => m.id !== "person1" && m.age !== undefined && m.age < 18).map((m) => m.id),
    nonFilerIds: members.filter((m) => m.id !== "person1" && (m.age === undefined || m.age >= 18)).map((m) => m.id),
  };

  return { members, incomeItems, facts, residenceFacts: facts, taxFacts };
}

export function generateSweep(count = 3000) {
  const households = [];
  for (let i = 0; i < count; i++) {
    households.push(generateHousehold());
  }
  return households;
}