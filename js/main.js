// BenefitGuard — Application entry point

import { loadFormData, renderForm } from "./components/household-form.js";
import { loadResources, renderReport } from "./components/report-view.js";
import { renderLanding } from "./components/landing-view.js";
import { renderClusteringView } from "./components/clustering-view.js";
import { loadIncomeTypeLabels } from "./utils/income-type-labels.js";

async function loadRuleFiles() {
  const [snap, medicaidMagi, tanf, snapHousehold, tanfHousehold, medicaidHousehold] =
    await Promise.all([
      fetch("/rules/illinois/snap.json").then((r) => r.json()),
      fetch("/rules/illinois/medicaid-magi.json").then((r) => r.json()),
      fetch("/rules/illinois/tanf.json").then((r) => r.json()),
      fetch("/rules/illinois/snap-household.json").then((r) => r.json()),
      fetch("/rules/illinois/tanf-household.json").then((r) => r.json()),
      fetch("/rules/illinois/medicaid-household.json").then((r) => r.json()),
    ]);

  return { snap, medicaidMagi, tanf, snapHousehold, tanfHousehold, medicaidHousehold };
}

let ruleFiles = null;

function showLanding(app) {
  renderLanding(
    app,
    ruleFiles,
    (preloadedData = null) => {
      showForm(app, preloadedData);
    },
    () => {
      showClustering(app);
    }
  );
}

function showForm(app, preloadedData = null) {
  renderForm(app, (householdData) => {
    showReport(app, householdData);
  }, preloadedData);
}

function showReport(app, householdData) {
  renderReport(
    app,
    householdData,
    ruleFiles,
    () => {
      showForm(app);
    },
    () => {
      showLanding(app);
    },
    () => {
      showClustering(app);
    }
  );
}

function showClustering(app) {
  renderClusteringView(
    app,
    ruleFiles,
    () => {
      showLanding(app);
    }
  );
}

async function init() {
  const app = document.getElementById("app");

  [ruleFiles] = await Promise.all([
    loadRuleFiles(),
    loadFormData(),
    loadResources(),
    loadIncomeTypeLabels(),
  ]);

  showLanding(app);
}

init();
