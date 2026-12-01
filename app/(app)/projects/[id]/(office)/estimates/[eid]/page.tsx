import { notFound } from "next/navigation";
import { clientShow, loadDocPrices, type EstGroup, type EstItem, type EstStep } from "@/lib/estimates";
import { measurementValue } from "@/lib/takeoff";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/access";
import { jobMeasures } from "../load";
import EstimateEditor from "./EstimateEditor";

export default async function EstimatePage({ params }: { params: Promise<{ id: string; eid: string }> }) {
  const { id, eid } = await params;
  const supabase = await createClient();
  const [{ data: est }, { data: groups }, { data: items }, { data: steps }, { data: job }, { data: catGroups }, { data: catItems }, { data: types }, { data: units }, measures] = await Promise.all([
    supabase.from("estimates").select("id, seq, kind, name, status, intro, terms, issued_on, signed_at, signed_by_name, sent_at, signature, declined_at, decline_reason").eq("id", eid).eq("project_id", id).maybeSingle(),
    supabase.from("estimate_groups").select("id, name, description, client_view, display_qty, display_unit, position, budget_group_id").eq("estimate_id", eid).order("position"),
    supabase.from("estimate_items").select("id, group_id, catalog_item_id, name, description, cost_type_id, unit_id, quantity, unit_cost, unit_price, measurement_id, qty_factor, waste_pct, position").eq("estimate_id", eid).order("position"),
    supabase.from("estimate_payment_steps").select("id, name, percent, position").eq("estimate_id", eid).order("position"),
    supabase.from("projects").select("job_number").eq("id", id).maybeSingle(),
    supabase.from("cost_groups").select("id, name, parent_id, description").eq("archived", false).order("position"),
    supabase.from("cost_items").select("id, cost_group_id, name, description, cost_type_id, unit_id, quantity, unit_cost, unit_price").eq("archived", false).order("position"),
    supabase.from("cost_types").select("id, name").order("position"),
    supabase.from("units").select("id, name, abbr").order("id"),
    jobMeasures(supabase, id),
  ]);
  const { data: chats } = await supabase.from("chats").select("id, name").eq("project_id", id).eq("is_internal", false).order("position");
  if (!est) notFound();
  // The client's email: the job's main contact, else the customer's.
  const { data: cust } = await supabase.from("projects").select("customers(email, customer_contacts(email, is_primary))").eq("id", id).maybeSingle();
  const cc = cust?.customers as unknown as { email: string | null; customer_contacts: { email: string | null; is_primary: boolean }[] } | null;
  // Valid for N days: the document's own, else its template's (fails quietly before the database update).
  const { data: vrow } = await supabase.from("estimates").select("valid_days, document_templates(due_days)").eq("id", eid).maybeSingle();
  const validDays = (vrow?.valid_days as number | null | undefined) ?? (vrow?.document_templates as unknown as { due_days: number | null } | null)?.due_days ?? null;
  const clientEmail = cc?.customer_contacts.find((c) => c.is_primary && c.email)?.email ?? cc?.customer_contacts.find((c) => c.email)?.email ?? cc?.email ?? "";
  // Read on its own so a database without the column still opens the editor.
  const docPriceRow = (await loadDocPrices(supabase, [eid])).get(eid) ?? null;
  // Each time the client opened it: for the Owner and Admin only.
  const ownerOrAdmin = (await getAccess()).clientActivity; // Roles & Permissions
  const { data: viewRows } = !ownerOrAdmin ? { data: [] } : await supabase.from("estimate_views").select("viewed_at, profiles(full_name, email)").eq("estimate_id", eid).order("viewed_at", { ascending: false }).limit(100);
  const views = ((viewRows ?? []) as unknown as { viewed_at: string; profiles: { full_name: string; email: string } | null }[]).map((r) => ({ at: r.viewed_at, who: r.profiles?.full_name || r.profiles?.email || "Client" }));
  const { data: showRow, error: showErr } = await supabase.from("estimates").select("client_show").eq("id", eid).maybeSingle();
  return (
    <EstimateEditor
      projectId={id}
      jobNumber={job?.job_number ?? null}
      chats={chats ?? []}
      estimate={est}
      clientShow={showErr ? null : clientShow(showRow?.client_show)}
      docPrice={docPriceRow}
      views={ownerOrAdmin ? views : null}
      clientEmail={clientEmail}
      validDays={validDays}
      groups={(groups ?? []) as EstGroup[]}
      items={(items ?? []) as EstItem[]}
      steps={(steps ?? []) as EstStep[]}
      catalog={{ groups: catGroups ?? [], items: catItems ?? [] }}
      types={types ?? []}
      units={units ?? []}
      measures={measures.list.map(({ m, sheet }) => ({ id: m.id, name: m.name, kind: m.kind, sheet: (sheet as { name?: string } | undefined)?.name ?? "", value: measurementValue(m, sheet) }))}
    />
  );
}
