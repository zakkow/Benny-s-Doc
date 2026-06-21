// BenefitGuard — Client-side configuration
// This file reads the Groq API key from Vite-style environment variables.
// The real value should be placed in a local .env file.

const envKey =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_GROQ_API_KEY) ||
  "";

const CONFIG = {
  GROQ_API_KEY: envKey,
  GROQ_MODEL: "llama-3.3-70b-versatile",
};

export default CONFIG;