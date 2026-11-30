import { getMe } from "@/lib/auth";
import { signUrls } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { isTeamRole, type Profile } from "@/lib/types";
import { projectViewer } from "@/lib/viewas";
import PunchList, { type Punch } from "./PunchList";

export const metadata = { title: "Punch List · Beshara OnSite" };

// The final punch list, shared with the client: items are added (by the team
// or the client) and checked off by the team as they're finished.
export default async function PunchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  const v = await projectViewer(id);
  const supabase = await createClient();
  const [{ data, error }, { data: people }] = await Promise.all([
    supabase.from("punch_items").select("id, title, location, photo_path, created_by, done_at, done_by, created_at, position").eq("project_id", id).order("position").order("created_at"),
    supabase.from("profiles").select("id, full_name, email, role"),
  ]);
  if (error) return <div className="page"><p className="err">The punch list needs the latest database update. Run the newest SQL file, then reload.</p></div>;
  const names = Object.fromEntries(((people ?? []) as Pick<Profile, "id" | "full_name" | "email" | "role">[]).map((p) => [p.id, { name: p.full_name || p.email, client: p.role === "client" }]));
  const rows = (data ?? []) as Omit<Punch, "photo_url" | "by" | "done_by_name" | "from_client">[];
  const urls = await signUrls(supabase, rows.map((r) => r.photo_path).filter(Boolean) as string[]);
  const items: Punch[] = rows.map((r) => ({
    ...r,
    photo_url: r.photo_path ? urls[r.photo_path] ?? null : null,
    by: r.created_by ? names[r.created_by]?.name ?? "" : "",
    from_client: !!(r.created_by && names[r.created_by]?.client),
    done_by_name: r.done_by ? names[r.done_by]?.name ?? "" : "",
  }));
  const team = isTeamRole(me.role) && !v.clientOnly;
  return <PunchList projectId={id} items={items} team={team} meId={v.userId} readOnly={v.readOnly} />;
}
