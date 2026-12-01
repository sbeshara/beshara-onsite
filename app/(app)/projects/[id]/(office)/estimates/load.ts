import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Measurement, SheetScale } from "@/lib/takeoff";

// A job's takeoff measurements with their sheets' scales, for linked quantities.
export async function jobMeasures(supabase: SupabaseClient, projectId: string) {
  const [{ data: ms }, { data: sheets }] = await Promise.all([
    supabase.from("takeoff_measurements").select("id, sheet_id, name, kind, color, points, hidden").eq("project_id", projectId).order("created_at"),
    supabase.from("plan_sheets").select("id, name, scale_in_per_ft, points_per_foot").eq("project_id", projectId),
  ]);
  const bySheet = new Map((sheets ?? []).map((s) => [s.id as string, s as SheetScale & { id: string; name: string }]));
  const list = ((ms ?? []) as Measurement[]).map((m) => ({ m, sheet: bySheet.get(m.sheet_id) }));
  return { list, map: new Map(list.map((x) => [x.m.id, x])) };
}

// Builds the client's copy of an estimate from its current contents.
export async function buildClientCopy(supabase: SupabaseClient, projectId: string, estimateId: string): Promise<import("@/lib/client-copy").ClientCopy | null> {
  const { docNumber, itemQty, clientShow, docPrice, priceLine, loadDocPrices } = await import("@/lib/estimates");
  const { fmtQty } = await import("@/lib/takeoff");
  const [{ data: est }, { data: groups }, { data: items }, { data: steps }, { data: job }, { data: units }, measures] = await Promise.all([
    supabase.from("estimates").select("seq, kind, name, intro, terms, issued_on, template_id, document_templates(due_days)").eq("id", estimateId).eq("project_id", projectId).maybeSingle(),
    supabase.from("estimate_groups").select("id, name, description, client_view, display_qty, display_unit").eq("estimate_id", estimateId).order("position"),
    supabase.from("estimate_items").select("group_id, name, description, unit_id, quantity, unit_price, measurement_id, qty_factor, waste_pct").eq("estimate_id", estimateId).order("position"),
    supabase.from("estimate_payment_steps").select("name, percent").eq("estimate_id", estimateId).order("position"),
    supabase.from("projects").select("job_number, name, town, address, customers(name, email, address, customer_contacts(name, email, is_primary))").eq("id", projectId).maybeSingle(),
    supabase.from("units").select("id, abbr"),
    jobMeasures(supabase, projectId),
  ]);
  if (!est || !job) return null;
  // Read on its own so a database without the column still works.
  const { data: showRow } = await supabase.from("estimates").select("client_show").eq("id", estimateId).maybeSingle();
  const show = clientShow(showRow?.client_show);
  // "Valid N days", set on the document (read on its own, before the database update it's just the template's).
  const { data: vd } = await supabase.from("estimates").select("valid_days").eq("id", estimateId).maybeSingle();
  const validDays = (vd?.valid_days as number | null | undefined) ?? null;
  const priced = (await loadDocPrices(supabase, [estimateId])).get(estimateId);
  const oneprice = !!priced && priced.price_mode !== "items"; // per unit or lump sum: no prices on lines or groups
  const abbr = (id: number | null) => units?.find((u) => u.id === id)?.abbr ?? "";
  const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
  type Row = { group_id: string; name: string; description: string; unit_id: number | null; quantity: number; unit_price: number; measurement_id: string | null; qty_factor: number; waste_pct: number };
  const rows = ((items ?? []) as Row[]).map((r) => ({ ...r, q: itemQty(r, measures.map), p: Number(r.unit_price) }));
  const out = (groups ?? []).map((g) => {
    const gi = rows.filter((r) => r.group_id === g.id);
    const total = Math.round(gi.reduce((s, r) => s + r.q * r.p, 0) * 100) / 100;
    const view = g.client_view as "items" | "qty" | "total";
    return {
      name: g.name,
      description: g.description,
      view,
      total,
      hide_total: oneprice || !show.group_total || undefined,
      display: oneprice || !show.group_total ? null : view === "total" ? (g.display_unit && g.display_qty ? `${fmtQty(Number(g.display_qty))} ${g.display_unit} × ${money(total / Number(g.display_qty))}/${g.display_unit}` : "Lump sum") : null,
      items:
        view === "total" || !show.items
          ? []
          : gi.map((r) => {
              const u = abbr(r.unit_id);
              const prices = view === "items" && !oneprice;
              return {
                name: r.name,
                description: show.descriptions ? r.description : "",
                ...(show.qty ? { qty: u === "LS" ? "Lump sum" : `${fmtQty(r.q)} ${u}`.trim() } : {}),
                ...(prices && show.unit_price ? { unit: u, unit_price: r.p } : {}),
                ...(prices && show.line_total ? { total: Math.round(r.q * r.p * 100) / 100 } : {}),
              };
            }),
    };
  });
  const total = docPrice(priced, Math.round(out.reduce((s, g) => s + g.total, 0) * 100) / 100);
  const customer = job.customers as unknown as { name: string; email: string | null; address: string | null; customer_contacts: { name: string; email: string | null; is_primary: boolean }[] } | null;
  const contact = customer?.customer_contacts.find((c) => c.is_primary) ?? customer?.customer_contacts[0];
  return {
    number: docNumber(job.job_number, est.seq),
    kind: est.kind,
    name: est.name,
    issued_on: est.issued_on,
    prepared_for: [...new Set([contact?.name, customer?.name].filter((x): x is string => !!x))],
    prepared_for_details: [contact?.email || customer?.email, job.address || customer?.address].filter((x): x is string => !!x),
    due_days: validDays ?? (est.document_templates as unknown as { due_days: number | null } | null)?.due_days ?? null,
    project: [job.name, job.address || job.town].filter(Boolean) as string[],
    intro: est.intro,
    terms: est.terms,
    groups: oneprice ? out.map((g) => ({ ...g, total: 0 })) : out,
    total,
    price_line: priceLine(priced),
    steps: (steps ?? []).map((s) => ({ name: s.name, percent: Number(s.percent), amount: Math.round(total * Number(s.percent)) / 100 })),
  };
}
