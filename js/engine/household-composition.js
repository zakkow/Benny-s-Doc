
export function determineSnapHousehold(members, facts = {}) {
  const included = new Set();

  if (members.length === 0) return [];

  const primary = members[0];
  included.add(primary.id);

  for (const member of members) {
    if (member.id === primary.id) continue;

    if (member.relationship === "spouse") {
      included.add(member.id);
      continue;
    }

    if (
      (member.relationship === "child" && member.age !== undefined && member.age < 22) ||
      (primary.relationship === "child" && primary.age !== undefined && primary.age < 22 && member.relationship === "parent")
    ) {
      included.add(member.id);
      continue;
    }

    if (
      member.relationship === "other dependent" &&
      member.age !== undefined &&
      member.age < 18
    ) {
      included.add(member.id);
      continue;
    }

    if (facts.elderlyDisabledSeparate && member.age !== undefined && member.age >= 60) {
      continue;
    }

    if (!facts.separateFoodPrep) {
      included.add(member.id);
    }
  }

  return Array.from(included);
}

export function determineTanfHousehold(members, facts = {}) {
  const included = new Set();

  if (members.length === 0) return [];

  const primary = members[0];
  included.add(primary.id);

  const hasDependentChild = facts.hasDependentChild ||
    members.some(m => m.relationship === "child" && m.age !== undefined && m.age < 18);

  if (hasDependentChild) {
    for (const member of members) {
      if (member.id === primary.id) continue;

      if (member.relationship === "spouse" || member.relationship === "child") {
        included.add(member.id);
      }
    }
  }

  return Array.from(included);
}

export function determineMedicaidHousehold(members, taxFacts = {}) {
  const included = new Set();

  if (members.length === 0) return [];

  const { filerId, spouseFilerId, dependentIds = [], nonFilerIds = [] } = taxFacts;

  if (filerId) {
    included.add(filerId);
    if (spouseFilerId) included.add(spouseFilerId);
    for (const depId of dependentIds) {
      included.add(depId);
    }

    for (const nfId of nonFilerIds) {
    }
  } else {
    included.add(members[0].id);
  }

  return Array.from(included);
}

export function compareHouseholds(households, ruleFiles = {}) {
  const conflicts = [];
  const programNames = ["snap", "tanf", "medicaid"];

  const allPersonIds = new Set();
  for (const prog of programNames) {
    for (const personId of households[prog] || []) {
      allPersonIds.add(personId);
    }
  }

  for (const personId of allPersonIds) {
    const inclusion = {};
    for (const prog of programNames) {
      inclusion[prog] = (households[prog] || []).includes(personId);
    }

    const statuses = programNames.map((prog) => inclusion[prog]);
    if (statuses.every((status) => status === statuses[0])) {
      continue;
    }

    const citations = [];
    for (const prog of programNames) {
      const fileKey = prog === "medicaid" ? "medicaid-household" : `${prog}-household`;
      const rules = ruleFiles[fileKey];
      if (rules && rules.length > 0) {
        const citation = rules[0].citation;
        if (!citations.some((c) => c.section === citation.section)) {
          citations.push(citation);
        }
      }
    }

    conflicts.push({
      personId,
      programs: programNames,
      inclusion,
      citations,
    });
  }

  return conflicts;
}

export function runCompositionCheck(household, ruleFiles = {}) {
  const { members = [], residenceFacts = {}, taxFacts = {} } = household;

  const snap = determineSnapHousehold(members, residenceFacts);
  const tanf = determineTanfHousehold(members, residenceFacts);
  const medicaid = determineMedicaidHousehold(members, taxFacts);

  const households = { snap, tanf, medicaid };

  const ruleFileMap = {};
  if (ruleFiles.snapHousehold) ruleFileMap["snap-household"] = ruleFiles.snapHousehold;
  if (ruleFiles.tanfHousehold) ruleFileMap["tanf-household"] = ruleFiles.tanfHousehold;
  if (ruleFiles.medicaidHousehold) ruleFileMap["medicaid-household"] = ruleFiles.medicaidHousehold;

  const conflicts = compareHouseholds(households, ruleFileMap);

  return { households, conflicts };
}