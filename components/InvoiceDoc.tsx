import type { InvoiceTemplate } from "@/lib/invoice-template";

export type InvoiceView = {
  number: string; description: string; amount: number; status: string; issued_on: string; due_on: string | null; memo: string;
  paid_total: number; pay_link: string | null; payments: { amount: number; paid_on: string; method: string | null }[];
  bill_to: string[]; project: string[];
};
const usd = (n: number) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const LABEL: Record<string, string> = { draft: "Draft", sent: "Open", partial: "Partly paid", paid: "Paid", void: "Void" };

// An invoice as the client sees it (and the office's preview). Not a
// proposal: one amount due for a payment step, with how to pay.
export default function InvoiceDoc({ inv, template }: { inv: InvoiceView; template: InvoiceTemplate }) {
  const balance = Math.max(0, Number(inv.amount) - Number(inv.paid_total));
  const open = inv.status !== "paid" && inv.status !== "void" && balance > 0.005;
  return (
    <article className="paper invoice">
      <div className="paper-lh">
        <span className="logo paper-logo" role="img" aria-label="Beshara Builders" />
        <div className="inv-head">
          <b>INVOICE</b>
          <span>{inv.number}</span>
          <span className={`pill ${inv.status === "paid" ? "bc-done" : open ? "warn" : ""}`}>{LABEL[inv.status] ?? inv.status}</span>
        </div>
      </div>
      <div className="paper-to">
        <div><span>Bill to</span>{inv.bill_to.map((l, i) => <div key={i}>{l}</div>)}</div>
        <div><span>Project</span>{inv.project.map((l, i) => <div key={i}>{l}</div>)}</div>
        <div><span>Dates</span><div>Issued {day(inv.issued_on)}</div>{inv.due_on && <div>Due {day(inv.due_on)}</div>}</div>
      </div>
      {template.intro && <p className="inv-intro">{template.intro}</p>}
      <table className="pitems">
        <thead><tr><th>Description</th><th className="r">Amount</th></tr></thead>
        <tbody><tr><td><b>{inv.description.replace(/\s*\(JobTread [^)]*\)\s*$/, "") || "Payment"}</b>{inv.memo && <small>{inv.memo}</small>}</td><td className="r"><b>{usd(inv.amount)}</b></td></tr></tbody>
      </table>
      <div className="inv-totals">
        <div><span>Invoice total</span><b>{usd(inv.amount)}</b></div>
        {inv.payments.map((p, i) => <div key={i} className="paid"><span>Paid {day(p.paid_on)}{p.method ? ` · ${p.method}` : ""}</span><b>−{usd(p.amount)}</b></div>)}
        <div className="due"><span>Balance due</span><b>{usd(balance)}</b></div>
      </div>
      {open && (
        <div className="inv-pay">
          {inv.pay_link && <a className="btn" href={inv.pay_link} target="_blank" rel="noreferrer">Pay Online</a>}
          {template.howToPay && <p>{template.howToPay}</p>}
        </div>
      )}
      {!open && inv.status === "paid" && <p className="inv-thanks">Paid in full. Thank you.</p>}
      {template.terms && <p className="inv-terms">{template.terms}</p>}
    </article>
  );
}
