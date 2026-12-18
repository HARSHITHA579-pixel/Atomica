import React from "react";
import { AuthGuard } from "@/components/auth/auth-guard";
import { EnergyOverviewCard } from "@/components/dashboard/energy-overview-card";
import { DailyHabitsCard } from "@/components/dashboard/daily-habits-card";
import { AiCompanionInsightCard } from "@/components/dashboard/ai-companion-insight-card";
import { DailyReflectionCard } from "@/components/dashboard/daily-reflection-card";
import { TodaysImprovementCard } from "@/components/dashboard/todays-improvement-card";
import { WeeklyOverviewCard } from "@/components/dashboard/weekly-overview-card";

export default function OverviewPage() {
  return (
    <AuthGuard>
      <div className="space-y-6 pb-8">
      {/* A. Prominent Hero Energy Overview */}
      <EnergyOverviewCard />

      {/* Middle Bento Grid: B. Daily Habits + C. AI Companion Insight & E. Today's One Improvement */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <DailyHabitsCard />
        </div>

        <div className="flex flex-col gap-6 xl:col-span-5">
          <AiCompanionInsightCard />
          <TodaysImprovementCard />
        </div>
      </div>

      {/* Bottom Row: D. Daily Reflection + F. Weekly Overview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <DailyReflectionCard />
        </div>
        <div className="xl:col-span-7">
          <WeeklyOverviewCard />
        </div>
      </div>
      </div>
    </AuthGuard>
  );
}
