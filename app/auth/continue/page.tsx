// Where sign-in lands: the ?next page when it is a safe same-site path,
// otherwise /onboarding until setup is finished, then /dashboard.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { encodeNext, safeNextPath } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

async function isOnboarded(userId: string): Promise<boolean> {
  try {
    const { rows } = await getPool().query(
      "SELECT onboarded_at FROM autopilot_settings WHERE user_id = $1",
      [userId],
    );
    return !!rows[0]?.onboarded_at;
  } catch (err) {
    // No database here: send them to the dashboard rather than fail sign-in.
    console.warn("auth/continue: could not read onboarding state", err);
    return true;
  }
}

export default async function ContinuePage({
  searchParams,
}: {
  searchParams: { next?: string | string[] };
}) {
  const next = safeNextPath(searchParams.next);
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user?.id) redirect(next ? `/login?next=${encodeNext(next)}` : "/login");
  if (next) redirect(next);
  redirect((await isOnboarded(session.user.id)) ? "/dashboard" : "/onboarding");
}
