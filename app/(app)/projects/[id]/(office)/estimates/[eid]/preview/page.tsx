import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import ProposalDoc from "@/components/ProposalDoc";
import type { ClientCopy } from "@/lib/client-copy";
import { getBranding } from "@/lib/proposal-branding";
import { createClient } from "@/lib/supabase/server";
import { buildClientCopy } from "../../load";

// "iPhone · Safari" from the browser's description, for the signing record.
function deviceOf(ua: string) {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, br].filter(Boolean).join(" · ") || "Web browser";
}

// Exactly what the client sees: once sent (or signed), the copy they got;
// before that, what they'd get now. No costs or margins.
export default async function PreviewPage({ params }: { params: Promise<{ id: string; eid: string }> }) {
  const { id, eid } = await params;
  const supabase = await createClient();
  const { data: est } = await supabase.from("estimates").select("status, client_copy, signed_by_name, signed_at, signature, signed_ip, signed_from, sign_email, imported_note").eq("id", eid).eq("project_id", id).maybeSingle();
  const copy = est?.status !== "draft" && est?.client_copy ? (est.client_copy as ClientCopy) : await buildClientCopy(supabase, id, eid);
  if (!copy) notFound();
  return (
    <div className="page">
      <div className="clientnote no-print">
        <span>{est?.status === "draft" ? "Client preview: this is what the client will see and sign. Costs and margins are never shown." : "The copy the client received."}</span>
        <span style={{ display: "flex", gap: 8 }}>
          <PrintButton />
          <Link className="linkbtn" href={`/projects/${id}/estimates/${eid}`}>Back</Link>
        </span>
      </div>
      <ProposalDoc copy={copy} look={await getBranding()}>
        {est?.status === "approved" ? (
          <div className="signedbox">
            {est.signature && <img src={est.signature} alt={`Signature of ${est.signed_by_name}`} />}
            <div>
              <b>Signed by {est.signed_by_name}</b>
              {est.signed_at && <small>{new Date(est.signed_at).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/New_York" })} (Eastern)</small>}
              {est.imported_note ? <small>{est.imported_note}</small> : <small className="no-print">Signed electronically{est.sign_email ? ` from the link sent to ${est.sign_email}` : ""}{est.signed_ip ? ` · IP ${est.signed_ip}` : ""}{est.signed_from ? ` · ${deviceOf(est.signed_from)}` : ""}</small>}
            </div>
          </div>
        ) : (
          <div className="paper-sign">The client signs here in OnSite once you send it.</div>
        )}
      </ProposalDoc>
    </div>
  );
}
