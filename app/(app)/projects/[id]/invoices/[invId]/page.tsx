import Link from "next/link";
import { notFound } from "next/navigation";
import InvoiceDoc, { type InvoiceView } from "@/components/InvoiceDoc";
import { getAccess } from "@/lib/access";
import { docNumber } from "@/lib/estimates";
import { getInvoiceTemplate } from "@/lib/invoice-template";
import { getBranding } from "@/lib/proposal-branding";
import PrintButton from "@/components/PrintButton";
import { InvoiceRowActions } from "@/app/(app)/office/InvoiceBits";
import { createClient } from "@/lib/supabase/server";
import { isTeamRole } from "@/lib/types";
import { projectViewer } from "@/lib/viewas";

export const metadata = { title: "Invoice · Beshara OnSite" };

// One invoice, as the client sees it. The office (with Invoicing) opens any of
// the job's invoices here, drafts included; clients only their sent ones.
export default async function InvoicePage({ params }: { params: Promise<{ id: string; invId: string }> }) {
  const { id, invId } = await params;
  const { me, invoicing } = await getAccess();
  const v = await projectViewer(id);
  const supabase = await createClient();
  const [{ data: job }, template] = await Promise.all([
    supabase.from("projects").select("job_number, name, address, town, primary_client_id").eq("id", id).maybeSingle(),
    getInvoiceTemplate(),
  ]);
  if (!job) notFound();
  const office = isTeamRole(me.role) && invoicing && !v.clientOnly;
  let row: Omit<InvoiceView, "number" | "bill_to" | "project"> & { seq: number } | null = null;
  let qboId: string | null = null;
  if (office) {
    const { data } = await supabase.from("invoices").select("seq, description, amount, status, issued_on, due_on, memo, paid_total, qbo_link, qbo_invoice_id, invoice_payments(amount, paid_on, method)").eq("id", invId).eq("project_id", id).maybeSingle();
    if (data) { row = { ...data, pay_link: data.qbo_link, payments: (data.invoice_payments ?? []) as InvoiceView["payments"] }; qboId = data.qbo_invoice_id; }
  } else {
    const { data } = await supabase.rpc("client_invoices", { p_project: id });
    const hit = (Array.isArray(data) ? data : []).find((x: { id: string }) => x.id === invId);
    if (hit) row = hit;
  }
  if (!row) notFound();
  const { data: client } = job.primary_client_id ? await supabase.from("profiles").select("full_name, email").eq("id", job.primary_client_id).maybeSingle() : { data: null };
  const inv: InvoiceView = {
    ...row,
    number: docNumber(job.job_number, row.seq),
    bill_to: [client?.full_name, job.name].filter((x, i, a): x is string => !!x && a.indexOf(x) === i),
    project: [job.name, job.address || (job.town ? `${job.town}, NJ` : "")].filter(Boolean) as string[],
  };
  return (
    <div className="page">
      <div className="otools no-print" style={{ justifyContent: "space-between" }}>
        <Link className="textbtn" href={office ? `/projects/${id}/invoicing` : `/projects/${id}/invoices`}>← {office ? "Invoicing" : "Invoices"}</Link>
        <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
          <PrintButton />
          {office && row.status !== "void" && (
            <InvoiceRowActions id={invId} status={row.status} inQbo={!!qboId} canSend balance={Number(row.amount) - Number(row.paid_total)} />
          )}
        </span>
      </div>
      {office && row.status === "draft" && <p className="clientnote no-print">Draft: only your team sees it. Check it, then Download PDF (for a bank or loan; then Mark sent), or Send through QuickBooks (emails it with the Pay Online link). Wording: Office → Invoicing → Invoice template.</p>}
      <InvoiceDoc inv={inv} template={template} look={await getBranding()} />
    </div>
  );
}
