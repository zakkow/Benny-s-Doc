# Benny's Doc

Benny's Doc is a tool that detects structural conflicts between how different Illinois public benefit programs (SNAP, Medicaid, TANF) count the same household's income and define household membership. These programs evolved separately and sometimes treat the identical dollar, or the identical person, differently — e.g., Medicaid (under MAGI methodology) excludes child support received from countable income, while SNAP counts it; or a 19-year-old student might be a Medicaid tax dependent while being a separate SNAP household entirely. A household applying to multiple programs can be told inconsistent things, and no one currently checks for this systematically, because caseworkers and applicants both interact with one program at a time.

The user is an applicant trying to understand their own situation, or a benefits navigator or legal aid worker helping a client.

## Programs covered

This tool covers three Illinois public benefit programs: SNAP (Supplemental Nutrition Assistance Program), Medicaid (under MAGI methodology), and TANF (Temporary Assistance for Needy Families).

"Conflict" means two distinct types of divergence:

- **Composition conflicts**: the same person is included in the household by one program but excluded by another. For example, a 19-year-old student might be a tax dependent under Medicaid's tax-household model but constitute a separate SNAP household under SNAP's purchase-and-prepare rules.
- **Income conflicts**: the same dollar is counted as income by one program but excluded or treated differently by another. For example, child support received is counted by TANF but exempt under Medicaid's MAGI rules.

## How it works

Benny's Doc uses a deterministic rule engine to find conflicts. The engine applies verified program rules to a household's income and composition data and identifies where programs disagree. This layer is entirely rule-based and produces the same output for the same input every time.

A constrained AI layer explains conflicts the engine has already found. The AI never decides whether a conflict exists — it only explains why two specific rules diverge, using only the rule data the engine provided as input. This separation is the core design decision: the deterministic engine finds conflicts, the AI explains them.

## What is out of scope

This tool does not include user accounts, server-side data storage, multi-state support, more than three programs, a financial planner or budgeting feature, ongoing tracking or reminders, segregated or traceable asset tracking across mixed accounts, historical lookback or retrospective income calculations, or any feature that takes an action on the user's behalf rather than informing them. These boundaries are deliberate, not gaps.

## Tech stack

- **Build tool**: Vite 6.0.0
- **Runtime**: Vanilla JavaScript (ES modules), no framework
- **Styling**: Custom CSS
- **AI**: Groq API (client-side calls for explanation generation)
- **Testing**: Node.js scripts for rule validation
- **Data format**: JSON for rule definitions and household schemas

## How to run locally

1. Install dependencies:
   ```bash
   npm install
   ```

2. Set the required environment variable:
   - Copy `.env.example` to `.env`
   - Add your Groq API key: `VITE_GROQ_API_KEY=your_key_here`

3. Run the development server:
   ```bash
   npm run dev
   ```

4. Open the browser to the URL shown in the terminal (typically `http://localhost:5173`)

To validate rule data:
```bash
npm run validate
```

To run tests:
```bash
npm test
```

## Deployed site

https://bennysdoc.netlify.app/ 

## Sources and citation methodology

Every rule in this application traces to a specific cited section of the Illinois IDHS Cash, SNAP, and Medical Manual with an as-of date. See [@researchsources.md](@researchsources) for the full source verification log, including which entries have been directly verified against the live manual.

## Legal disclaimer

Benny's Doc identifies places where Illinois SNAP, Medicaid, and TANF rules appear to treat the same income or household fact differently, based on the public policy manual sections cited with each finding. This is not legal, financial, or benefits-eligibility advice, and it is not a determination of your eligibility for any program. Rules change, and this tool may not reflect the most recent updates — always confirm with the issuing agency or a qualified benefits navigator before making a decision based on these findings. If something here looks wrong, use the flag link on that finding.
