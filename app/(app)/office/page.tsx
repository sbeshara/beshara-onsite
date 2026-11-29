import Link from "next/link";
import { statusClass } from "@/lib/office";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Jobs · Beshara OnSite" };

// Sections by status, like JobTread: what's being built first, then the
// pipeline, then leads; finished and lost jobs start folded.
const SECTIONS: { status: string; open: boolean; note?: string }[] = [
  { status: "Construction", open: true },
  { status: "Permitting", open: true },
  { status: "Preconstruction", open: true },
  { status: "Approved", open: true },
  { status: "Estimating", open: true, note: "Lead" },
  { status: "New Lead", open: true, note: "Lead" },
  { status: "On Hold", open: false, note: "Lead" },
  { status: "Complete", open: false },
  { status: "Closed Lost", open: false },
];

type Row = {
  id: string;
  name: string;
  town: string;
  status: string;
  job_number: string | null;
  job_type: string | null;
  status_changed_at: string;
  customers: { id: string; name: string } | null;
};

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, name, town, status, job_number, job_type, status_changed_at, customers(id, name)")
    .order("job_number", { ascending: false, nullsFirst: false })
    .limit(1000);
  let rows = (data ?? []) as unknown as Row[];
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => [r.name, r.town, r.job_number, r.customers?.name].some((v) => v?.toLowerCase().includes(needle)));
  }

  return (
    <div className="page">
      <div className="page-h otools" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>Jobs</h1>
          <p>Every job and lead, by status. A job shows up in a client&apos;s OnSite once you invite them from the job.</p>
        </div>
        <Link className="btn" href="/office/jobs/new">+ New lead</Link>
      </div>
      <form className="otools">
        <input className="osearch" name="q" defaultValue={q} placeholder="Search by name, customer, number or town" aria-label="Search jobs" />
        {q && <Link className="textbtn" href="/office">Clear</Link>}
      </form>
      {SECTIONS.map(({ status, open, note }) => {
        const list = rows.filter((r) => r.status === status);
        if (!list.length) return null;
        return (
          <details key={status} className="jobsec" open={open || !!q}>
            <summary>
              <span className={statusClass(status)}>{status}</span>
              {note && <span className="fine">{note}</span>}
              <span className="pg-count">{list.length}</span>
            </summary>
            <div className="otable-wrap">
              <table className="otable">
                <thead>
                  <tr><th>Job</th><th>Customer</th><th>Type</th><th>Town</th><th className="r">In this status since</th></tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td><Link className="rowlink" href={`/projects/${r.id}`}>{r.job_number ? `${r.job_number} · ` : ""}{r.name}</Link></td>
                      <td>{r.customers ? <Link className="rowlink" style={{ fontWeight: 500 }} href={`/office/customers/${r.customers.id}`}>{r.customers.name}</Link> : <span className="fine">None</span>}</td>
                      <td>{r.job_type ?? ""}</td>
                      <td>{r.town}</td>
                      <td className="r fine">{new Date(r.status_changed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
      {!rows.length && <p className="empty">{q ? "Nothing matches that search." : "No jobs yet."}</p>}
    </div>
  );
}
