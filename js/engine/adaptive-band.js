
const DEFAULT_STEP = 50;
const DEFAULT_BOUND = 500;

function adjustIncome(household, delta) {
  return {
    ...household,
    incomeItems: household.incomeItems.map((item) => ({
      ...item,
      amount: Math.max(0, item.amount + delta),
    })),
  };
}

function serializeConflicts(conflicts) {
  return conflicts
    .map(
      (c) =>
        `${c.incomeTypeId}:${c.programs.sort().join(",")}:${
          c.divergence[c.programs[0]].counted
        }:${c.divergence[c.programs[1]].counted}`
    )
    .sort()
    .join("|");
}

export function runAdaptiveBand(household, ruleFiles, composition, comparisonFn, options = {}) {
  const step = options.step || DEFAULT_STEP;
  const bound = options.bound || DEFAULT_BOUND;

  const baseline = comparisonFn(household, ruleFiles, composition);
  const baselineKey = serializeConflicts(baseline.conflicts);

  const thresholds = [];

  for (let delta = step; delta <= bound; delta += step) {
    const adjustedHousehold = adjustIncome(household, delta);
    const result = comparisonFn(adjustedHousehold, ruleFiles, composition);
    const key = serializeConflicts(result.conflicts);

    if (key !== baselineKey) {
      thresholds.push({
        direction: "up",
        delta,
        changed: true,
        conflicts: result.conflicts,
        notCovered: result.notCovered,
      });
      break;
    }
  }

  for (let delta = step; delta <= bound; delta += step) {
    const adjustedHousehold = adjustIncome(household, -delta);
    const result = comparisonFn(adjustedHousehold, ruleFiles, composition);
    const key = serializeConflicts(result.conflicts);

    if (key !== baselineKey) {
      thresholds.push({
        direction: "down",
        delta,
        changed: true,
        conflicts: result.conflicts,
        notCovered: result.notCovered,
      });
      break;
    }
  }

  const foundUp = thresholds.some((t) => t.direction === "up");
  const foundDown = thresholds.some((t) => t.direction === "down");

  return {
    baseline,
    band: { step, bound },
    thresholds,
    reachedBound: {
      up: !foundUp,
      down: !foundDown,
    },
  };
}

export function runWiderScan(household, ruleFiles, composition, comparisonFn, customBound) {
  return runAdaptiveBand(household, ruleFiles, composition, comparisonFn, {
    step: DEFAULT_STEP,
    bound: customBound,
  });
}