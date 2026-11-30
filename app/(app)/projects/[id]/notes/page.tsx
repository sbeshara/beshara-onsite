import { notFound } from "next/navigation";
import { getMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isAdminRole, isTeamRole, type Profile } from "@/lib/types";
import { projectViewer } from "@/lib/viewas";
import Notes, { type Note } from "./Notes";

export const metadata = { title: "Notes · Beshara OnSite" };

// Internal notes for the team on this job (never the client), each with an
// optional to-do list that anyone on the job can check off.
export default async function NotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  const v = await projectViewer(id);
  if (!isTeamRole(me.role) || v.clientOnly) notFound();
  const supabase = await createClient();
  const [{ data, error }, { data: members }, { data: bosses }] = await Promise.all([
    supabase.from("job_notes").select("id, author_id, body, pinned, created_at, updated_at, note_todos(id, text, assignee_id, due_on, done_at, done_by, position)").eq("project_id", id).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(200),
    supabase.from("project_members").select("profiles(id, full_name, email, role)").eq("project_id", id),
    supabase.from("profiles").select("id, full_name, email, role").in("role", ["owner", "admin"]),
  ]);
  if (error) return <div className="page"><p className="err">Notes need the latest database update. Run the newest SQL file, then reload.</p></div>;
  // Who a to-do can go to: the team on this job, plus the Owner and Admins.
  const team = new Map<string, { id: string; name: string }>();
  for (const p of [...(bosses ?? []), ...((members ?? []) as unknown as { profiles: Pick<Profile, "id" | "full_name" | "email" | "role"> | null }[]).map((m) => m.profiles)]) {
    if (p && isTeamRole(p.role)) team.set(p.id, { id: p.id, name: p.full_name || p.email });
  }
  const names = Object.fromEntries([...team.values()].map((t) => [t.id, t.name]));
  const { data: authors } = await supabase.from("profiles").select("id, full_name, email").in("id", [...new Set((data ?? []).map((n) => n.author_id).filter(Boolean))] as string[]);
  for (const a of authors ?? []) names[a.id] ??= a.full_name || a.email;
  const notes = (data ?? []).map((n) => ({ ...n, note_todos: [...(n.note_todos ?? [])].sort((a, b) => a.position - b.position) })) as Note[];
  return <Notes projectId={id} notes={notes} team={[...team.values()].sort((a, b) => a.name.localeCompare(b.name))} names={names} meId={me.id} admin={isAdminRole(me.role)} readOnly={v.readOnly} />;
}
