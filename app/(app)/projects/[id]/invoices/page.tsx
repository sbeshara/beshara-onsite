import Link from "next/link";
import { docNumber } from "@/lib/estimates";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Invoices · Beshara OnSite" };

type Inv = { id: string; seq: number; description: string; amount: number; status: string; issued_on: string; due_on: string | null; paid_total: number; payments: { amount: number; paid_on: string }[] };
const usd = (n: number) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const LABEL: Record<string, string> = { sent: "Open", partial: "Partly paid", paid: "Paid" };
const PILL: Record<string, string> = { sent: "warn", partial: "warn", paid: "bc-done" };

// The client's invoices for their job: what was billed, what's paid, and
// what's still open. Invoices are emailed by QuickBooks with a pay-online link.
export default async function ClientInvoices({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data }, { data: job }] = await Promise.all([
    supabase.rpc("client_invoices", { p_project: id }),
    supabase.from("projects").select("job_number").eq("id", id).maybeSingle(),
  ]);
  const list = (Array.isArray(data) ? data : []) as Inv[];
  const billed = list.reduce((s, i) => s + Number(i.amount), 0);
  const paid = list.reduce((s, i) => s + Number(i.paid_total), 0);
  return (
    <div className="page">
      <div className="inv-sum">
        <div><span>Billed</span><b>{usd(billed)}</b></div>
        <div><span>Paid</span><b>{usd(paid)}</b></div>
        <div className={billed - paid > 0.005 ? "due" : ""}><span>Balance</span><b>{usd(billed - paid)}</b></div>
      </div>
      <div className="box">
        {list.length ? (
          <ul className="inv-list">
            {list.map((i) => {
              const open = Number(i.amount) - Number(i.paid_total);
              return (
                <li key={i.id} className="inv-link">
                  <Link href={`/projects/${id}/invoices/${i.id}`} className="inv-cover" aria-label={`Open invoice ${docNumber(job?.job_number ?? null, i.seq)}`} />
                  <div className="inv-main">
                    <b>{i.description.replace(/\s*\(JobTread [^)]*\)\s*$/, "") || "Invoice"}</b>
                    <small>Invoice {docNumber(job?.job_number ?? null, i.seq)} · {day(i.issued_on)}{i.due_on && i.status !== "paid" ? ` · due ${day(i.due_on)}` : ""}</small>
                    {i.payments.length > 0 && <small>{i.payments.map((p) => `Paid ${usd(p.amount)} on ${day(p.paid_on)}`).join(" · ")}</small>}
                  </div>
                  <span className={`pill ${PILL[i.status] ?? ""}`}>{LABEL[i.status] ?? i.status}</span>
                  <div className="inv-amt"><b>{usd(i.amount)}</b>{open > 0.005 && i.status !== "sent" && <small>{usd(open)} open</small>}</div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">No invoices yet. When your team bills a payment step, it shows up here.</p>
        )}
      </div>
      <p className="fine">Each invoice is emailed to you with a secure link to pay online. Payments show here once they&apos;re received.</p>
    </div>
  );
}
