
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PrismaClient } from "@prisma/client";
import {
  accessCookieOptions,
  cookieNames,
  refreshCookieOptions,
  verifyAccessToken,
  type AuthUser,
} from "./auth.js";

export type AuthContext = {
  prisma: PrismaClient;
  req: IncomingMessage;
  res: ServerResponse;
  user: AuthUser | null;
};

export function readCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie ?? "";

  return Object.fromEntries(
    header.split(";").flatMap((part) => {
      const separator = part.indexOf("=");

      if (separator < 0) return [];

      const name = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();

      try {
        return [[name, decodeURIComponent(value)]];
      } catch {
        return [];
      }
    }),
  );
}

function serializeCookie(
  name: string,
  value: string,
  options: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: "lax";
    path: string;
    maxAge: number;
  },
): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path}`,
    `Max-Age=${options.maxAge}`,
    "SameSite=Lax",
    ...(options.httpOnly ? ["HttpOnly"] : []),
    ...(options.secure ? ["Secure"] : []),
  ].join("; ");
}

export function setAuthCookies(
  res: ServerResponse,
  tokens: { accessToken: string; refreshToken: string },
): void {
  const existing = res.getHeader("Set-Cookie");
  const cookies = Array.isArray(existing)
    ? existing.map(String)
    : existing
      ? [String(existing)]
      : [];

  cookies.push(
    serializeCookie(
      cookieNames.access,
      tokens.accessToken,
      accessCookieOptions(),
    ),
    serializeCookie(
      cookieNames.refresh,
      tokens.refreshToken,
      refreshCookieOptions(),
    ),
  );

  res.setHeader("Set-Cookie", cookies);
}

export function clearAuthCookies(res: ServerResponse): void {
  const expired = [
    `${cookieNames.access}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    `${cookieNames.refresh}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  ];

  res.setHeader("Set-Cookie", expired);
}

export async function buildAuthContext(
  prisma: PrismaClient,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<AuthContext> {
  const cookies = readCookies(req);
  const accessToken = cookies[cookieNames.access];

  let user: AuthUser | null = null;

  if (accessToken) {
    const tokenUser = await verifyAccessToken(accessToken);

    if (tokenUser) {
      const databaseUser = await prisma.user.findUnique({
        where: { id: tokenUser.id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      if (databaseUser?.isActive) {
        user = {
          id: databaseUser.id,
          name: databaseUser.name,
          email: databaseUser.email,
          role: databaseUser.role,
        };
      }
    }
  }

  return { prisma, req, res, user };
}
