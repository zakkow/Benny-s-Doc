# BenefitGuard — Synthetic Household Sweep Methodology

## Overview

The synthetic household sweep generates a few thousand realistic household profiles for use in the clustering/pattern-discovery layer of BenefitGuard. These profiles are not based on real individuals — they are statistically generated using real distributional anchors from public sources. The sweep exists to identify which combinations of income types and household characteristics most frequently produce cross-program conflicts, not to make claims about real populations.

## Data Sources

### Household Size Distribution
- **Source**: U.S. Census Bureau Current Population Survey Annual Social and Economic Supplement (CPS ASEC), June 2026
- **Values used**:
  - 1-person households: 28.5%
  - 2-person households: 34.5%
  - 3-person households: 15.5%
  - 4-person households: 12.5%
  - 5-person households: 5.5%
  - 6-person households: 2.5%
  - 7+ person households: 1.0%
- **Note**: These are general U.S. household size figures. Household sizes 5+ were split into individual percentages from the combined 7-8% figure provided, using weights that reflect the known tapering of larger household sizes.

### Household Income Bracket Distribution
- **Source**: U.S. Census Bureau CPS ASEC, June 2026
- **Values used**:
  - Under $25,000: 14.5%
  - $25,000 to $49,999: 16.7%
  - $50,000 to $74,999: 15.1%
  - $75,000 to $99,999: 11.8%
  - $100,000 to $149,999: 16.3%
  - $150,000 to $199,999: 9.5%
  - $200,000 and above: 16.1%

### Income Type Assignment
Income types are assigned to households using weighted probabilities that reflect common income sources for the population likely to interact with benefit programs. The weights are not drawn from a single Census table but are estimated based on the relative prevalence of each income type among lower-to-middle-income households:
- Earned income (wages/salary): 40%
- Child support received: 12%
- Self-employment income: 10%
- SSDI: 8%
- SSI: 6%
- Unemployment benefits: 6%
- Social Security: 5%
- Lump sum payments: 4%
- TANF cash assistance: 3%
- Pension: 3%
- Veterans benefits: 2%
- EITC/tax refunds: 1%

## Generation Algorithm

For each of the ~3,000 synthetic households:

1. **Household size**: drawn from the weighted size distribution using a weighted-random selection.

2. **Income bracket**: drawn from the weighted income bracket distribution using the same method.

3. **Income amount**: a specific annual income is generated within the selected bracket. Within each bracket, values are weighted slightly toward the lower end (using a square-root-of-uniform-random transform) to better reflect benefit-eligible populations. For the $200K+ bracket, a tapered distribution from $200K to $500K is used.

4. **Household members**: the primary applicant is always an adult (age 22-65). Additional members are added up to the selected household size. Two-person households default to a spouse pairing; larger households get a mix of adults and children. Ages are assigned within realistic ranges: 22-70 for adults in small households, 3-40 for larger households.

5. **Income sources**: 1-3 income types are assigned to the household, drawn from the weighted income type distribution without replacement (to maximize variety). Each income type is assigned to a random household member, with a monthly amount calculated as a fraction of the household's total monthly income.

6. **Household facts**: boolean flags are set based on the generated members and income types — e.g., `hasDependentChild` if any member is under 18, `self_employed` if self-employment income was assigned, etc.

7. **Tax facts**: a simplified tax-household model is applied: the primary applicant is the tax filer, a spouse (if present) is a joint filer, children under 18 are tax dependents, and other adults are non-filers.

## Sweep Size

The default sweep size is **3,000 households**. This is:
- Large enough for the clustering layer to find real pattern signals
- Small enough to run entirely client-side in under a few seconds
- Documented in `js/engine/synthetic-sweep.js` as the default parameter to `generateSweep()`

## Run Instructions

```bash
node -e "
  import { generateSweep } from './js/engine/synthetic-sweep.js';
  const households = generateSweep(3000);
  console.log('Generated', households.length, 'households');
"
```

## Important Caveat

These are synthetic households generated for pattern-discovery purposes only. They are not representative of any real population and should not be used to make claims about the prevalence of conflicts among actual Illinois benefit applicants. All outputs from this sweep are explicitly labeled as "scenarios we tested" rather than population-level statistics, per BUILD_SPEC.md Section 0, rule 7.