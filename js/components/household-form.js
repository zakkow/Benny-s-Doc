
import { attachCurrencyInput, parseCurrency } from "../utils/format-currency.js";

let incomeTypes = [];
let householdFacts = [];

export async function loadFormData() {
  const [incomeRes, factsRes] = await Promise.all([
    fetch("/rules/income-types.json"),
    fetch("/rules/household-facts.json"),
  ]);
  incomeTypes = await incomeRes.json();
  householdFacts = await factsRes.json();
}

export function renderForm(container, onSubmit, preloadedData = null) {
  container.innerHTML = "";

  const form = document.createElement("form");
  form.className = "household-form";
  form.setAttribute("novalidate", "");

  const bennyDesk = document.createElement("div");
  bennyDesk.className = "benny-desk-container";
  bennyDesk.innerHTML = `<img src="/benny-desk.svg" alt="Benny at desk" class="benny-desk" width="200" height="140">`;
  form.appendChild(bennyDesk);

  const section1 = document.createElement("div");
  section1.className = "form-section";

  const title1 = document.createElement("h2");
  title1.className = "form-section-title";
  title1.textContent = "Who\u2019s in Your Household";
  section1.appendChild(title1);

  const sizeGroup = document.createElement("div");
  sizeGroup.className = "form-group";

  const sizeLabel = document.createElement("label");
  sizeLabel.className = "form-label";
  sizeLabel.setAttribute("for", "household-size");
  sizeLabel.textContent = "Number of People in Your Household";
  sizeGroup.appendChild(sizeLabel);

  const sizeInput = document.createElement("input");
  sizeInput.type = "number";
  sizeInput.id = "household-size";
  sizeInput.className = "form-input";
  sizeInput.min = "1";
  sizeInput.max = "20";
  sizeInput.value = "1";
  sizeInput.required = true;
  sizeGroup.appendChild(sizeInput);

  const sizeError = document.createElement("div");
  sizeError.className = "form-error";
  sizeError.id = "size-error";
  sizeError.style.display = "none";
  sizeGroup.appendChild(sizeError);

  section1.appendChild(sizeGroup);

  const membersContainer = document.createElement("div");
  membersContainer.id = "members-container";
  section1.appendChild(membersContainer);

  form.appendChild(section1);

  const section2 = document.createElement("div");
  section2.className = "form-section";

  const title2 = document.createElement("h2");
  title2.className = "form-section-title";
  title2.textContent = "What Income Comes In";
  section2.appendChild(title2);

  const incomeContainer = document.createElement("div");
  incomeContainer.id = "income-container";
  section2.appendChild(incomeContainer);

  const addIncomeBtn = document.createElement("button");
  addIncomeBtn.type = "button";
  addIncomeBtn.className = "btn btn-ghost";
  addIncomeBtn.textContent = "Add Another Income Source";
  addIncomeBtn.addEventListener("click", () => addIncomeRow(incomeContainer));
  section2.appendChild(addIncomeBtn);

  form.appendChild(section2);

  const section3 = document.createElement("div");
  section3.className = "form-section";

  const title3 = document.createElement("h2");
  title3.className = "form-section-title";
  title3.textContent = "Anything Else Relevant";
  section3.appendChild(title3);

  const checkboxContainer = document.createElement("div");
  checkboxContainer.className = "checkbox-group";
  checkboxContainer.id = "facts-container";
  section3.appendChild(checkboxContainer);

  for (const fact of householdFacts) {
    const label = document.createElement("label");
    label.className = "checkbox-label";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.name = `fact-${fact.id}`;
    cb.value = fact.id;

    label.appendChild(cb);
    label.appendChild(document.createTextNode(fact.displayLabel));
    checkboxContainer.appendChild(label);
  }

  form.appendChild(section3);

  const submitGroup = document.createElement("div");
  submitGroup.className = "form-section";
  submitGroup.style.marginTop = "0.5rem";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn btn-primary";
  submitBtn.textContent = "Check for Conflicts";
  submitGroup.appendChild(submitBtn);

  form.appendChild(submitGroup);


  addIncomeRow(incomeContainer);

  if (preloadedData) {
    populateForm(form, sizeInput, membersContainer, incomeContainer, preloadedData);
  }

  sizeInput.addEventListener("change", () => {
    updateMemberRows(membersContainer, parseInt(sizeInput.value, 10) || 1);
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (validateForm(form, sizeInput)) {
      const data = collectFormData(form, sizeInput);
      onSubmit(data);
    }
  });

  container.appendChild(form);
}

function addIncomeRow(container) {
  const row = document.createElement("div");
  row.className = "income-row";

  const typeGroup = document.createElement("div");
  typeGroup.className = "form-group";

  const typeLabel = document.createElement("label");
  typeLabel.className = "form-label";
  typeLabel.textContent = "Income Type";
  typeGroup.appendChild(typeLabel);

  const typeSelect = document.createElement("select");
  typeSelect.className = "form-select";
  typeSelect.name = "income-type";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select Income Type";
  placeholder.disabled = true;
  placeholder.selected = true;
  typeSelect.appendChild(placeholder);

  for (const t of incomeTypes) {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = t.displayLabel;
    typeSelect.appendChild(opt);
  }

  typeGroup.appendChild(typeSelect);
  row.appendChild(typeGroup);

  const amountGroup = document.createElement("div");
  amountGroup.className = "form-group";

  const amountLabel = document.createElement("label");
  amountLabel.className = "form-label";
  amountLabel.textContent = "Monthly Amount";
  amountGroup.appendChild(amountLabel);

  const amountInput = document.createElement("input");
  amountInput.className = "form-input";
  amountInput.name = "income-amount";
  attachCurrencyInput(amountInput);
  amountGroup.appendChild(amountInput);

  row.appendChild(amountGroup);

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "income-row-remove";
  removeBtn.textContent = "\u00D7";
  removeBtn.setAttribute("aria-label", "Remove this income source");
  removeBtn.addEventListener("click", () => {
    if (container.children.length > 1) {
      container.removeChild(row);
    }
  });
  row.appendChild(removeBtn);

  container.appendChild(row);
}

function updateMemberRows(container, size) {
  container.innerHTML = "";

  for (let i = 2; i <= size; i++) {
    const memberGroup = document.createElement("div");
    memberGroup.className = "member-row";
    memberGroup.style.cssText = `
      display: flex; gap: 0.75rem; align-items: flex-end;
      margin-bottom: 0.75rem; padding: 0.75rem;
      background: var(--citation-bg); border-radius: var(--radius);
    `;

    const relGroup = document.createElement("div");
    relGroup.className = "form-group";
    relGroup.style.flex = "1";

    const relLabel = document.createElement("label");
    relLabel.className = "form-label";
    relLabel.textContent = `Person ${i} \u2014 Relationship`;
    relGroup.appendChild(relLabel);

    const relSelect = document.createElement("select");
    relSelect.className = "form-select";
    relSelect.name = `member-${i}-relationship`;

    const relOptions = [
      { value: "spouse", label: "Spouse" },
      { value: "child", label: "Child" },
      { value: "other dependent", label: "Other Dependent" },
    ];
    for (const opt of relOptions) {
      const el = document.createElement("option");
      el.value = opt.value;
      el.textContent = opt.label;
      relSelect.appendChild(el);
    }

    relGroup.appendChild(relSelect);
    memberGroup.appendChild(relGroup);

    const ageGroup = document.createElement("div");
    ageGroup.className = "form-group";
    ageGroup.style.flex = "1";

    const ageLabel = document.createElement("label");
    ageLabel.className = "form-label";
    ageLabel.textContent = `Person ${i} \u2014 Age`;
    ageGroup.appendChild(ageLabel);

    const ageInput = document.createElement("input");
    ageInput.type = "number";
    ageInput.className = "form-input";
    ageInput.name = `member-${i}-age`;
    ageInput.min = "0";
    ageInput.max = "120";
    ageInput.placeholder = "Age (If Relevant)";
    ageGroup.appendChild(ageInput);

    memberGroup.appendChild(ageGroup);

    container.appendChild(memberGroup);
  }
}

function validateForm(form, sizeInput) {
  let valid = true;
  const size = parseInt(sizeInput.value, 10);

  const sizeError = document.getElementById("size-error");
  if (!size || size < 1) {
    sizeError.textContent = "Household size must be at least 1.";
    sizeError.style.display = "block";
    sizeInput.classList.add("form-input-error");
    valid = false;
  } else {
    sizeError.style.display = "none";
    sizeInput.classList.remove("form-input-error");
  }

  const incomeTypeSelects = form.querySelectorAll('select[name="income-type"]');
  const amountInputs = form.querySelectorAll('input[name="income-amount"]');
  let hasIncome = false;

  incomeTypeSelects.forEach((sel, i) => {
    const amount = parseCurrency(amountInputs[i]?.value);
    if (sel.value && amount > 0) {
      hasIncome = true;
    }
  });

  if (!hasIncome) {
  }

  return valid;
}

function collectFormData(form, sizeInput) {
  const size = parseInt(sizeInput.value, 10);

  const members = [{ id: "person1", relationship: "self", age: null }];

  for (let i = 2; i <= size; i++) {
    const relSelect = form.querySelector(`select[name="member-${i}-relationship"]`);
    const ageInput = form.querySelector(`input[name="member-${i}-age"]`);
    members.push({
      id: `person${i}`,
      relationship: relSelect ? relSelect.value : "other dependent",
      age: ageInput && ageInput.value ? parseInt(ageInput.value, 10) : null,
    });
  }

  const incomeItems = [];
  const incomeTypeSelects = form.querySelectorAll('select[name="income-type"]');
  const amountInputs = form.querySelectorAll('input[name="income-amount"]');

  incomeTypeSelects.forEach((sel, i) => {
    const amount = parseCurrency(amountInputs[i]?.value);
    if (sel.value && amount > 0) {
      incomeItems.push({
        incomeTypeId: sel.value,
        amount,
        personId: "person1", // Default: primary applicant's income
      });
    }
  });

  const facts = {};
  const checkboxes = form.querySelectorAll('#facts-container input[type="checkbox"]');
  checkboxes.forEach((cb) => {
    facts[cb.value] = cb.checked;
  });

  return { members, incomeItems, facts };
}

function populateForm(form, sizeInput, membersContainer, incomeContainer, data) {
  if (data.members && data.members.length > 0) {
    sizeInput.value = data.members.length;
    updateMemberRows(membersContainer, data.members.length);

    for (let i = 1; i < data.members.length; i++) {
      const member = data.members[i];
      const relSelect = form.querySelector(`select[name="member-${i + 1}-relationship"]`);
      const ageInput = form.querySelector(`input[name="member-${i + 1}-age"]`);
      if (relSelect && member.relationship) {
        relSelect.value = member.relationship;
      }
      if (ageInput && member.age) {
        ageInput.value = member.age;
      }
    }
  }

  if (data.incomeItems && data.incomeItems.length > 0) {
    incomeContainer.innerHTML = "";

    for (const incomeItem of data.incomeItems) {
      addIncomeRow(incomeContainer);
      const lastRow = incomeContainer.lastElementChild;
      const typeSelect = lastRow.querySelector('select[name="income-type"]');
      const amountInput = lastRow.querySelector('input[name="income-amount"]');
      if (typeSelect) {
        typeSelect.value = incomeItem.incomeTypeId;
      }
      if (amountInput) {
        amountInput.value = incomeItem.amount;
      }
    }
  }

  if (data.facts) {
    const checkboxes = form.querySelectorAll('#facts-container input[type="checkbox"]');
    checkboxes.forEach((cb) => {
      if (data.facts[cb.value]) {
        cb.checked = true;
      }
    });
  }
}