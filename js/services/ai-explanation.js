
const GROQ_API_BASE = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "llama-3.3-70b-versatile";

function buildSystemPrompt() {
  return (
    "You are a policy analysis tool for Illinois public benefit programs. " +
    "Your only job is to explain why two specific program rules diverge, " +
    "based solely on the two rule entries you are given. " +
    "Do not introduce any fact, program name, dollar figure, or income type " +
    "that is not present in the input you receive. " +
    "Do not give advice, recommendations, or suggestions about what the user " +
    "should do. Do not estimate dollar amounts or eligibility. " +
    "Do not mention a third program. " +
    "If you cannot explain the divergence from the given facts alone, " +
    "state that clearly rather than inventing a reason. " +
    "Write exactly 2-3 short sentences. Put one fact in each sentence. " +
    "Do not chain facts with semicolons or long run-on sentences. " +
    "Use plain wording a stressed person skimming on their phone could read once and understand. " +
    "If you use a regulatory term (for example, countable unearned income), " +
    "explain it in plain words the first time it appears rather than assuming familiarity."
  );
}

function buildUserMessage(ruleA, ruleB, incomeTypeId, amount) {
  const formatRule = (label, rule) => ({
    program: label,
    counted: rule.counted,
    treatment: rule.treatment || "not specified",
    deduction: rule.deduction || "none",
    citation: rule.citation
      ? `${rule.citation.source} — ${rule.citation.section}`
      : "not cited",
  });

  const programA = ruleA._programName || "Program A";
  const programB = ruleB._programName || "Program B";

  return {
    role: "user",
    content: [
      {
        type: "text",
        text:
          `Explain why these two Illinois benefit programs treat ${incomeTypeId} ` +
          `(amount: $${amount}/month) differently:\n\n` +
          `${programA}: counted=${ruleA.counted}, treatment="${ruleA.treatment}", ` +
          `deduction="${ruleA.deduction || "none"}", ` +
          `citation: ${ruleA.citation?.source || "unknown"} ${ruleA.citation?.section || ""}\n\n` +
          `${programB}: counted=${ruleB.counted}, treatment="${ruleB.treatment}", ` +
          `deduction="${ruleB.deduction || "none"}", ` +
          `citation: ${ruleB.citation?.source || "unknown"} ${ruleB.citation?.section || ""}`,
      },
    ],
  };
}

export async function fetchExplanation(ruleA, ruleB, incomeTypeId, amount, apiKey, options = {}) {
  const model = options.model || DEFAULT_MODEL;

  if (!apiKey) {
    console.warn("AI explanation: no Groq API key provided — skipping AI call");
    return null;
  }

  const body = {
    model,
    messages: [
      { role: "system", content: buildSystemPrompt() },
      buildUserMessage(ruleA, ruleB, incomeTypeId, amount),
    ],
    temperature: 0.3,
    max_tokens: 300,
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
      console.error(`AI explanation: Groq API returned ${response.status}`);
      return null;
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content;

    if (!text || text.trim().length === 0) {
      console.warn("AI explanation: empty response from Groq API");
      return null;
    }

    return text.trim();
  } catch (err) {
    if (err.name === "AbortError") {
      console.log("AI explanation: request was aborted");
      return null;
    }
    console.error("AI explanation: fetch failed", err);
    return null;
  }
}

export function buildPromptForTest(ruleA, ruleB, incomeTypeId, amount) {
  return {
    systemPrompt: buildSystemPrompt(),
    userMessage: buildUserMessage(ruleA, ruleB, incomeTypeId, amount),
  };
}