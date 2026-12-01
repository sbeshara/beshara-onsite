import type { InvoiceTemplate } from "@/lib/invoice-template";
import type { ProposalLook } from "./ProposalDoc";

export type InvoiceView = {
  number: string; description: string; amount: number; status: string; issued_on: string; due_on: string | null; memo: string;
  paid_total: number; pay_link: string | null; payments: { amount: number; paid_on: string; method: string | null }[];
  bill_to: string[]; project: string[];
};
const usd = (n: number) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const LABEL: Record<string, string> = { draft: "Draft", sent: "Open", partial: "Partly paid", paid: "Paid", void: "Void" };
const PLAIN: ProposalLook = { cover_url: null, band: "#415A50", accent: "#D2DB9F", prepared_by: ["Beshara Builders"] };

// An invoice as the client sees it (and the office's preview): the same look
// as the proposals, toned down: a short photo header with the logo, then one
// amount due for a payment step, payments, the balance and how to pay.
export default function InvoiceDoc({ inv, template, look = PLAIN }: { inv: InvoiceView; template: InvoiceTemplate; look?: ProposalLook }) {
  const balance = Math.max(0, Number(inv.amount) - Number(inv.paid_total));
  const open = inv.status !== "paid" && inv.status !== "void" && balance > 0.005;
  return (
    <article className="pz iz" style={{ "--band": look.band, "--accent": look.accent } as React.CSSProperties}>
      <header className="iz-head">
        <div className="iz-photo" style={look.cover_url ? { backgroundImage: `url("${look.cover_url}")` } : undefined}>
          <span className="pz-logo" role="img" aria-label="Beshara Builders" />
        </div>
        <div className="iz-band">
          <div>
            <p className="pz-eyebrow">Invoice</p>
            <h1>{inv.number}</h1>
          </div>
          <span className={`iz-status ${inv.status}`}>{LABEL[inv.status] ?? inv.status}</span>
        </div>
      </header>

      <section className="iz-body">
        <div className="iz-who">
          <div><small>Bill to</small>{inv.bill_to.map((l, i) => <span key={i}>{l}</span>)}</div>
          <div><small>Project</small>{inv.project.map((l, i) => <span key={i}>{l}</span>)}</div>
          <div><small>Issued</small><span>{day(inv.issued_on)}</span>{inv.due_on && <><small className="iz-sub">Due</small><span>{day(inv.due_on)}</span></>}</div>
        </div>
        {template.intro && <p className="iz-intro">{template.intro}</p>}

        <table className="pz-items iz-items">
          <thead><tr><th>Description</th><th className="r">Amount</th></tr></thead>
          <tbody>
            <tr>
              <td><span>{inv.description.replace(/\s*\(JobTread [^)]*\)\s*$/, "") || "Payment"}</span>{inv.memo && <small>{inv.memo}</small>}</td>
              <td className="r">{usd(inv.amount)}</td>
            </tr>
            {inv.payments.map((p, i) => (
              <tr key={i} className="iz-paid">
                <td><span>Payment received</span><small>{day(p.paid_on)}{p.method ? ` · ${p.method}` : ""}</small></td>
                <td className="r">−{usd(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="pz-total">
          <div><small>{open ? "Balance due" : "Balance"}</small>{inv.due_on && open && <span>Due {day(inv.due_on)}</span>}</div>
          <b>{usd(balance)}</b>
        </div>

        {open && (
          <div className="iz-pay">
            {inv.pay_link && <a className="btn" href={inv.pay_link} target="_blank" rel="noreferrer">Pay Online</a>}
            {template.howToPay && <p>{template.howToPay}</p>}
          </div>
        )}
        {!open && inv.status === "paid" && <p className="iz-thanks">Paid in full. Thank you.</p>}
        {template.terms && <p className="iz-terms">{template.terms}</p>}
      </section>
    </article>
  );
}
