
function lookupIncomeRule(incomeTypeId, ruleFile) {
  if (!ruleFile || !Array.isArray(ruleFile)) return null;
  return ruleFile.find((r) => r.incomeTypeId === incomeTypeId) || null;
}

function treatmentsDiverge(ruleA, ruleB) {
  if (!ruleA || !ruleB) return false;

  if (ruleA.counted !== ruleB.counted) return true;

  const treatmentDiff = ruleA.treatment !== ruleB.treatment;
  const deductionDiff =
    (ruleA.deduction || null) !== (ruleB.deduction || null);
  return treatmentDiff || deductionDiff;
}

export function runIncomeComparison(household, ruleFiles, composition) {
  const conflicts = [];
  const notCovered = [];
  const programNames = ["snap", "tanf", "medicaid"];

  const { incomeItems = [] } = household;

  for (const item of incomeItems) {
    const { incomeTypeId, personId } = item;

    const rules = {
      snap: lookupIncomeRule(incomeTypeId, ruleFiles.snap),
      tanf: lookupIncomeRule(incomeTypeId, ruleFiles.tanf),
      medicaid: lookupIncomeRule(incomeTypeId, ruleFiles.medicaidMagi),
    };

    const personInHousehold = {
      snap: composition.snap ? composition.snap.includes(personId) : false,
      tanf: composition.tanf ? composition.tanf.includes(personId) : false,
      medicaid: composition.medicaid ? composition.medicaid.includes(personId) : false,
    };

    for (const prog of programNames) {
      if (!rules[prog] && personInHousehold[prog]) {
        notCovered.push({ incomeTypeId, program: prog });
      }
    }

    const divergence = {};
    const citations = [];
    const programsWithRules = [];

    for (const prog of programNames) {
      if (!personInHousehold[prog]) {
        continue;
      }

      const rule = rules[prog];
      if (!rule) {
        divergence[prog] = { notCovered: true };
        continue;
      }

      programsWithRules.push(prog);
      divergence[prog] = {
        counted: rule.counted,
        treatment: rule.treatment,
        deduction: rule.deduction,
      };
      citations.push(rule.citation);
    }

    if (programsWithRules.length < 2) {
      continue;
    }

    let hasDivergence = false;
    for (let i = 0; i < programsWithRules.length; i++) {
      for (let j = i + 1; j < programsWithRules.length; j++) {
        if (treatmentsDiverge(rules[programsWithRules[i]], rules[programsWithRules[j]])) {
          hasDivergence = true;
          break;
        }
      }
      if (hasDivergence) {
        break;
      }
    }

    if (!hasDivergence) {
      continue;
    }

    const existing = conflicts.find(
      (c) => c.incomeTypeId === incomeTypeId && c.personId === personId
    );
    if (existing) {
      continue;
    }

    const uniqueCitations = [];
    for (const citation of citations) {
      if (!uniqueCitations.some((c) => c.section === citation.section)) {
        uniqueCitations.push(citation);
      }
    }

    conflicts.push({
      incomeTypeId,
      personId,
      programs: programNames,
      divergence,
      citations: uniqueCitations,
    });
  }

  return { conflicts, notCovered };
}