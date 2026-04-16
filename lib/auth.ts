import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";

function createDatabase() {
  if (process.env.DATABASE_URL) {
    // Production: PostgreSQL
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    return new Pool({ connectionString: process.env.DATABASE_URL });
  }
  // Local dev: SQLite (no setup required)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require("better-sqlite3") as typeof import("better-sqlite3");
  return new Database("./dev.db");
}

const plugins = process.env.ANTHROPIC_CLIENT_ID
  ? [
      genericOAuth({
        config: [
          {
            providerId: "anthropic",
            clientId: process.env.ANTHROPIC_CLIENT_ID,
            clientSecret: process.env.ANTHROPIC_CLIENT_SECRET ?? "",
            authorizationUrl: "https://claude.ai/oauth/authorize",
            tokenUrl: "https://claude.ai/oauth/token",
            scopes: ["user:read"],
            getUserInfo: async (tokens) => {
              const id = `anthropic_${(tokens.accessToken ?? "").slice(0, 24)}`;
              return {
                id,
                name: "Claude User",
                email: `${id}@claude.ai`,
                emailVerified: false,
                image: undefined,
                createdAt: new Date(),
                updatedAt: new Date(),
              };
            },
          },
        ],
      }),
    ]
  : [];

export const auth = betterAuth({
  database: createDatabase(),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
          },
        }
      : {}),
    ...(process.env.GITHUB_CLIENT_ID
      ? {
          github: {
            clientId: process.env.GITHUB_CLIENT_ID,
            clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
          },
        }
      : {}),
  },
  plugins,
  trustedOrigins: [
    "https://hireloop.cloud",
    "https://www.hireloop.cloud",
    "http://localhost:3000",
    "http://216.250.127.240",
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
  ],
});

export type Session = typeof auth.$Infer.Session;
