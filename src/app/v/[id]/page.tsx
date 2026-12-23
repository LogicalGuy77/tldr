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
    return { title: "Video Not Found — tldr;" };
  }
  const title = `${plan.repo.owner}/${plan.repo.name} — Architecture Explainer | tldr;`;
  const description = `${plan.repo.architecturePattern} — ${plan.hookQuestion}`;
  const ogImage = `/v/${encodeURIComponent(id)}/opengraph-image`;

  return {
    title,
    description,
    openGraph: {
      type: "article",
      siteName: "tldr;",
      url: `/v/${encodeURIComponent(id)}`,
      title,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${plan.repo.owner}/${plan.repo.name} animated architecture explainer on tldr;`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      creator: "@HarshitNay80531",
      images: [ogImage],
    },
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
