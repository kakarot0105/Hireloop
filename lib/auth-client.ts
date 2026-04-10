import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined"
    ? window.location.origin
    : "http://216.250.127.240",
});

export const { signIn, signOut, signUp, useSession, getSession } = authClient;
