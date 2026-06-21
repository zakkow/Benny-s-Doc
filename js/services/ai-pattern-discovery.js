
const GROQ_API_BASE = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "llama-3.3-70b-versatile";

function buildSystemPrompt() {
  return (
    "You are a policy analysis tool identifying patterns in how Illinois " +
    "public benefit program rules conflict with each other. " +
    "You are given aggregated counts from a synthetic household sweep — " +
    "these are counts of conflicts found in computer-generated test scenarios, " +
    "not real household data. " +
    "Your job is to identify which underlying rule mechanisms or combinations " +
    "of conditions are driving the conflicts, and produce a short named " +
    "taxonomy (2-4 categories) of those mechanisms. " +
    "Each category should have a descriptive name and a 1-2 sentence explanation " +
    "of the mechanism. " +
    "CRITICAL LANGUAGE RULES: " +
    "Always use hypothesis-generating language. Start with phrases like " +
    "'Of the household scenarios we tested...' or 'In our synthetic sweep...' " +
    "Never phrase output as a population claim. Do not say 'X% of applicants " +
    "experience...' or 'most households face...' or any phrasing that implies " +
    "these findings apply to real populations. " +
    "Do not introduce any fact, program name, or rule citation that is not " +
    "present in the input data you receive. " +
    "Respond in plain, clear language. Keep the entire response to 3-5 paragraphs."
  );
}

function buildUserMessage(aggregatedData) {
  const {
    totalHouseholds,
    householdsWithConflicts,
    totalCompositionConflicts,
    totalIncomeConflicts,
    incomeTypeCounts,
    programPairCounts,
    compositionConflictCounts,
    incomeTypePairMatrix,
  } = aggregatedData;

  let text = "Here are the aggregated results from our synthetic household sweep:\n\n";

  text += `Total scenarios tested: ${totalHouseholds}\n`;
  text += `Scenarios with at least one conflict: ${householdsWithConflicts}\n`;
  text += `Total composition conflicts found: ${totalCompositionConflicts}\n`;
  text += `Total income conflicts found: ${totalIncomeConflicts}\n\n`;

  text += "Income conflicts by income type:\n";
  for (const [type, count] of Object.entries(incomeTypeCounts).sort((a, b) => b[1] - a[1])) {
    text += `  ${type}: ${count}\n`;
  }

  text += "\nIncome conflicts by program pair:\n";
  for (const [pair, count] of Object.entries(programPairCounts).sort((a, b) => b[1] - a[1])) {
    text += `  ${pair}: ${count}\n`;
  }

  text += "\nComposition conflicts by program pair:\n";
  for (const [pair, count] of Object.entries(compositionConflictCounts).sort((a, b) => b[1] - a[1])) {
    text += `  ${pair}: ${count}\n`;
  }

  text += "\nIncome type × program pair matrix:\n";
  for (const [key, count] of Object.entries(incomeTypePairMatrix || {}).sort((a, b) => b[1] - a[1])) {
    text += `  ${key}: ${count}\n`;
  }

  text += "\nBased on this data, what named categories of conflict-driving mechanisms can you identify? Name each category and explain the mechanism behind it in 1-2 sentences.";

  return {
    role: "user",
    content: [{ type: "text", text }],
  };
}

export async function fetchPatternAnalysis(aggregatedData, apiKey, options = {}) {
  const model = options.model || DEFAULT_MODEL;

  if (!apiKey) {
    console.warn("Pattern discovery: no Groq API key provided — skipping AI call");
    return null;
  }

  const body = {
    model,
    messages: [
      { role: "system", content: buildSystemPrompt() },
      buildUserMessage(aggregatedData),
    ],
    temperature: 0.4,
    max_tokens: 600,
  };

  try {
    const response = await fetch(GROQ_API_BASE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });

    if (!response.ok) {
      console.error(`Pattern discovery: Groq API returned ${response.status}`);
      return null;
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content;

    if (!text || text.trim().length === 0) {
      console.warn("Pattern discovery: empty response from Groq API");
      return null;
    }

    return text.trim();
  } catch (err) {
    if (err.name === "AbortError") {
      console.log("Pattern discovery: request was aborted");
      return null;
    }
    console.error("Pattern discovery: fetch failed", err);
    return null;
  }
}

export function buildPromptForTest(aggregatedData) {
  return {
    systemPrompt: buildSystemPrompt(),
    userMessage: buildUserMessage(aggregatedData),
  };
}