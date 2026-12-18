import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShareableVideoClient } from "@/components/ShareableVideoClient";
import { getProjectPlan } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return { title: "Video Not Found — CodePlane" };
  }
  return {
    title: `${plan.repo.owner}/${plan.repo.name} — 3Blue1Brown Architecture Explainer | CodePlane`,
    description: plan.hookQuestion,
  };
}

export default async function ShareableVideoPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    notFound();
  }
  return <ShareableVideoClient initialPlan={plan} />;
}
