import { notFound } from "next/navigation";
import { getMe } from "@/lib/auth";
import { projectViewer } from "@/lib/viewas";
import { isAdminRole, isTeamRole } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import DailyLogs, { type Entry, type Log } from "./DailyLogs";

export const metadata = { title: "Daily Logs · Beshara OnSite" };

// The job's daily logs: team only.
export default async function LogsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const me = await getMe();
  const v = await projectViewer(id);
  if (!isTeamRole(me.role) || v.clientOnly) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_logs")
    .select("*, profiles(full_name, email), daily_log_photos(id, storage_path, created_at)")
    .eq("project_id", id)
    .order("log_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return <div className="page"><p className="err">Daily logs need the latest database update. Run the newest SQL file, then reload.</p></div>;
  type Row = { id: string; log_date: string; author_id: string | null; notes: string; weather: string; crew: string; entries?: Entry[] | null; created_at: string; updated_at: string; profiles: { full_name: string; email: string } | null; daily_log_photos: { id: string; storage_path: string; created_at: string }[] };
  const rows = (data ?? []) as unknown as Row[];
  const paths = rows.flatMap((r) => r.daily_log_photos.map((p) => p.storage_path));
  const { data: signed } = paths.length ? await supabase.storage.from("daily-logs").createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const logs: Log[] = rows.map((r) => ({
    id: r.id, log_date: r.log_date, author_id: r.author_id, author: r.profiles?.full_name || r.profiles?.email || "Someone", notes: r.notes, weather: r.weather, crew: r.crew, entries: Array.isArray(r.entries) ? r.entries : [], created_at: r.created_at,
    photos: r.daily_log_photos.sort((a, b) => a.created_at.localeCompare(b.created_at)).map((p) => ({ id: p.id, path: p.storage_path, url: url.get(p.storage_path) ?? "" })),
  }));
  return <DailyLogs projectId={id} logs={logs} meId={me.id} admin={isAdminRole(me.role)} readOnly={v.readOnly} startNew={sp.new === "1"} />;
}
