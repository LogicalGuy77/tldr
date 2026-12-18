import { getProjectPlan } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }
  return Response.json({ plan });
}
