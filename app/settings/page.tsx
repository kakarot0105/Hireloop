"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui";
import { SettingsPageClient } from "./settings-page-client";

/** Same outline as the settings page, so nothing jumps when the session arrives. */
function SettingsSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-20 !h-3" />
      <Skeleton variant="line" className="mt-3 w-40 !h-9" />
      <Skeleton variant="line" className="mt-3 w-72 max-w-full" />
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_288px]">
        <div>
          <Skeleton className="h-[54px]" />
          <Skeleton className="mt-4 h-[420px]" />
        </div>
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.replace("/login");
    }
  }, [session, isPending, router]);

  if (isPending) {
    return <SettingsSkeleton />;
  }

  if (!session?.user) return null;

  return <SettingsPageClient />;
}
