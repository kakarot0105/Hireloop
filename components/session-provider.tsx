"use client";

// better-auth does not require a context provider —
// useSession() works out of the box via the auth client.
// This wrapper exists only to preserve the import in layout.tsx.
export function AuthSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
