
import { GraphQLError } from "graphql";
import {
  Prisma,
  PrismaClient,
  RiskLevel,
  InvestigationStatus,
  UserRole,
} from "@prisma/client";

import {
  evaluateRules,
  combineRiskScores,
} from "./domain/risk.js";

import {
  verifyAuditEvent as verifyAuditEventRecord,
} from "./blockchain/anchoring.js";

import {
  createUser,
  login,
  rotateRefreshToken,
  revokeRefreshToken,
} from "./auth.js";

import {
  clearAuthCookies,
  readCookies,
  setAuthCookies,
  type AuthContext,
} from "./auth-context.js";

type Context = AuthContext;

type MLPrediction = {
  fraud_probability: number;
  prediction: number;
  model_version: string;
};

type SubmitTransactionInput = {
  externalReference: string;
  accountReference: string;
  amountMinor: string;
  currency: string;
  countryCode?: string | null;
  merchantCategory?: string | null;
  occurredAt?: string | null;
};

const transactionRelations = {
  riskAssessments: {
    orderBy: { assessedAt: "desc" as const },
    take: 1,
  },
  alerts: {
    orderBy: { createdAt: "desc" as const },
  },
};

const investigationRelations = {
  notes: {
    orderBy: { createdAt: "asc" as const },
  },
  alert: {
    include: {
      transaction: {
        include: transactionRelations,
      },
    },
  },
};

function requireUser(context: Context) {
  if (!context.user) {
    throw new GraphQLError("Authentication required.", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }

  return context.user;
}

function requireRole(
  context: Context,
  allowedRoles: UserRole[],
) {
  const user = requireUser(context);

  if (!allowedRoles.includes(user.role)) {
    throw new GraphQLError(
      "You do not have permission to perform this action.",
      {
        extensions: { code: "FORBIDDEN" },
      },
    );
  }

  return user;
}

function clampLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? 20, 1), 100);
}

function formatAmount(amountMinor: bigint): string {
  const negative = amountMinor < 0n;
  const absolute = negative ? -amountMinor : amountMinor;

  const major = absolute / 100n;
  const minor = (absolute % 100n).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${major}.${minor}`;
}

function validateAmountMinor(value: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new GraphQLError(
      "amountMinor must be a positive integer string.",
    );
  }

  const amount = BigInt(value);

  if (amount <= 0n) {
    throw new GraphQLError(
      "Transaction amount must be greater than zero.",
    );
  }

  return amount;
}

async function getMLPrediction(input: {
  amountMinor: bigint;
  transactionsInLastHour: number;
  countryCode?: string | null;
  merchantCategory?: string | null;
}): Promise<MLPrediction | null> {
  const serviceUrl =
    process.env.ML_SERVICE_URL || "http://localhost:8000";

  try {
    const response = await fetch(`${serviceUrl}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount_minor: Number(input.amountMinor),
        transactions_last_hour: input.transactionsInLastHour,
        country_code: input.countryCode || "GB",
        merchant_category: input.merchantCategory || "UNKNOWN",
      }),
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      throw new Error(
        `ML service returned ${response.status}`,
      );
    }

    return (await response.json()) as MLPrediction;
  } catch (error) {
    console.error(
      "ML service unavailable. Falling back to rules-based scoring:",
      error,
    );

    return null;
  }
}

async function writeAuditEvent(
  prisma: Prisma.TransactionClient,
  event: {
    actorReference: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Prisma.InputJsonValue;
  },
) {
  return prisma.auditEvent.create({
    data: {
      actorReference: event.actorReference,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      details: event.details,
    },
  });
}

export const resolvers = {
  Query: {
    health: () => ({
      status: "ok",
      service: "FinGuard API",
    }),

    me: (
      _: unknown,
      __: unknown,
      context: Context,
    ) => {
      return context.user;
    },

    transactions: async (
      _: unknown,
      args: { limit?: number },
      context: Context,
    ) => {
      requireUser(context);

      return context.prisma.transaction.findMany({
        take: clampLimit(args.limit),
        orderBy: {
          receivedAt: "desc",
        },
        include: transactionRelations,
      });
    },

    transaction: async (
      _: unknown,
      args: { id: string },
      context: Context,
    ) => {
      requireUser(context);

      return context.prisma.transaction.findUnique({
        where: { id: args.id },
        include: transactionRelations,
      });
    },

    alerts: async (
      _: unknown,
      args: { limit?: number },
      context: Context,
    ) => {
      requireUser(context);

      return context.prisma.fraudAlert.findMany({
        take: clampLimit(args.limit),
        orderBy: {
          createdAt: "desc",
        },
        include: {
          transaction: {
            include: transactionRelations,
          },
          investigation: true,
        },
      });
    },

    investigations: async (
      _: unknown,
      args: { limit?: number },
      context: Context,
    ) => {
      requireUser(context);

      return context.prisma.investigation.findMany({
        take: clampLimit(args.limit),
        orderBy: {
          openedAt: "desc",
        },
        include: investigationRelations,
      });
    },

    investigation: async (
      _: unknown,
      args: { id: string },
      context: Context,
    ) => {
      requireUser(context);

      return context.prisma.investigation.findUnique({
        where: { id: args.id },
        include: investigationRelations,
      });
    },

    verifyAuditEvent: async (
      _: unknown,
      args: { auditEventId: string },
      context: Context,
    ) => {
      requireUser(context);

      return verifyAuditEventRecord(
        context.prisma,
        args.auditEventId,
      );
    },
  },

  Mutation: {
    login: async (
      _: unknown,
      args: {
        email: string;
        password: string;
      },
      context: Context,
    ) => {
      const result = await login(
        context.prisma,
        args.email,
        args.password,
      );

      setAuthCookies(context.res, result.tokens);

      return {
        user: result.user,
      };
    },

    refreshSession: async (
      _: unknown,
      __: unknown,
      context: Context,
    ) => {
      const refreshToken = readCookies(context.req)[
        "finguard_refresh"
      ];

      if (!refreshToken) {
        throw new GraphQLError(
          "Refresh token missing.",
          {
            extensions: { code: "UNAUTHENTICATED" },
          },
        );
      }

      const result = await rotateRefreshToken(
        context.prisma,
        refreshToken,
      );

      setAuthCookies(context.res, result.tokens);

      return {
        user: result.user,
      };
    },

    logout: async (
      _: unknown,
      __: unknown,
      context: Context,
    ) => {
      const refreshToken = readCookies(context.req)[
        "finguard_refresh"
      ];

      if (refreshToken) {
        await revokeRefreshToken(
          context.prisma,
          refreshToken,
        );
      }

      clearAuthCookies(context.res);

      return true;
    },

    createUser: async (
      _: unknown,
      args: {
        input: {
          name: string;
          email: string;
          password: string;
          role: UserRole;
        };
      },
      context: Context,
    ) => {
      requireRole(context, [UserRole.ADMIN]);

      return createUser(
        context.prisma,
        args.input,
      );
    },

    submitTransaction: async (
      _: unknown,
      args: { input: SubmitTransactionInput },
      context: Context,
    ) => {
      requireUser(context);

      const input = args.input;

      if (!input.externalReference?.trim()) {
        throw new GraphQLError(
          "External reference is required.",
        );
      }

      if (!input.accountReference?.trim()) {
        throw new GraphQLError(
          "Account reference is required.",
        );
      }

      if (!input.currency?.trim()) {
        throw new GraphQLError(
          "Currency is required.",
        );
      }

      const amountMinor = validateAmountMinor(
        input.amountMinor,
      );

      const existing =
        await context.prisma.transaction.findUnique({
          where: {
            externalReference: input.externalReference,
          },
        });

      if (existing) {
        throw new GraphQLError(
          "A transaction with this external reference already exists.",
          {
            extensions: {
              code: "DUPLICATE_TRANSACTION",
            },
          },
        );
      }

      const occurredAt = input.occurredAt
        ? new Date(input.occurredAt)
        : new Date();

      if (Number.isNaN(occurredAt.getTime())) {
        throw new GraphQLError(
          "Invalid transaction date.",
        );
      }

      const oneHourAgo = new Date(
        occurredAt.getTime() - 60 * 60 * 1000,
      );

      const transactionsInLastHour =
        await context.prisma.transaction.count({
          where: {
            accountReference: input.accountReference,
            occurredAt: {
              gte: oneHourAgo,
              lte: occurredAt,
            },
          },
        });

      const ruleResults = evaluateRules({
        amountMinor,
        countryCode: input.countryCode,
        transactionsInLastHour:
          transactionsInLastHour + 1,
        merchantCategory: input.merchantCategory,
      });

      const rulesScore = Math.min(
        100,
        ruleResults.reduce(
          (total, rule) => total + rule.points,
          0,
        ),
      );

      const mlPrediction = await getMLPrediction({
        amountMinor,
        transactionsInLastHour:
          transactionsInLastHour + 1,
        countryCode: input.countryCode,
        merchantCategory: input.merchantCategory,
      });

      const riskResult = combineRiskScores(
        rulesScore,
        mlPrediction?.fraud_probability,
      );

      const riskLevel =
        riskResult.riskLevel as RiskLevel;

      const status =
        riskLevel === "CRITICAL"
          ? "BLOCKED"
          : riskLevel === "HIGH"
            ? "FLAGGED"
            : "CLEARED";

      const explanation = ruleResults.length
        ? ruleResults
            .map((rule) => rule.explanation)
            .join(" ")
        : "No predefined fraud rules were triggered.";

      return context.prisma.$transaction(
        async (tx) => {
          const transaction =
            await tx.transaction.create({
              data: {
                externalReference:
                  input.externalReference,
                accountReference:
                  input.accountReference,
                amountMinor,
                currency: input.currency.toUpperCase(),
                countryCode:
                  input.countryCode?.toUpperCase() ??
                  null,
                merchantCategory:
                  input.merchantCategory?.toUpperCase() ??
                  null,
                occurredAt,
                status,
              },
            });

          await tx.riskAssessment.create({
            data: {
              transactionId: transaction.id,
              rulesScore,
              modelScore: mlPrediction
                ? mlPrediction.fraud_probability
                : null,
              modelVersion:
                mlPrediction?.model_version ?? null,
              combinedScore:
                riskResult.combinedScore,
              riskLevel,
              triggeredRules:
                ruleResults as unknown as Prisma.InputJsonValue,
              explanation,
            },
          });

          if (
            riskLevel === "HIGH" ||
            riskLevel === "CRITICAL"
          ) {
            await tx.fraudAlert.create({
              data: {
                transactionId: transaction.id,
                status: "OPEN",
                severity: riskLevel,
                reason: explanation,
              },
            });
          }

          return tx.transaction.findUnique({
            where: { id: transaction.id },
            include: transactionRelations,
          });
        },
      );
    },

    openInvestigation: async (
      _: unknown,
      args: { alertId: string },
      context: Context,
    ) => {
      const user = requireUser(context);

      return context.prisma.$transaction(
        async (tx) => {
          const alert =
            await tx.fraudAlert.findUnique({
              where: { id: args.alertId },
            });

          if (!alert) {
            throw new GraphQLError(
              "Fraud alert not found.",
            );
          }

          const existing =
            await tx.investigation.findUnique({
              where: { alertId: args.alertId },
            });

          if (existing) {
            throw new GraphQLError(
              "An investigation already exists for this alert.",
            );
          }

          const investigation =
            await tx.investigation.create({
              data: {
                alertId: args.alertId,
                assignedTo: user.id,
                status: "OPEN",
              },
            });

          await tx.fraudAlert.update({
            where: { id: args.alertId },
            data: { status: "IN_REVIEW" },
          });

          await tx.transaction.update({
            where: { id: alert.transactionId },
            data: { status: "UNDER_REVIEW" },
          });

          await writeAuditEvent(tx, {
            actorReference: user.id,
            action: "INVESTIGATION_OPENED",
            entityType: "Investigation",
            entityId: investigation.id,
            details: {
              alertId: args.alertId,
              assignedTo: user.id,
            },
          });

          return tx.investigation.findUnique({
            where: { id: investigation.id },
            include: investigationRelations,
          });
        },
      );
    },

    addInvestigationNote: async (
      _: unknown,
      args: {
        investigationId: string;
        body: string;
      },
      context: Context,
    ) => {
      const user = requireUser(context);

      if (!args.body?.trim()) {
        throw new GraphQLError(
          "Investigation note cannot be empty.",
        );
      }

      if (args.body.length > 5000) {
        throw new GraphQLError(
          "Investigation note cannot exceed 5000 characters.",
        );
      }

      return context.prisma.$transaction(
        async (tx) => {
          const investigation =
            await tx.investigation.findUnique({
              where: {
                id: args.investigationId,
              },
            });

          if (!investigation) {
            throw new GraphQLError(
              "Investigation not found.",
            );
          }

          if (investigation.status === "CLOSED") {
            throw new GraphQLError(
              "Cannot add notes to a closed investigation.",
            );
          }

          const note =
            await tx.investigationNote.create({
              data: {
                investigationId: args.investigationId,
                authorReference: user.id,
                body: args.body.trim(),
              },
            });

          await writeAuditEvent(tx, {
            actorReference: user.id,
            action: "INVESTIGATION_NOTE_ADDED",
            entityType: "Investigation",
            entityId: args.investigationId,
            details: {
              noteId: note.id,
            },
          });

          return note;
        },
      );
    },

    updateInvestigationStatus: async (
      _: unknown,
      args: {
        id: string;
        status: InvestigationStatus;
      },
      context: Context,
    ) => {
      const user = requireUser(context);

      return context.prisma.$transaction(
        async (tx) => {
          const existing =
            await tx.investigation.findUnique({
              where: { id: args.id },
            });

          if (!existing) {
            throw new GraphQLError(
              "Investigation not found.",
            );
          }

          const investigation =
            await tx.investigation.update({
              where: { id: args.id },
              data: {
                status: args.status,
                closedAt:
                  args.status === "CLOSED"
                    ? new Date()
                    : null,
              },
            });

          await writeAuditEvent(tx, {
            actorReference: user.id,
            action: "INVESTIGATION_STATUS_UPDATED",
            entityType: "Investigation",
            entityId: args.id,
            details: {
              previousStatus: existing.status,
              newStatus: args.status,
            },
          });

          return tx.investigation.findUnique({
            where: { id: investigation.id },
            include: investigationRelations,
          });
        },
      );
    },
  },

  Transaction: {
    amount: (parent: { amountMinor: bigint }) =>
      formatAmount(parent.amountMinor),

    occurredAt: (parent: { occurredAt: Date }) =>
      parent.occurredAt.toISOString(),

    receivedAt: (parent: { receivedAt: Date }) =>
      parent.receivedAt.toISOString(),

    latestRiskAssessment: (parent: {
      riskAssessments?: unknown[];
    }) => parent.riskAssessments?.[0] ?? null,
  },

  RiskAssessment: {
    modelScore: (parent: { modelScore: unknown }) =>
      parent.modelScore == null
        ? null
        : Number(parent.modelScore),

    triggeredRules: (parent: {
      triggeredRules: unknown;
    }) => parent.triggeredRules ?? [],

    assessedAt: (parent: { assessedAt: Date }) =>
      parent.assessedAt.toISOString(),
  },

  FraudAlert: {
    createdAt: (parent: { createdAt: Date }) =>
      parent.createdAt.toISOString(),

    updatedAt: (parent: { updatedAt: Date }) =>
      parent.updatedAt.toISOString(),
  },

  Investigation: {
    openedAt: (parent: { openedAt: Date }) =>
      parent.openedAt.toISOString(),

    closedAt: (parent: {
      closedAt: Date | null;
    }) => parent.closedAt?.toISOString() ?? null,

    auditEvents: async (
      parent: { id: string },
      _: unknown,
      context: Context,
    ) => {
      requireUser(context);

      const events =
        await context.prisma.auditEvent.findMany({
          where: {
            entityId: parent.id,
            entityType: "Investigation",
          },
          orderBy: { createdAt: "asc" },
        });

      return events.map((event) => ({
        ...event,
        createdAt: event.createdAt.toISOString(),
      }));
    },
  },

  InvestigationNote: {
    createdAt: (parent: { createdAt: Date }) =>
      parent.createdAt.toISOString(),
  },
};
