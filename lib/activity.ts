import type { SupabaseClient } from "@supabase/supabase-js";

// What's happened lately across the jobs someone can see, newest first:
// customers' messages and uploads, daily logs, and for the office, proposals
// opened, signed or declined and payments received. Each source is read with
// the viewer's own access, so nobody sees more than they could anyway.
export type Activity = { at: string; kind: "message" | "file" | "log" | "view" | "signed" | "declined" | "payment" | "finish"; projectId: string; who: string; text: string; href: string };

const money = (n: number) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const clip = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

export async function recentActivity(
  supabase: SupabaseClient,
  opts: { seesNumbers: boolean; views: boolean; payments: boolean; only: string[] | null; days?: number; limit?: number },
): Promise<Activity[]> {
  const since = new Date(Date.now() - (opts.days ?? 14) * 864e5).toISOString();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scope = (q: any) => (opts.only ? q.in("project_id", opts.only) : q);
  // Each source fails quietly (e.g. a table not there yet) instead of breaking the dashboard.
  const quiet = <T>(p: PromiseLike<{ data: unknown }>) => Promise.resolve(p).then((r) => (r.data ?? []) as T).catch(() => [] as unknown as T);

  type Msg = { id: string; body: string; created_at: string; project_id: string; chat_id: string; profiles: { full_name: string; email: string; role: string } };
  type File = { id: string; name: string; created_at: string; project_id: string; profiles: { full_name: string; email: string; role: string } };
  type Log = { id: string; created_at: string; project_id: string; notes: string; profiles: { full_name: string; email: string } | null; daily_log_photos: { count: number }[] };
  type View = { viewed_at: string; project_id: string; estimate_id: string; estimates: { kind: string; name: string } | null; profiles: { full_name: string; email: string } | null };
  type Est = { id: string; project_id: string; kind: string; name: string; status: string; signed_at: string | null; signed_by_name: string | null; declined_at: string | null; imported_note: string | null };
  type Pay = { amount: number; paid_on: string; created_at: string; invoices: { project_id: string; description: string } };

  type Finish = { id: string; name: string; project_id: string; approval: string; approval_at: string; profiles: { full_name: string; email: string } | null };
  const [msgs, files, logs, views, ests, pays, finishes] = await Promise.all([
    quiet<Msg[]>(scope(supabase.from("messages").select("id, body, created_at, project_id, chat_id, profiles!inner(full_name, email, role)").eq("profiles.role", "client").gte("created_at", since)).order("created_at", { ascending: false }).limit(40)),
    quiet<File[]>(scope(supabase.from("files").select("id, name, created_at, project_id, profiles!files_uploaded_by_fkey!inner(full_name, email, role)").eq("profiles.role", "client").gte("created_at", since)).order("created_at", { ascending: false }).limit(20)),
    quiet<Log[]>(scope(supabase.from("daily_logs").select("id, created_at, project_id, notes, profiles(full_name, email), daily_log_photos(count)").gte("created_at", since)).order("created_at", { ascending: false }).limit(40)),
    opts.views
      ? quiet<View[]>(scope(supabase.from("estimate_views").select("viewed_at, project_id, estimate_id, estimates(kind, name), profiles(full_name, email)").gte("viewed_at", since)).order("viewed_at", { ascending: false }).limit(40))
      : Promise.resolve([] as View[]),
    opts.seesNumbers
      ? quiet<Est[]>(scope(supabase.from("estimates").select("id, project_id, kind, name, status, signed_at, signed_by_name, declined_at, imported_note").or(`signed_at.gte.${since},declined_at.gte.${since}`)).limit(40))
      : Promise.resolve([] as Est[]),
    opts.payments
      ? quiet<Pay[]>(supabase.from("invoice_payments").select("amount, paid_on, created_at, invoices!inner(project_id, description)").gte("paid_on", since.slice(0, 10)).order("paid_on", { ascending: false }).limit(40))
      : Promise.resolve([] as Pay[]),
    quiet<Finish[]>(scope(supabase.from("files").select("id, name, project_id, approval, approval_at, profiles!files_approval_by_fkey(full_name, email)").not("approval", "is", null).gte("approval_at", since)).order("approval_at", { ascending: false }).limit(30)),
  ]);

  const out: Activity[] = [];
  const name = (p: { full_name: string; email: string } | null | undefined, or = "Someone") => p?.full_name || p?.email || or;
  for (const m of msgs) out.push({ at: m.created_at, kind: "message", projectId: m.project_id, who: name(m.profiles, "Client"), text: clip(m.body.replace(/\s+/g, " ").trim()) || "Sent an attachment", href: `/projects/${m.project_id}/chats/${m.chat_id}` });
  for (const f of files) out.push({ at: f.created_at, kind: "file", projectId: f.project_id, who: name(f.profiles, "Client"), text: `Uploaded ${f.name}`, href: `/projects/${f.project_id}/files` });
  for (const l of logs) {
    const n = l.daily_log_photos?.[0]?.count ?? 0;
    out.push({ at: l.created_at, kind: "log", projectId: l.project_id, who: name(l.profiles), text: `Posted a daily log${n ? ` with ${n} ${n === 1 ? "photo" : "photos"}` : ""}${l.notes ? `: ${clip(l.notes.replace(/\s+/g, " "), 80)}` : ""}`, href: `/projects/${l.project_id}/logs` });
  }
  for (const v of views) out.push({ at: v.viewed_at, kind: "view", projectId: v.project_id, who: name(v.profiles, "Client"), text: `Opened the ${v.estimates?.kind.toLowerCase() ?? "proposal"}${v.estimates?.name && v.estimates.name !== v.estimates.kind ? ` "${v.estimates.name}"` : ""}`, href: `/projects/${v.project_id}/estimates/${v.estimate_id}` });
  for (const e of ests) {
    if (e.imported_note) continue; // signed or declined back in JobTread, not news
    if (e.status === "approved" && e.signed_at && e.signed_at >= since) out.push({ at: e.signed_at, kind: "signed", projectId: e.project_id, who: e.signed_by_name || "Client", text: `Signed the ${e.kind.toLowerCase()}${e.name !== e.kind ? ` "${e.name}"` : ""}`, href: `/projects/${e.project_id}/estimates/${e.id}` });
    if (e.status === "denied" && e.declined_at && e.declined_at >= since) out.push({ at: e.declined_at, kind: "declined", projectId: e.project_id, who: "Client", text: `Declined the ${e.kind.toLowerCase()}${e.name !== e.kind ? ` "${e.name}"` : ""}`, href: `/projects/${e.project_id}/estimates/${e.id}` });
  }
  for (const f of finishes) out.push({ at: f.approval_at, kind: "finish", projectId: f.project_id, who: name(f.profiles, "Client"), text: `${f.approval === "approved" ? "Approved" : "Didn't approve"} a finish: ${f.name}`, href: `/projects/${f.project_id}/files` });
  for (const p of pays) {
    if (opts.only && !opts.only.includes(p.invoices.project_id)) continue;
    out.push({ at: `${p.paid_on}T12:00:00`, kind: "payment", projectId: p.invoices.project_id, who: "Payment", text: `${money(p.amount)} received${p.invoices.description ? ` for ${clip(p.invoices.description.replace(/\s*\(JobTread [^)]*\)\s*$/, ""), 60)}` : ""}`, href: `/projects/${p.invoices.project_id}/invoicing` });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, opts.limit ?? 25);
}
