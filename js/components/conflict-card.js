
import { getIncomeTypeLabel } from "../utils/income-type-labels.js";

export function createConflictCard(conflict, options = {}) {
  const { divergence, citations = [] } = conflict;
  const { labelType = "income", labelText, amountText, explanationState } = options;

  const isComposition = labelType === "composition";

  const card = document.createElement("div");
  card.className = isComposition ? "conflict-card conflict-card-composition" : "conflict-card";
  card.setAttribute("role", "region");
  const resolvedLabel =
    labelText ||
    (isComposition ? conflict.incomeTypeId : getIncomeTypeLabel(conflict.incomeTypeId));
  card.setAttribute("aria-label", `Conflict finding: ${resolvedLabel}`);

  const header = document.createElement("div");
  header.className = "conflict-header";

  const label = document.createElement("span");
  label.className = "conflict-label";
  label.textContent = resolvedLabel;
  header.appendChild(label);

  if (amountText) {
    const amount = document.createElement("span");
    amount.className = "conflict-amount";
    amount.textContent = amountText;
    header.appendChild(amount);
  }

  card.appendChild(header);

  if (isComposition) {
    card.appendChild(renderCompositionStatusList(conflict.inclusion || deriveInclusionFromDivergence(divergence)));
  } else {
    card.appendChild(renderIncomePanels(conflict.programs, divergence));
  }

  let explanationSection = null;
  if (explanationState !== undefined) {
    explanationSection = document.createElement("div");
    explanationSection.className = "conflict-explanation";
    updateExplanationSection(explanationSection, explanationState);
    card.appendChild(explanationSection);

    card.updateExplanation = (text) => {
      updateExplanationSection(explanationSection, text);
    };
  }

  if (citations.length > 0) {
    const citationBlock = document.createElement("div");
    citationBlock.className = "conflict-citations";

    for (const citation of citations) {
      const cite = document.createElement("div");
      cite.className = "citation-block";
      cite.innerHTML = `
        <span class="citation-source">${escapeHtml(citation.source)}</span>
        <span class="citation-section mono">${escapeHtml(citation.section)}</span>
        <span class="citation-date mono">as of ${formatDate(citation.asOfDate)}</span>
      `;
      citationBlock.appendChild(cite);
    }

    card.appendChild(citationBlock);
  }

  appendFlagControls(card, conflict, { labelText: resolvedLabel });

  requestAnimationFrame(() => {
    card.classList.add("conflict-card-visible");
  });

  return card;
}

const ALL_PROGRAMS = ["snap", "tanf", "medicaid"];

function renderCompositionStatusList(inclusion) {
  const list = document.createElement("div");
  list.className = "composition-status-list";

  for (const prog of ALL_PROGRAMS) {
    const row = document.createElement("div");
    row.className = "composition-status-row";

    const program = document.createElement("span");
    program.className = "composition-status-program";
    program.textContent = formatProgramName(prog);

    const status = document.createElement("span");
    status.className = "composition-status-value";
    status.textContent = inclusion[prog] ? "Included" : "Not Included";

    row.appendChild(program);
    row.appendChild(status);
    list.appendChild(row);
  }

  return list;
}

function renderIncomePanels(programs, divergence) {
  const panelsContainer = document.createElement("div");
  panelsContainer.className = "conflict-panels";

  const panelStates = [];
  const orderedPrograms = ALL_PROGRAMS.filter((prog) => divergence[prog]);

  for (const prog of orderedPrograms) {
    const progData = divergence[prog];
    const panel = document.createElement("div");
    panel.className = "conflict-panel";

    const badge = document.createElement("div");
    badge.className = "conflict-panel-badge";
    badge.textContent = formatProgramName(prog);
    panel.appendChild(badge);

    const treatment = document.createElement("div");
    treatment.className = "conflict-panel-treatment";

    if (progData.notCovered) {
      treatment.textContent = "Not Covered by This Analysis";
    } else {
      treatment.textContent = progData.counted ? "Counted as Income" : "Excluded from Income";
      panelStates.push(progData.counted);
    }
    panel.appendChild(treatment);

    if (progData.treatment) {
      const detail = document.createElement("div");
      detail.className = "conflict-panel-detail";
      detail.textContent = progData.treatment;
      panel.appendChild(detail);
    }

    if (progData.deduction) {
      const deduction = document.createElement("div");
      deduction.className = "conflict-panel-deduction";
      deduction.textContent = `Deduction: ${progData.deduction}`;
      panel.appendChild(deduction);
    }

    panelsContainer.appendChild(panel);
  }

  const countedStates = panelStates.filter((state) => state !== undefined);
  if (countedStates.length >= 2 && new Set(countedStates).size > 1) {
    const accent = document.createElement("div");
    accent.className = "conflict-accent";
    accent.setAttribute("aria-hidden", "true");
    panelsContainer.appendChild(accent);
  }

  return panelsContainer;
}

function deriveInclusionFromDivergence(divergence) {
  const inclusion = {};
  for (const prog of ALL_PROGRAMS) {
    if (divergence[prog]) {
      inclusion[prog] = !!divergence[prog].counted;
    }
  }
  return inclusion;
}

function updateExplanationSection(section, state) {
  section.innerHTML = "";

  if (state === "loading") {
    section.hidden = false;
    const placeholder = document.createElement("div");
    placeholder.className = "conflict-explanation-loading";
    placeholder.setAttribute("aria-label", "Loading explanation");
    section.appendChild(placeholder);
    return;
  }

  if (state) {
    section.hidden = false;
    const text = document.createElement("p");
    text.className = "conflict-explanation-text";
    text.textContent = state;
    section.appendChild(text);
    return;
  }

  section.hidden = false;
  const fallback = document.createElement("p");
  fallback.className = "conflict-explanation-text";
  fallback.textContent = "Explanation is unavailable right now.";
  section.appendChild(fallback);
}

function appendFlagControls(card, conflict, { labelText }) {
  const flagSection = document.createElement("div");
  flagSection.className = "conflict-flag";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "conflict-flag-link";
  trigger.textContent = "Flag This as Inaccurate";

  const panel = document.createElement("div");
  panel.className = "conflict-flag-form";
  panel.hidden = true;

  const note = document.createElement("textarea");
  note.className = "conflict-flag-input";
  note.placeholder = "What seems wrong about this finding?";
  note.rows = 3;

  const contact = document.createElement("input");
  contact.type = "text";
  contact.className = "conflict-flag-input";
  contact.placeholder = "Contact email (optional)";

  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "btn btn-ghost conflict-flag-submit";
  submit.textContent = "Submit Flag";

  trigger.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
  });

  submit.addEventListener("click", () => {
    const payload = {
      finding: labelText || conflict.incomeTypeId || conflict.personId,
      programs: conflict.programs,
      note: note.value.trim(),
      contact: contact.value.trim(),
      timestamp: new Date().toISOString(),
    };
    console.log("Benny's Doc flag submitted:", payload);
    panel.hidden = true;
    trigger.textContent = "Flag Submitted";
    trigger.disabled = true;
  });

  panel.appendChild(note);
  panel.appendChild(contact);
  panel.appendChild(submit);
  flagSection.appendChild(trigger);
  flagSection.appendChild(panel);
  card.appendChild(flagSection);
}

function formatProgramName(prog) {
  const names = {
    snap: "SNAP",
    tanf: "TANF",
    medicaid: "Medicaid (MAGI)",
  };
  return names[prog] || prog;
}

function formatDate(dateStr) {
  if (!dateStr) return "unknown date";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${months[parseInt(parts[1], 10) - 1]} ${parseInt(parts[2], 10)}, ${parts[0]}`;
}

function escapeHtml(str) {
  if (!str) return "";
  var amp = "&" + "amp;";
  var lt = "&" + "lt;";
  var gt = "&" + "gt;";
  var quot = "&" + "#34;";
  return str
    .replace(/&/g, amp)
    .replace(/</g, lt)
    .replace(/>/g, gt)
    .replace(/"/g, quot);
}
