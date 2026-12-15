
import { describe, expect, it } from "vitest";
import { combineRiskScores, evaluateRules } from "./risk.js";

describe("FinGuard fraud detection rules", () => {
  it("returns no triggered rules for a normal transaction", () => {
    const results = evaluateRules({
      amountMinor: 12_500n,
      transactionsInLastHour: 1,
      countryCode: "GB",
      merchantCategory: "GROCERIES",
    });

    expect(results).toEqual([]);
  });

  it("detects high-value transactions", () => {
    const results = evaluateRules({
      amountMinor: 500_000n,
      transactionsInLastHour: 0,
      countryCode: "GB",
      merchantCategory: "GROCERIES",
    });

    expect(results.map((rule) => rule.code)).toContain("HIGH_VALUE");
  });

  it("detects high transaction velocity", () => {
    const results = evaluateRules({
      amountMinor: 1_000n,
      transactionsInLastHour: 5,
      countryCode: "GB",
      merchantCategory: "GROCERIES",
    });

    expect(results.map((rule) => rule.code)).toContain("VELOCITY");
  });

  it("detects unknown merchant categories", () => {
    const results = evaluateRules({
      amountMinor: 1_000n,
      transactionsInLastHour: 0,
      countryCode: "GB",
      merchantCategory: "unknown",
    });

    expect(results.map((rule) => rule.code)).toContain(
      "UNKNOWN_MERCHANT_CATEGORY",
    );
  });

  it("detects multiple simultaneous fraud indicators", () => {
    const results = evaluateRules({
      amountMinor: 600_000n,
      transactionsInLastHour: 6,
      countryCode: "GB",
      merchantCategory: "unknown",
    });

    expect(results.map((rule) => rule.code)).toEqual([
      "HIGH_VALUE",
      "VELOCITY",
      "UNKNOWN_MERCHANT_CATEGORY",
    ]);

    expect(results.reduce((total, rule) => total + rule.points, 0)).toBe(65);
  });
});

describe("FinGuard risk score calculation", () => {
  it("classifies a low-risk transaction", () => {
    expect(combineRiskScores(10)).toEqual({
      combinedScore: 10,
      riskLevel: "LOW",
    });
  });

  it("classifies a medium-risk transaction", () => {
    expect(combineRiskScores(30)).toEqual({
      combinedScore: 30,
      riskLevel: "MEDIUM",
    });
  });

  it("classifies a high-risk transaction", () => {
    expect(combineRiskScores(65)).toEqual({
      combinedScore: 65,
      riskLevel: "HIGH",
    });
  });

  it("classifies a critical-risk transaction", () => {
    expect(combineRiskScores(80)).toEqual({
      combinedScore: 80,
      riskLevel: "CRITICAL",
    });
  });

  it("combines rules and ML scores using the configured weights", () => {
    expect(combineRiskScores(100, 0.9)).toEqual({
      combinedScore: 96,
      riskLevel: "CRITICAL",
    });
  });

  it("keeps scores within the 0–100 range", () => {
    expect(combineRiskScores(-20).combinedScore).toBe(0);
    expect(combineRiskScores(150).combinedScore).toBe(100);
  });

  it("bounds an ML probability between zero and one", () => {
    expect(combineRiskScores(50, 2).combinedScore).toBe(70);
    expect(combineRiskScores(50, -1).combinedScore).toBe(30);
  });
});
