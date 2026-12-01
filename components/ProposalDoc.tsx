import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import type { ClientCopy } from "@/lib/client-copy";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const usd0 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 });
export type ProposalLook = { cover_url: string | null; band: string; accent: string; prepared_by: string[] };
const PLAIN: ProposalLook = { cover_url: null, band: "#415A50", accent: "#D2DB9F", prepared_by: ["Beshara Builders"] };
const pad = (n: number) => String(n).padStart(2, "0");

// A proposal as the client reads and signs it (and the office's preview).
// Editorial layout: a full-bleed cover with the real logo, the scope as
// numbered sections, totals, the payment schedule as a milestone timeline,
// the terms, and the signature. The logo is always the logo image; the
// company name and tagline are never typed out.
export default function ProposalDoc({ copy, look = PLAIN, children }: { copy: ClientCopy; look?: ProposalLook; children?: React.ReactNode }) {
  const issued = new Date(copy.issued_on + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const title = copy.name.endsWith(copy.number) ? copy.name.replace(` ${copy.number}`, "") : copy.name;
  const showUnit = copy.groups.some((g) => g.items.some((it) => it.unit_price !== undefined));
  const showTotal = copy.groups.some((g) => g.items.some((it) => it.total !== undefined));
  const showQty = copy.groups.some((g) => g.items.some((it) => it.qty !== undefined));
  const forLines = [...copy.prepared_for, ...(copy.prepared_for_details ?? [])];
  return (
    <article className="pz" style={{ "--band": look.band, "--accent": look.accent } as React.CSSProperties}>
      {/* Cover */}
      <section className="pz-cover">
        <div className="pz-photo" style={look.cover_url ? { backgroundImage: `url("${look.cover_url}")` } : undefined}>
          <span className="pz-logo" role="img" aria-label="Beshara Builders" />
        </div>
        <div className="pz-title">
          <p className="pz-eyebrow">{title} <span>·</span> {copy.number}</p>
          <h1>{copy.project[0] ?? copy.name}</h1>
          <i className="pz-rule" aria-hidden="true" />
          {copy.intro && <div className="pz-intro md"><ReactMarkdown remarkPlugins={[remarkBreaks]}>{copy.intro}</ReactMarkdown></div>}
          <div className="pz-who">
            <div><small>Prepared for</small>{forLines.map((l, i) => <span key={i}>{l}</span>)}</div>
            <div><small>Prepared by</small>{look.prepared_by.map((l, i) => <span key={i}>{l}</span>)}</div>
            <div><small>Date</small><span>{issued}</span>{copy.due_days ? <span>Valid {copy.due_days} days</span> : null}</div>
          </div>
        </div>
      </section>

      {/* Scope */}
      <section className="pz-body">
        <header className="pz-head">
          <span className="pz-logo sm" role="img" aria-label="Beshara Builders" />
          <span>{title} {copy.number}</span>
        </header>
        <p className="pz-eyebrow dark">The work</p>
        <h2 className="pz-h">Scope of Work</h2>
        {copy.groups.map((g, gi) => (
          <div key={gi} className="pz-group">
            <div className="pz-gh">
              <span className="pz-num">{pad(gi + 1)}</span>
              <div className="pz-gname">
                <h3>{g.name}</h3>
                {g.description && <p>{g.description}</p>}
                {g.display && <p className="pz-display">{g.display}</p>}
              </div>
              {!g.hide_total && <b className="pz-gtotal">{usd(g.total)}</b>}
            </div>
            {g.items.length > 0 && (
              <table className="pz-items">
                {(showQty || showUnit || showTotal) && (
                  <thead><tr><th>Item</th>{showQty && <th className="r">Qty</th>}{showUnit && <th className="r">Unit price</th>}{showTotal && <th className="r">Amount</th>}</tr></thead>
                )}
                <tbody>
                  {g.items.map((it, i) => (
                    <tr key={i}>
                      <td><span>{it.name}</span>{it.description && <small>{it.description}</small>}</td>
                      {showQty && <td className="r">{it.qty ?? ""}</td>}
                      {showUnit && <td className="r">{it.unit_price !== undefined ? usd(it.unit_price) : ""}</td>}
                      {showTotal && <td className="r">{it.total !== undefined ? usd(it.total) : ""}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))}

        <div className="pz-total">
          <div>
            <small>Project total</small>
            {copy.price_line && <span>{copy.price_line}</span>}
          </div>
          <b>{usd(copy.total)}</b>
        </div>

        {copy.steps.length > 0 && (
          <>
            <p className="pz-eyebrow dark">How it&apos;s paid</p>
            <h2 className="pz-h">Payment Schedule</h2>
            <ol className="pz-steps">
              {copy.steps.map((s, i) => (
                <li key={i}>
                  <i aria-hidden="true" />
                  <span className="pz-pct">{s.percent}%</span>
                  <b>{s.name}</b>
                  <span className="pz-amt">{usd0(s.amount)}</span>
                </li>
              ))}
            </ol>
          </>
        )}

        {copy.terms && (
          <>
            <p className="pz-eyebrow dark">The fine print</p>
            <h2 className="pz-h">Terms</h2>
            <div className="pz-terms md"><ReactMarkdown remarkPlugins={[remarkBreaks]}>{copy.terms}</ReactMarkdown></div>
          </>
        )}

        <div className="pz-accept">
          <p className="pz-eyebrow dark">Acceptance</p>
          <p className="pz-accept-line">The above specifications, costs, and terms are hereby accepted.</p>
          {children}
        </div>
      </section>
    </article>
  );
}
