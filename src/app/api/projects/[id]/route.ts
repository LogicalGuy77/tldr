import { getServerSession } from "@/lib/auth";
import { deleteProjectPlan, getProjectPlan } from "@/lib/storage";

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

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session || session.role !== "member") {
    return Response.json(
      { error: "Please sign in with your email to delete videos." },
      { status: 401 }
    );
  }
  const { id } = await context.params;
  const ok = await deleteProjectPlan(id);
  if (!ok) {
    return Response.json({ error: "Failed to delete project" }, { status: 400 });
  }
  return Response.json({ deleted: true, id });
}
