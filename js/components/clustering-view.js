import { runCompositionCheck } from "../engine/household-composition.js";
import { runIncomeComparison } from "../engine/income-comparison.js";
import { generateSweep } from "../engine/synthetic-sweep.js";
import { createInfoTooltip } from "./info-tooltip.js";

const SWEEP_SIZE = 3000;

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

function addDisagreeingProgramPairs(statusByProgram, counts, isInclusion = false) {
  const PROGRAMS = ["snap", "tanf", "medicaid"];

  for (let i = 0; i < PROGRAMS.length; i++) {
    for (let j = i + 1; j < PROGRAMS.length; j++) {
      const left = statusByProgram[PROGRAMS[i]];
      const right = statusByProgram[PROGRAMS[j]];

      if (left === undefined || right === undefined) {
        continue;
      }

      if (isInclusion) {
        const leftValue = left;
        const rightValue = right;
        if (leftValue !== rightValue) {
          const pair = [PROGRAMS[i], PROGRAMS[j]].sort().join("+");
          counts[pair] = (counts[pair] || 0) + 1;
        }
        continue;
      }

      const leftValue = !left.notCovered && left;
      const rightValue = !right.notCovered && right;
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

function buildAggregatedData(ruleFiles) {
  const households = generateSweep(SWEEP_SIZE);
  const incomeTypeCounts = {};
  const programPairCounts = {};
  const compositionConflictCounts = {};
  const incomeTypePairMatrix = {};
  let householdsWithConflicts = 0;
  let totalCompositionConflicts = 0;
  let totalIncomeConflicts = 0;

  for (const household of households) {
    const compositionInput = {
      members: household.members,
      residenceFacts: household.residenceFacts || {},
      taxFacts: household.taxFacts || {},
    };

    const compositionResult = runCompositionCheck(compositionInput, {
      snapHousehold: ruleFiles.snapHousehold,
      tanfHousehold: ruleFiles.tanfHousehold,
      medicaidHousehold: ruleFiles.medicaidHousehold,
    });

    const incomeResult = runIncomeComparison(
      { incomeItems: household.incomeItems },
      {
        snap: ruleFiles.snap,
        medicaidMagi: ruleFiles.medicaidMagi,
        tanf: ruleFiles.tanf,
      },
      compositionResult.households
    );

    if (compositionResult.conflicts.length > 0 || incomeResult.conflicts.length > 0) {
      householdsWithConflicts += 1;
    }

    totalCompositionConflicts += compositionResult.conflicts.length;
    totalIncomeConflicts += incomeResult.conflicts.length;

    for (const conflict of incomeResult.conflicts) {
      incomeTypeCounts[conflict.incomeTypeId] = (incomeTypeCounts[conflict.incomeTypeId] || 0) + 1;
      addDisagreeingProgramPairs(conflict.divergence, programPairCounts);
      const pairKey = Object.entries(conflict.divergence || {})
        .filter(([, value]) => value && !value.notCovered)
        .map(([program]) => program)
        .sort()
        .join("+");
      if (pairKey) {
        const matrixKey = `${conflict.incomeTypeId}:${pairKey}`;
        incomeTypePairMatrix[matrixKey] = (incomeTypePairMatrix[matrixKey] || 0) + 1;
      }
    }

    for (const conflict of compositionResult.conflicts) {
      addDisagreeingProgramPairs(conflict.inclusion, compositionConflictCounts, true);
    }
  }

  return {
    totalHouseholds: households.length,
    householdsWithConflicts,
    totalCompositionConflicts,
    totalIncomeConflicts,
    incomeTypeCounts,
    programPairCounts,
    compositionConflictCounts,
    incomeTypePairMatrix,
  };
}

function createMetric(label, value, tooltipKey) {
  const item = document.createElement("div");
  item.className = "clustering-metric";

  const number = document.createElement("div");
  number.className = "clustering-metric-value";
  number.textContent = value;

  const caption = document.createElement("div");
  caption.className = "clustering-metric-label";
  caption.textContent = label;

  if (tooltipKey) {
    const tooltip = createInfoTooltip(tooltipKey);
    if (tooltip) {
      caption.appendChild(document.createTextNode(" "));
      caption.appendChild(tooltip);
    }
  }

  item.append(number, caption);
  return item;
}

function formatProgramLabel(label) {
  return label
    .replace(/snap/gi, "SNAP")
    .replace(/tanf/gi, "TANF")
    .replace(/medicaid/gi, "Medicaid (MAGI)");
}

function createList(title, entries) {
  const section = document.createElement("section");
  section.className = "clustering-list-section";

  const heading = document.createElement("h3");
  heading.className = "clustering-list-title";
  heading.textContent = title;
  section.appendChild(heading);

  const list = document.createElement("div");
  list.className = "clustering-list";

  for (const [label, count] of entries) {
    const item = document.createElement("button");
    item.className = "clustering-list-item";
    item.type = "button";

    const labelText = document.createElement("span");
    labelText.className = "clustering-list-label";
    labelText.textContent = formatProgramLabel(label);

    const countText = document.createElement("span");
    countText.className = "clustering-list-count";
    countText.textContent = count;

    item.append(labelText, countText);
    list.appendChild(item);
  }

  section.appendChild(list);
  return section;
}

function createTrendRow(label, count, maxCount) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "clustering-trend-row";

  const top = document.createElement("div");
  top.className = "clustering-trend-row-top";

  const text = document.createElement("span");
  text.className = "clustering-trend-row-label";
  text.textContent = label;

  const value = document.createElement("span");
  value.className = "clustering-trend-row-value";
  value.textContent = count;

  top.append(text, value);

  const bar = document.createElement("div");
  bar.className = "clustering-trend-bar";
  const fill = document.createElement("span");
  fill.className = "clustering-trend-fill";
  fill.style.width = `${Math.max(10, Math.round((count / maxCount) * 100))}%`;
  bar.appendChild(fill);

  row.append(top, bar);
  return row;
}

export async function renderClusteringView(container, ruleFiles, onBackToLanding) {
  container.innerHTML = "";

  const view = document.createElement("section");
  view.className = "clustering-view";

  const nav = document.createElement("div");
  nav.className = "nav-row";

  const homeButton = document.createElement("button");
  homeButton.textContent = "Home";
  homeButton.addEventListener("click", () => onBackToLanding());
  nav.appendChild(homeButton);

  const patternsButton = document.createElement("button");
  patternsButton.className = "active";
  patternsButton.textContent = "Scenario Patterns";
  nav.appendChild(patternsButton);

  view.appendChild(nav);

  const heading = document.createElement("h1");
  heading.className = "clustering-heading";
  heading.textContent = "Scenario Patterns";
  view.appendChild(heading);

  const intro = document.createElement("p");
  intro.className = "clustering-intro";
  intro.textContent =
    "These charts show the kinds of conflict patterns that appeared in the scenarios we tested.";
  view.appendChild(intro);

  const programLine = document.createElement("p");
  programLine.className = "clustering-program-line";
  programLine.append(document.createTextNode("This view compares "));
  programLine.append(document.createTextNode("SNAP"));
  programLine.appendChild(createInfoTooltip("snap"));
  programLine.append(document.createTextNode(", "));
  programLine.append(document.createTextNode("Medicaid"));
  programLine.appendChild(createInfoTooltip("medicaid"));
  programLine.append(document.createTextNode(", and "));
  programLine.append(document.createTextNode("TANF"));
  programLine.appendChild(createInfoTooltip("tanf"));
  programLine.append(document.createTextNode("."));
  view.appendChild(programLine);

  const note = document.createElement("p");
  note.className = "clustering-note";
  note.textContent =
    "The counts below are signals from synthetic scenarios, not claims about real households or applicants.";
  note.appendChild(document.createTextNode(" "));
  note.appendChild(createInfoTooltip("syntheticScenario"));
  view.appendChild(note);

  const tabRow = document.createElement("div");
  tabRow.className = "clustering-tab-row";

  const overviewTab = document.createElement("button");
  overviewTab.type = "button";
  overviewTab.className = "clustering-tab active";
  overviewTab.textContent = "Overview";

  const detailsTab = document.createElement("button");
  detailsTab.type = "button";
  detailsTab.className = "clustering-tab";
  detailsTab.textContent = "Details";

  tabRow.append(overviewTab, detailsTab);
  view.appendChild(tabRow);

  const metrics = document.createElement("div");
  metrics.className = "clustering-metrics";
  view.appendChild(metrics);

  const overviewPanel = document.createElement("section");
  overviewPanel.className = "clustering-panel";

  const trendHeader = document.createElement("div");
  trendHeader.className = "clustering-panel-header";
  trendHeader.textContent = "Most frequent signals";
  overviewPanel.appendChild(trendHeader);

  const trendList = document.createElement("div");
  trendList.className = "clustering-trend-list";
  overviewPanel.appendChild(trendList);

  view.appendChild(overviewPanel);

  const detailsPanel = document.createElement("section");
  detailsPanel.className = "clustering-panel";
  detailsPanel.hidden = true;
  view.appendChild(detailsPanel);

  const loading = document.createElement("div");
  loading.className = "clustering-loading";
  loading.setAttribute("aria-label", "Loading scenario data");
  loading.hidden = true;
  view.appendChild(loading);

  container.appendChild(view);

  const setActiveTab = (activeTab) => {
    [overviewTab, detailsTab].forEach((tab) => {
      tab.classList.toggle("active", tab === activeTab);
    });
    overviewPanel.hidden = activeTab !== overviewTab;
    detailsPanel.hidden = activeTab !== detailsTab;
  };

  overviewTab.addEventListener("click", () => setActiveTab(overviewTab));
  detailsTab.addEventListener("click", () => setActiveTab(detailsTab));

  try {
    loading.hidden = false;

    const aggregatedData = buildAggregatedData(ruleFiles);
    const topIncomeTypes = Object.entries(aggregatedData.incomeTypeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const topProgramPairs = Object.entries(aggregatedData.programPairCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const topCompositionPairs = Object.entries(aggregatedData.compositionConflictCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const maxTrendValue = Math.max(
      1,
      ...topIncomeTypes.map(([, count]) => count),
      ...topProgramPairs.map(([, count]) => count),
      ...topCompositionPairs.map(([, count]) => count)
    );

    metrics.innerHTML = "";
    metrics.append(
      createMetric("Scenarios tested", formatNumber(aggregatedData.totalHouseholds)),
      createMetric(
        "Scenarios with conflicts",
        formatNumber(aggregatedData.householdsWithConflicts)
      ),
      createMetric(
        "Composition conflicts",
        formatNumber(aggregatedData.totalCompositionConflicts),
        "compositionConflict"
      ),
      createMetric(
        "Income conflicts",
        formatNumber(aggregatedData.totalIncomeConflicts),
        "incomeConflict"
      )
    );

    trendList.innerHTML = "";
    topIncomeTypes.forEach(([label, count]) => {
      trendList.appendChild(createTrendRow(label, count, maxTrendValue));
    });

    detailsPanel.innerHTML = "";
    detailsPanel.append(
      createList("Top income types", topIncomeTypes),
      createList("Top program pairs", topProgramPairs),
      createList("Top composition pairs", topCompositionPairs)
    );

    loading.hidden = true;
  } catch (error) {
    loading.hidden = true;
  }
}
