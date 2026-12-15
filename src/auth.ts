
import argon2 from "argon2";
import {
  createHash,
  randomBytes,
} from "node:crypto";
import {
  SignJWT,
  jwtVerify,
} from "jose";
import {
  PrismaClient,
  UserRole,
} from "@prisma/client";
import { GraphQLError } from "graphql";

const ACCESS_COOKIE = "finguard_access";
const REFRESH_COOKIE = "finguard_refresh";

const ISSUER = "finguard-api";
const AUDIENCE = "finguard-web";

function getSecret(name: string): Uint8Array {
  const value = process.env[name];

  if (!value || value.length < 32) {
    throw new Error(`${name} must contain at least 32 characters.`);
  }

  return new TextEncoder().encode(value);
}

const accessSecret = () => getSecret("JWT_ACCESS_SECRET");

const refreshSecret = () => getSecret("JWT_REFRESH_SECRET");

const refreshDays = Number(process.env.REFRESH_TOKEN_DAYS ?? 7);

export const cookieNames = {
  access: ACCESS_COOKIE,
  refresh: REFRESH_COOKIE,
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

function toAuthUser(user: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

export async function createAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(process.env.ACCESS_TOKEN_TTL ?? "15m")
    .sign(accessSecret());
}

export async function verifyAccessToken(
  token: string,
): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, accessSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      !Object.values(UserRole).includes(payload.role as UserRole)
    ) {
      return null;
    }

    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role as UserRole,
    };
  } catch {
    return null;
  }
}

export async function createUser(
  prisma: PrismaClient,
  input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  },
): Promise<AuthUser> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();

  if (name.length < 2 || name.length > 100) {
    throw new GraphQLError("Name must be between 2 and 100 characters.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new GraphQLError("A valid email address is required.");
  }

  if (input.password.length < 12 || input.password.length > 128) {
    throw new GraphQLError("Password must be between 12 and 128 characters.");
  }

  const existing = await prisma.user.findUnique({
    where: { email },
  });

  if (existing) {
    throw new GraphQLError("An account with this email already exists.");
  }

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: input.role,
    },
  });

  return toAuthUser(user);
}

export async function login(
  prisma: PrismaClient,
  emailInput: string,
  password: string,
): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const email = emailInput.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (
    !user ||
    !user.isActive ||
    !(await argon2.verify(user.passwordHash, password))
  ) {
    throw new GraphQLError("Invalid email or password.", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }

  const authUser = toAuthUser(user);
  const refreshToken = newRefreshToken();
  const expiresAt = new Date(
    Date.now() + refreshDays * 24 * 60 * 60 * 1000,
  );

  await prisma.refreshSession.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
    },
  });

  return {
    user: authUser,
    tokens: {
      accessToken: await createAccessToken(authUser),
      refreshToken,
    },
  };
}

export async function rotateRefreshToken(
  prisma: PrismaClient,
  oldToken: string,
): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const oldHash = hashToken(oldToken);

  const session = await prisma.refreshSession.findUnique({
    where: { tokenHash: oldHash },
    include: { user: true },
  });

  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    !session.user.isActive
  ) {
    throw new GraphQLError("Refresh session is invalid or expired.", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }

  const nextRefreshToken = newRefreshToken();
  const nextExpiry = new Date(
    Date.now() + refreshDays * 24 * 60 * 60 * 1000,
  );

  await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });

    if (revoked.count !== 1) {
      throw new GraphQLError("Refresh session has already been used.", {
        extensions: { code: "UNAUTHENTICATED" },
      });
    }

    await tx.refreshSession.create({
      data: {
        userId: session.userId,
        tokenHash: hashToken(nextRefreshToken),
        expiresAt: nextExpiry,
      },
    });
  });

  const user = toAuthUser(session.user);

  return {
    user,
    tokens: {
      accessToken: await createAccessToken(user),
      refreshToken: nextRefreshToken,
    },
  };
}

export async function revokeRefreshToken(
  prisma: PrismaClient,
  token: string,
): Promise<void> {
  await prisma.refreshSession.updateMany({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export function accessCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 15 * 60,
  };
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: refreshDays * 24 * 60 * 60,
  };
}
