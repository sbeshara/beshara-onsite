import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import type { ClientCopy } from "@/lib/client-copy";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export type ProposalLook = { cover_url: string | null; band: string; accent: string; prepared_by: string[] };
const PLAIN: ProposalLook = { cover_url: null, band: "#415A50", accent: "#D2DB9F", prepared_by: ["Beshara Builders"] };

// A proposal as the client reads and signs it (and the office's preview),
// laid out like Beshara's proposals: a cover with the photo, intro and who
// it's for and from; then the scope by cost group with each line item, the
// totals, the payment schedule, the terms, and the signature.
export default function ProposalDoc({ copy, look = PLAIN, children }: { copy: ClientCopy; look?: ProposalLook; children?: React.ReactNode }) {
  const issued = new Date(copy.issued_on + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const showUnit = copy.groups.some((g) => g.items.some((it) => it.unit_price !== undefined));
  const showTotal = copy.groups.some((g) => g.items.some((it) => it.total !== undefined));
  const showQty = copy.groups.some((g) => g.items.some((it) => it.qty !== undefined));
  return (
    <article className="prop" style={{ "--band": look.band, "--accent": look.accent } as React.CSSProperties}>
      {/* Cover */}
      <section className="prop-cover">
        <div className="prop-hero" style={look.cover_url ? { backgroundImage: `url("${look.cover_url}")` } : undefined}>
          <span className="prop-mark" role="img" aria-label="Beshara Builders, Healthcare Construction Management" />
        </div>
        <div className="prop-band">
          <h1>{copy.project[0] ?? copy.name}</h1>
          <h2>{copy.name}{copy.name.endsWith(copy.number) ? "" : ` ${copy.number}`}</h2>
          {copy.intro && <div className="prop-intro md"><ReactMarkdown remarkPlugins={[remarkBreaks]}>{copy.intro}</ReactMarkdown></div>}
        </div>
        <div className="prop-who">
          <div><b>Prepared By</b>{look.prepared_by.map((l, i) => <span key={i}>{l}</span>)}</div>
          <div><b>Prepared For</b>{[...copy.prepared_for, ...(copy.prepared_for_details ?? [])].map((l, i) => <span key={i}>{l}</span>)}{!copy.prepared_for_details?.length && copy.project.slice(1).map((l, i) => <span key={`p${i}`}>{l}</span>)}</div>
        </div>
      </section>

      {/* Scope */}
      <section className="prop-body">
        <header className="prop-head">
          <span className="prop-mark sm" role="img" aria-label="Beshara Builders, Healthcare Construction Management" />
          <div>
            <b>{copy.name}{copy.name.endsWith(copy.number) ? "" : ` ${copy.number}`}</b>
            <small>Issued {issued}{copy.due_days ? ` · Due in ${copy.due_days} days` : ""}</small>
          </div>
        </header>
        <table className="prop-table">
          <thead>
            <tr><th>Description</th>{showQty && <th className="c">Qty</th>}{showUnit && <th className="r">Unit price</th>}<th className="r">Total</th></tr>
          </thead>
          {copy.groups.map((g, gi) => (
            <tbody key={gi}>
              <tr className="prop-g">
                <td colSpan={1 + Number(showQty) + Number(showUnit)}>
                  <b>{g.name}</b>
                  {g.description && <span className="prop-gdesc">{g.description}</span>}
                  {g.display && <span className="prop-gdesc">{g.display}</span>}
                </td>
                <td className="r"><b>{g.hide_total ? "" : usd(g.total)}</b></td>
              </tr>
              {g.items.map((it, i) => (
                <tr key={i} className="prop-i">
                  <td>
                    <span>{it.name}</span>
                    {it.description && <small>{it.description}</small>}
                  </td>
                  {showQty && <td className="c">{it.qty ?? ""}</td>}
                  {showUnit && <td className="r">{it.unit_price !== undefined ? usd(it.unit_price) : ""}</td>}
                  <td className="r">{it.total !== undefined ? usd(it.total) : ""}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        <div className="prop-totals">
          <div><span>Subtotal</span><b>{usd(copy.total)}</b></div>
          <div><span>Tax</span><b>{usd(0)}</b></div>
          <div className="t"><span>Total{copy.price_line && <small>{copy.price_line}</small>}</span><b>{usd(copy.total)}</b></div>
        </div>

        {copy.steps.length > 0 && (
          <>
            <h3 className="prop-h">Payment schedule</h3>
            <table className="prop-sched">
              <thead><tr><th>Name</th><th className="r">Amount</th></tr></thead>
              <tbody>{copy.steps.map((s, i) => <tr key={i}><td>{s.name} <span className="fine">({s.percent}%)</span></td><td className="r">{usd(s.amount)}</td></tr>)}</tbody>
            </table>
          </>
        )}
        {copy.terms && <div className="prop-terms md"><ReactMarkdown remarkPlugins={[remarkBreaks]}>{copy.terms}</ReactMarkdown></div>}
        <div className="prop-accept">
          <p>The above specifications, costs, and terms are hereby accepted.</p>
          {children}
        </div>
      </section>
    </article>
  );
}
