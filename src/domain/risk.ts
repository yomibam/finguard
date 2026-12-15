export type RiskInput = {
  amountMinor: bigint;
  countryCode?: string | null;
  transactionsInLastHour: number;
  merchantCategory?: string | null;
};

export type RuleResult = { code: string; points: number; explanation: string };

export function evaluateRules(input: RiskInput): RuleResult[] {
  const results: RuleResult[] = [];

  if (input.amountMinor >= 500_000n) {
    results.push({ code: "HIGH_VALUE", points: 25, explanation: "Transaction amount is at least 5,000.00 major currency units." });
  }
  if (input.transactionsInLastHour >= 5) {
    results.push({ code: "VELOCITY", points: 30, explanation: "Five or more transactions were observed in the preceding hour." });
  }
  if (input.countryCode && !/^[A-Z]{2}$/.test(input.countryCode)) {
    results.push({ code: "INVALID_COUNTRY_CODE", points: 15, explanation: "Country code is not a valid two-letter uppercase code." });
  }
  if (input.merchantCategory?.toLowerCase() === "unknown") {
    results.push({ code: "UNKNOWN_MERCHANT_CATEGORY", points: 10, explanation: "Merchant category is unknown." });
  }

  return results;
}

export function combineRiskScores(rulesScore: number, modelProbability?: number) {
  const boundedRules = Math.min(100, Math.max(0, rulesScore));
  const boundedModel = modelProbability == null ? null : Math.min(1, Math.max(0, modelProbability));
  const combinedScore = boundedModel == null
    ? boundedRules
    : Math.round((boundedRules * 0.6) + (boundedModel * 100 * 0.4));

  const riskLevel = combinedScore >= 80 ? "CRITICAL"
    : combinedScore >= 60 ? "HIGH"
    : combinedScore >= 30 ? "MEDIUM"
    : "LOW";

  return { combinedScore, riskLevel };
}
