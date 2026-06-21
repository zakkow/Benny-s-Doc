
import { createConflictCard } from "./conflict-card.js";
import { runCompositionCheck } from "../engine/household-composition.js";
import { runIncomeComparison } from "../engine/income-comparison.js";
import { runAdaptiveBand } from "../engine/adaptive-band.js";
import { fetchExplanation } from "../services/ai-explanation.js";
import CONFIG from "../config.js";
import { formatCurrency, formatCurrencyMonthly } from "../utils/format-currency.js";
import { getIncomeTypeLabel } from "../utils/income-type-labels.js";

let resources = [];

const STORAGE_KEY = "bennysdoc_past_reports";

export async function loadResources() {
  const res = await fetch("/resources/illinois-resources.json");
  resources = await res.json();
}

function saveReportToStorage(householdData, compositionResult, incomeResult) {
  try {
    const pastReports = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    const report = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      householdData: {
        members: householdData.members,
        incomeItems: householdData.incomeItems,
        facts: householdData.facts,
      },
      summary: {
        compositionConflicts: compositionResult.conflicts.length,
        incomeConflicts: incomeResult.conflicts.length,
      },
    };
    pastReports.unshift(report);
    if (pastReports.length > 50) {
      pastReports.pop();
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pastReports));
  } catch (error) {
    console.error("Failed to save report to local storage:", error);
  }
}

export function getPastReports() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (error) {
    console.error("Failed to read past reports from local storage:", error);
    return [];
  }
}

export function deleteReport(reportId) {
  try {
    const pastReports = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    const filtered = pastReports.filter((r) => r.id !== reportId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch (error) {
    console.error("Failed to delete report from local storage:", error);
  }
}

export function renderReport(
  container,
  householdData,
  ruleFiles,
  onNewCheck,
  onGoHome,
  onViewPatterns
) {
  container.innerHTML = "";

  const nav = document.createElement("div");
  nav.className = "nav-row";

  const homeButton = document.createElement("button");
  homeButton.textContent = "Home";
  homeButton.addEventListener("click", () => onGoHome());
  nav.appendChild(homeButton);

  const patternsButton = document.createElement("button");
  patternsButton.textContent = "Scenario Patterns";
  patternsButton.addEventListener("click", () => onViewPatterns());
  nav.appendChild(patternsButton);

  const report = document.createElement("div");
  report.className = "report";

  report.appendChild(nav);


  const compositionInput = {
    members: householdData.members,
    residenceFacts: householdData.facts || {},
    taxFacts: buildTaxFacts(householdData),
  };
  const compositionResult = runCompositionCheck(compositionInput, {
    snapHousehold: ruleFiles.snapHousehold,
    tanfHousehold: ruleFiles.tanfHousehold,
    medicaidHousehold: ruleFiles.medicaidHousehold,
  });

  const incomeResult = runIncomeComparison(
    { incomeItems: householdData.incomeItems },
    { snap: ruleFiles.snap, medicaidMagi: ruleFiles.medicaidMagi, tanf: ruleFiles.tanf },
    compositionResult.households
  );

  const bandResult = runAdaptiveBand(
    { incomeItems: householdData.incomeItems },
    { snap: ruleFiles.snap, medicaidMagi: ruleFiles.medicaidMagi, tanf: ruleFiles.tanf },
    compositionResult.households,
    runIncomeComparison
  );

  report.appendChild(renderScope(compositionResult, incomeResult, ruleFiles));

  report.appendChild(renderSummary(compositionResult, incomeResult, householdData));

  if (compositionResult.conflicts.length > 0) {
    report.appendChild(renderSectionTitle("Household Composition Conflicts"));
    const note = document.createElement("p");
    note.className = "report-note";
    note.textContent = "These programs disagree on who counts as a household member. This affects which income is even evaluated for each program.";
    report.appendChild(note);

    for (const conflict of compositionResult.conflicts) {
      const card = createConflictCard(
        {
          personId: conflict.personId,
          programs: conflict.programs,
          inclusion: conflict.inclusion,
          citations: conflict.citations,
        },
        { labelType: "composition", labelText: describePerson(conflict.personId, householdData.members) }
      );
      report.appendChild(card);
    }
  }

  if (incomeResult.conflicts.length > 0) {
    report.appendChild(renderSectionTitle("Income Treatment Conflicts"));
    const note = document.createElement("p");
    note.className = "report-note";
    note.textContent = "These programs treat the same dollar differently for the same household member.";
    report.appendChild(note);

    for (const conflict of incomeResult.conflicts) {
      const incomeItem = householdData.incomeItems.find(
        (item) => item.incomeTypeId === conflict.incomeTypeId
      );
      const amountText = incomeItem ? formatCurrencyMonthly(incomeItem.amount) : "";

      const card = createConflictCard(conflict, {
        amountText,
        explanationState: "loading",
      });
      report.appendChild(card);

      const disagreeingPair = findDisagreeingProgramPair(conflict);
      if (disagreeingPair) {
        fetchExplanation(
          { ...conflict.divergence[disagreeingPair[0]], _programName: formatProgramName(disagreeingPair[0]) },
          { ...conflict.divergence[disagreeingPair[1]], _programName: formatProgramName(disagreeingPair[1]) },
          conflict.incomeTypeId,
          incomeItem ? incomeItem.amount : 0,
          CONFIG.GROQ_API_KEY,
          { model: CONFIG.GROQ_MODEL }
        ).then((explanation) => {
          if (typeof card.updateExplanation === "function") {
            card.updateExplanation(explanation);
          }
        });
      } else if (typeof card.updateExplanation === "function") {
        card.updateExplanation(null);
      }
    }
  } else {
    report.appendChild(renderSectionTitle("Income Treatment Conflicts"));
    const p = document.createElement("p");
    p.className = "report-note report-note-calm";
    p.textContent = "No income treatment conflicts found between these programs for this household.";
    report.appendChild(p);
  }

  report.appendChild(renderSectionTitle("Income Sensitivity"));
  if (bandResult.thresholds.length > 0) {
    const ul = document.createElement("ul");
    ul.className = "sensitivity-list";
    for (const t of bandResult.thresholds) {
      const li = document.createElement("li");
      const dirPhrase = t.direction === "up" ? "an increase" : "a decrease";
      li.textContent = `At ${dirPhrase} of ${formatCurrency(t.delta)}/month from the current amount, a conflict change was detected.`;
      ul.appendChild(li);
    }
    report.appendChild(ul);
  } else {
    const p = document.createElement("p");
    p.className = "report-note report-note-calm";
    p.textContent = `Within ±${formatCurrency(bandResult.band.bound)}/month of the current income, no new conflicts appeared or disappeared.`;
    report.appendChild(p);
  }

  report.appendChild(renderResources(compositionResult, incomeResult));

  report.appendChild(renderClosingStatement(compositionResult, incomeResult));

  report.appendChild(renderDisclaimer());

  report.appendChild(renderActions(onNewCheck));

  saveReportToStorage(householdData, compositionResult, incomeResult);

  container.appendChild(report);
}

function buildTaxFacts(householdData) {
  const primary = householdData.members[0];
  return {
    filerId: primary ? primary.id : "person1",
    spouseFilerId: null,
    dependentIds: [],
    nonFilerIds: householdData.members.slice(1).map((m) => m.id),
  };
}

function findDisagreeingProgramPair(conflict) {
  const programs = ["snap", "tanf", "medicaid"].filter((prog) => {
    const entry = conflict.divergence[prog];
    return entry && !entry.notCovered;
  });

  for (let i = 0; i < programs.length; i++) {
    for (let j = i + 1; j < programs.length; j++) {
      const left = conflict.divergence[programs[i]];
      const right = conflict.divergence[programs[j]];
      if (
        left.counted !== right.counted ||
        left.treatment !== right.treatment ||
        (left.deduction || null) !== (right.deduction || null)
      ) {
        return [programs[i], programs[j]];
      }
    }
  }

  return null;
}

function describePerson(personId, members) {
  const member = members.find((m) => m.id === personId);
  if (!member) return personId;
  const parts = [personId.replace("person", "Person ")];
  if (member.relationship && member.relationship !== "self") {
    parts.push(member.relationship);
  }
  if (member.age) {
    parts.push(`${member.age} years old`);
  }
  return parts.join(", ");
}


function formatProgramName(prog) {
  var names = {
    snap: "SNAP",
    tanf: "TANF",
    medicaid: "Medicaid (MAGI)",
  };
  return names[prog] || prog;
}


function renderSectionTitle(text) {
  const h2 = document.createElement("h2");
  h2.className = "report-section-title";
  h2.textContent = text;
  return h2;
}

function renderScope(compositionResult, incomeResult, ruleFiles) {
  const div = document.createElement("div");
  div.className = "scope-statement";

  const p = document.createElement("p");
  p.className = "report-note";

  const programs = ["SNAP", "Medicaid (MAGI)", "TANF"];
  const incomeTypesChecked = new Set(
    incomeResult.conflicts.map((c) => c.incomeTypeId)
  );
  incomeResult.notCovered.forEach((nc) => incomeTypesChecked.add(nc.incomeTypeId));

  const typesList = incomeTypesChecked.size > 0
    ? Array.from(incomeTypesChecked).map(getIncomeTypeLabel).join(", ")
    : "none yet encoded";

  p.textContent = `This report checks Illinois ${programs.join(", ")} rules for ${typesList} income types across ${compositionResult.households.snap.length + compositionResult.households.tanf.length + compositionResult.households.medicaid.length} household members. Income types not listed here have not yet been encoded with rule data and are not covered by this analysis.`;
  div.appendChild(p);
  return div;
}

function renderSummary(compositionResult, incomeResult, householdData) {
  const div = document.createElement("div");
  div.className = "report-summary";

  div.appendChild(renderSectionTitle("Summary"));

  const p = document.createElement("p");
  p.className = "report-note";
  p.textContent = buildSummaryCopy(compositionResult, incomeResult, householdData);
  div.appendChild(p);

  return div;
}

function buildSummaryCopy(compositionResult, incomeResult, householdData) {
  const compositionCount = compositionResult.conflicts.length;
  const incomeCount = incomeResult.conflicts.length;
  const sentences = [];

  if (compositionCount > 0) {
    sentences.push(
      `This household has ${compositionCount} household composition conflict${compositionCount === 1 ? "" : "s"}.`
    );
  } else {
    sentences.push("No household composition conflicts were found.");
  }

  if (incomeCount > 0) {
    sentences.push(
      `This household has ${incomeCount} income treatment conflict${incomeCount === 1 ? "" : "s"}.`
    );
  } else {
    sentences.push("No income treatment conflicts were found.");
  }

  const headline = buildHeadlineFinding(compositionResult, incomeResult, householdData);
  if (headline) {
    sentences.push(headline);
  }

  return sentences.join(" ");
}

function buildHeadlineFinding(compositionResult, incomeResult, householdData) {
  if (compositionResult.conflicts.length > 0) {
    const conflict = compositionResult.conflicts[0];
    const person = describePerson(conflict.personId, householdData.members);
    const includedPrograms = [];
    const excludedPrograms = [];

    for (const prog of ["snap", "tanf", "medicaid"]) {
      const name = formatProgramName(prog);
      if (conflict.inclusion[prog]) {
        includedPrograms.push(name);
      } else {
        excludedPrograms.push(name);
      }
    }

    return `The most significant finding is that ${person} is included in ${includedPrograms.join(" and ")}'s household but not in ${excludedPrograms.join(" or ")}'s household.`;
  }

  if (incomeResult.conflicts.length > 0) {
    const conflict = incomeResult.conflicts[0];
    const label = getIncomeTypeLabel(conflict.incomeTypeId);
    const disagreeingPair = findDisagreeingProgramPair(conflict);

    if (disagreeingPair) {
      const [programA, programB] = disagreeingPair;
      const nameA = formatProgramName(programA);
      const nameB = formatProgramName(programB);
      const dataA = conflict.divergence[programA];
      const dataB = conflict.divergence[programB];

      if (dataA.counted && !dataB.counted) {
        return `The most significant finding is that ${nameA} counts ${label} as income while ${nameB} exempts it.`;
      }
      if (!dataA.counted && dataB.counted) {
        return `The most significant finding is that ${nameB} counts ${label} as income while ${nameA} exempts it.`;
      }
    }

    return `The most significant finding is that ${label} is treated differently across these programs.`;
  }

  return null;
}

function renderResources(compositionResult, incomeResult) {
  const div = document.createElement("div");
  div.className = "resources-section";

  const title = document.createElement("h2");
  title.className = "report-section-title";
  title.textContent = "Relevant Resources";
  div.appendChild(title);

  const involvedPrograms = new Set();
  for (const c of compositionResult.conflicts) {
    c.programs.forEach((p) => involvedPrograms.add(p));
  }
  for (const c of incomeResult.conflicts) {
    c.programs.forEach((p) => involvedPrograms.add(p));
  }

  const matchedResources = resources.filter((r) =>
    r.findingTypes.some((ft) => involvedPrograms.has(ft) || ft === "general")
  );

  const toShow = matchedResources.length > 0 ? matchedResources : resources;

  for (const res of toShow) {
    const item = document.createElement("div");
    item.className = "resource-item";

    const name = document.createElement("div");
    name.className = "resource-name";
    name.textContent = res.name;
    item.appendChild(name);

    const desc = document.createElement("div");
    desc.className = "resource-desc";
    desc.textContent = res.description;
    item.appendChild(desc);

    const contact = document.createElement("div");
    contact.className = "resource-contact mono";
    contact.textContent = res.contact;
    item.appendChild(contact);

    if (res.url) {
      const link = document.createElement("a");
      link.href = res.url;
      link.className = "resource-url";
      link.textContent = res.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      item.appendChild(link);
    }

    div.appendChild(item);
  }

  return div;
}

function renderClosingStatement(compositionResult, incomeResult) {
  const div = document.createElement("div");
  div.className = "closing-statement";

  const p = document.createElement("p");
  p.className = "report-note";

  const totalConflicts =
    compositionResult.conflicts.length + incomeResult.conflicts.length;

  if (totalConflicts === 0) {
    p.textContent =
      "This analysis found no conflicts between how Illinois SNAP, Medicaid (MAGI), and TANF treat this household\u2019s income and membership. This is not a determination of eligibility for any program. If you believe something is incorrect, use the flag link below to let us know.";
  } else {
    const findingTypes = [];
    if (compositionResult.conflicts.length > 0) findingTypes.push("household composition");
    if (incomeResult.conflicts.length > 0) findingTypes.push("income treatment");
    const typeStr = findingTypes.join(" and ");

    p.innerHTML =
      `This analysis found ${totalConflicts} ${typeStr} conflict${totalConflicts > 1 ? "s" : ""} that ${totalConflicts > 1 ? "are" : "is"} worth bringing to a qualified benefits navigator or the issuing agency for clarification. ` +
      `The IDHS Help Line (1-800-843-6154) can connect you with program-specific information. ` +
      `These findings are based on the specific rule sections cited with each conflict and should be confirmed with the agency before making any decisions.`;
  }

  div.appendChild(p);
  return div;
}

export function renderDisclaimer() {
  const div = document.createElement("div");
  div.className = "legal-disclaimer";

  const p = document.createElement("p");
  p.textContent =
    "Benny's Doc identifies places where Illinois SNAP, Medicaid, and TANF rules appear to treat the same income or household fact differently, based on the public policy manual sections cited with each finding. This is not legal, financial, or benefits-eligibility advice, and it is not a determination of your eligibility for any program. Rules change, and this tool may not reflect the most recent updates \u2014 always confirm with the issuing agency or a qualified benefits navigator before making a decision based on these findings. If something here looks wrong, use the flag link on that finding.";

  div.appendChild(p);
  return div;
}

function renderActions(onNewCheck) {
  const div = document.createElement("div");
  div.className = "actions-row";

  const exportPdfBtn = document.createElement("button");
  exportPdfBtn.className = "btn btn-secondary";
  exportPdfBtn.textContent = "Export as PDF";
  exportPdfBtn.addEventListener("click", () => window.print());
  div.appendChild(exportPdfBtn);

  const newCheckBtn = document.createElement("button");
  newCheckBtn.className = "btn btn-primary";
  newCheckBtn.textContent = "Check Another Household";
  newCheckBtn.addEventListener("click", () => onNewCheck());
  div.appendChild(newCheckBtn);

  return div;
}