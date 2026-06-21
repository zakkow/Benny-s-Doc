let labelById = null;

export async function loadIncomeTypeLabels() {
  if (labelById) {
    return labelById;
  }

  const res = await fetch("/rules/income-types.json");
  const types = await res.json();
  labelById = Object.fromEntries(types.map((t) => [t.id, t.displayLabel]));
  return labelById;
}

export function getIncomeTypeLabel(incomeTypeId) {
  if (labelById && labelById[incomeTypeId]) {
    return labelById[incomeTypeId];
  }
  return incomeTypeId;
}
