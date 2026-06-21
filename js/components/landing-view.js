
import { createConflictCard } from "./conflict-card.js";
import { runIncomeComparison } from "../engine/income-comparison.js";
import { renderDisclaimer, getPastReports, deleteReport } from "./report-view.js";
import { formatCurrencyMonthly } from "../utils/format-currency.js";

const EXAMPLE_HOUSEHOLD = {
  incomeItems: [
    { incomeTypeId: "child_support_received", amount: 400, personId: "person1" },
  ],
};

const EXAMPLE_COMPOSITION = {
  snap: ["person1"],
  tanf: ["person1"],
  medicaid: ["person1"],
};

export function renderLanding(container, ruleFiles, onStartCheck, onViewPatterns) {
  container.innerHTML = "";

  const landing = document.createElement("div");
  landing.className = "landing-view";

  const nav = document.createElement("div");
  nav.className = "nav-row";

  const homeButton = document.createElement("button");
  homeButton.className = "active";
  homeButton.textContent = "Home";
  nav.appendChild(homeButton);

  const patternsButton = document.createElement("button");
  patternsButton.textContent = "Scenario Patterns";
  patternsButton.addEventListener("click", () => onViewPatterns());
  nav.appendChild(patternsButton);

  landing.appendChild(nav);

  const bennyIdle = document.createElement("div");
  bennyIdle.className = "benny-idle-container";
  bennyIdle.innerHTML = `<img src="/benny-idle.svg" alt="Benny" class="benny-idle" width="120" height="160">`;
  landing.appendChild(bennyIdle);

  const headline = document.createElement("h1");
  headline.className = "landing-headline";
  headline.textContent = "The Same Income Can Be Treated Differently by Different Programs";
  landing.appendChild(headline);

  const subtitle = document.createElement("p");
  subtitle.className = "landing-subtitle";
  subtitle.textContent =
    "Illinois SNAP, Medicaid, and TANF were built separately. They sometimes count the same dollar\u2014or the same person\u2014differently. Benny's Doc surfaces those differences so you can bring them to someone who can help.";
  landing.appendChild(subtitle);

  const incomeResult = runIncomeComparison(
    EXAMPLE_HOUSEHOLD,
    { snap: ruleFiles.snap, medicaidMagi: ruleFiles.medicaidMagi, tanf: ruleFiles.tanf },
    EXAMPLE_COMPOSITION
  );

  const exampleSection = document.createElement("div");
  exampleSection.className = "landing-example";

  const exampleLabel = document.createElement("span");
  exampleLabel.className = "landing-example-label";
  exampleLabel.textContent = "Here\u2019s What a Conflict Looks Like";
  exampleSection.appendChild(exampleLabel);

  const childSupportConflict = incomeResult.conflicts.find(
    (c) =>
      c.incomeTypeId === "child_support_received" &&
      c.programs.includes("tanf") &&
      c.programs.includes("medicaid")
  );

  if (childSupportConflict) {
    const card = createConflictCard(childSupportConflict, {
      amountText: formatCurrencyMonthly(400),
    });
    exampleSection.appendChild(card);
  }

  const explanation = document.createElement("p");
  explanation.className = "landing-explanation";
  explanation.textContent =
    "In this example, a household receiving $400/month in child support would be told by TANF that it counts as income (with a small disregard), while Medicaid (MAGI) treats the same $400 as fully exempt. The programs don\u2019t agree\u2014and the applicant is left to figure out which answer applies to them.";
  exampleSection.appendChild(explanation);

  landing.appendChild(exampleSection);

  const divider = document.createElement("hr");
  divider.className = "landing-divider";
  landing.appendChild(divider);

  const ctaSection = document.createElement("div");
  ctaSection.className = "landing-cta";

  const ctaHeadline = document.createElement("h2");
  ctaHeadline.className = "landing-cta-headline";
  ctaHeadline.textContent = "Check Your Own Household";
  ctaSection.appendChild(ctaHeadline);

  const ctaText = document.createElement("p");
  ctaText.className = "landing-cta-text";
  ctaText.textContent =
    "Enter your household\u2019s income and membership to see where these programs agree\u2014and where they don\u2019t.";
  ctaSection.appendChild(ctaText);

  const ctaButton = document.createElement("button");
  ctaButton.className = "btn btn-primary landing-cta-button";
  ctaButton.textContent = "Check for Conflicts";
  ctaButton.addEventListener("click", () => onStartCheck());
  ctaSection.appendChild(ctaButton);

  landing.appendChild(ctaSection);

  const pastReports = getPastReports();
  if (pastReports.length > 0) {
    const pastSection = document.createElement("div");
    pastSection.className = "landing-past-reports";

    const pastHeadline = document.createElement("h2");
    pastHeadline.className = "landing-cta-headline";
    pastHeadline.textContent = "Past Reports";
    pastSection.appendChild(pastHeadline);

    const pastList = document.createElement("div");
    pastList.className = "past-reports-list";

    for (const report of pastReports) {
      const item = document.createElement("div");
      item.className = "past-report-item";

      const itemInfo = document.createElement("div");
      itemInfo.className = "past-report-info";

      const date = new Date(report.timestamp);
      const dateStr = date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });

      const title = document.createElement("div");
      title.className = "past-report-title";
      title.textContent = `Report from ${dateStr}`;
      itemInfo.appendChild(title);

      const summary = document.createElement("div");
      summary.className = "past-report-summary";
      const conflictCount = report.summary.compositionConflicts + report.summary.incomeConflicts;
      summary.textContent = `${conflictCount} conflict${conflictCount === 1 ? "" : "s"} found`;
      itemInfo.appendChild(summary);

      const actions = document.createElement("div");
      actions.className = "past-report-actions";

      const loadBtn = document.createElement("button");
      loadBtn.className = "btn btn-ghost";
      loadBtn.textContent = "View";
      loadBtn.addEventListener("click", () => {
        if (onStartCheck) {
          onStartCheck(report.householdData);
        }
      });
      actions.appendChild(loadBtn);

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "btn btn-ghost";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => {
        deleteReport(report.id);
        item.remove();
        if (pastList.children.length === 0) {
          pastSection.remove();
        }
      });
      actions.appendChild(deleteBtn);

      item.appendChild(itemInfo);
      item.appendChild(actions);
      pastList.appendChild(item);
    }

    pastSection.appendChild(pastList);
    landing.appendChild(pastSection);
  }

  landing.appendChild(renderDisclaimer());

  container.appendChild(landing);
}