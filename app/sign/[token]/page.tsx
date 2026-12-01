import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import ProposalDoc from "@/components/ProposalDoc";
import type { ClientCopy } from "@/lib/client-copy";
import { getBranding } from "@/lib/proposal-branding";
import { createClient } from "@/lib/supabase/server";
import SignPad from "./SignPad";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review & Sign · Beshara Builders", robots: { index: false } };

type Doc = { id: string; status: string; kind: string; copy: ClientCopy; signed_at: string | null; signed_by_name: string | null; signature: string | null; declined_at: string | null };

// The page the "Review & Sign" email opens: the document in Beshara's look,
// then sign (draw a signature, type a name, agree) or decline. No login; the
// link itself is the key, and it only ever opens this one document.
export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("proposal_by_token", { p_token: token });
  const doc = data as Doc | null;
  if (!doc?.copy) notFound();
  if (doc.status === "pending") await supabase.rpc("view_by_token", { p_token: token });
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/New_York" });
  return (
    <main className="signpage">
      <div className="signpage-bar no-print">
        <span>{doc.status === "pending" ? `Please review your ${doc.kind.toLowerCase()} below, then sign at the bottom.` : doc.status === "approved" ? "Signed. Thank you. Keep a copy with Download PDF." : "This document was declined."}</span>
        <PrintButton />
      </div>
      <ProposalDoc copy={doc.copy} look={await getBranding()}>
        {doc.status === "approved" ? (
          <div className="signedbox">
            {doc.signature && <img src={doc.signature} alt={`Signature of ${doc.signed_by_name}`} />}
            <div><b>Signed by {doc.signed_by_name}</b>{doc.signed_at && <small>{when(doc.signed_at)} (Eastern)</small>}<small>Signed electronically.</small></div>
          </div>
        ) : doc.status === "denied" ? (
          <div className="paper-sign">Declined{doc.declined_at ? ` on ${when(doc.declined_at)}` : ""}. Beshara Builders will follow up.</div>
        ) : (
          <SignPad token={token} kind={doc.kind} total={doc.copy.total} />
        )}
      </ProposalDoc>
    </main>
  );
}
