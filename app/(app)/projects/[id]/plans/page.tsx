import { getAccess } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import type { Markup } from "@/lib/plan-shapes";
import type { Measurement } from "@/lib/takeoff";
import PlansWorkspace, { type PlanFile, type Sheet } from "@/components/plans/PlansWorkspace";
import { redirect } from "next/navigation";
import { isTeamRole } from "@/lib/types";
import { getPreview } from "@/lib/preview";
import { projectViewer } from "@/lib/viewas";

export const metadata = { title: "Plans & Takeoff · Beshara OnSite" };

export default async function PlansPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { me, seesNumbers } = await getAccess();
  // Plans are for the team only; clients get the PDFs the team sends them.
  const v = await projectViewer(id);
  if (!isTeamRole(me.role) || (await getPreview()) || v.clientOnly) redirect(`/projects/${id}`);
  const supabase = await createClient();
  const [{ data: files }, { data: sheets }, { data: measures }, { data: markups }, { data: chats }, { data: items }, { data: job }] = await Promise.all([
    supabase.from("plan_files").select("id, name, storage_path, page_count").eq("project_id", id).order("created_at"),
    supabase.from("plan_sheets").select("id, plan_file_id, page_number, name, width_pt, height_pt, scale_in_per_ft, points_per_foot, position").eq("project_id", id).order("position").order("page_number"),
    supabase.from("takeoff_measurements").select("id, sheet_id, name, kind, color, points, hidden").eq("project_id", id).order("created_at"),
    supabase.from("plan_markups").select("id, sheet_id, kind, color, data").eq("project_id", id).order("created_at"),
    supabase.from("chats").select("id, name").eq("project_id", id).eq("is_internal", false).order("position"),
    seesNumbers ? supabase.from("estimate_items").select("name, measurement_id, estimates!inner(project_id, seq, kind)").eq("estimates.project_id", id).not("measurement_id", "is", null) : Promise.resolve({ data: [] }),
    supabase.from("projects").select("job_number, name").eq("id", id).maybeSingle(),
  ]);
  // Archived plan sets (read on their own so this works before the database update).
  const { data: arch } = await supabase.from("plan_files").select("id, archived_at").eq("project_id", id).not("archived_at", "is", null);
  const archived = new Map((arch ?? []).map((a) => [a.id as string, a.archived_at as string]));
  const paths = (files ?? []).map((f) => f.storage_path);
  const { data: signed } = paths.length ? await supabase.storage.from("plans").createSignedUrls(paths, 60 * 60 * 6) : { data: [] };
  const url = Object.fromEntries((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const feeds: Record<string, string[]> = {};
  for (const it of (items ?? []) as unknown as { name: string; measurement_id: string; estimates: { seq: number; kind: string } }[]) {
    (feeds[it.measurement_id] ??= []).push(`${it.name} (${it.estimates.kind} ${job?.job_number ? `${job.job_number}-` : "#"}${it.estimates.seq})`);
  }
  return (
    <PlansWorkspace
      projectId={id}
      meId={me.id}
      jobLabel={[job?.job_number, job?.name].filter(Boolean).join(" ")}
      files={((files ?? []) as Omit<PlanFile, "url" | "archived_at">[]).map((f) => ({ ...f, url: url[f.storage_path] ?? "", archived_at: archived.get(f.id) ?? null }))}
      sheets={(sheets ?? []) as Sheet[]}
      measurements={(measures ?? []) as Measurement[]}
      markups={(markups ?? []) as Markup[]}
      chats={chats ?? []}
      feeds={feeds}
    />
  );
}
