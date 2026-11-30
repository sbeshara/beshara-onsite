"use client";

import { useMemo, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { saveProposalLook } from "./actions";

type Look = { cover_url: string | null; band: string; accent: string; prepared_by: string[] };

// Office → Documents → Proposal look: the cover photo, the two color bands
// and the Prepared By block on every proposal, change order and additional scope.
export default function LookEditor({ look }: { look: Look }) {
  const supabase = useMemo(() => createClient(), []);
  const [l, setL] = useState(look);
  const [lines, setLines] = useState(look.prepared_by.join("\n"));
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();

  async function upload(f: File) {
    setBusy("Uploading…");
    setMsg({});
    const path = `cover-${Date.now()}.${(f.name.split(".").pop() || "jpg").toLowerCase()}`;
    const { error } = await supabase.storage.from("branding").upload(path, f, { contentType: f.type || "image/jpeg" });
    setBusy("");
    if (error) return setMsg({ error: "Couldn't upload that photo. Use a JPG or PNG under 10 MB." });
    setL({ ...l, cover_url: supabase.storage.from("branding").getPublicUrl(path).data.publicUrl });
  }
  const save = () => start(async () => setMsg(await saveProposalLook({ ...l, prepared_by: lines.split("\n") })));

  return (
    <div className="look">
      <div className="look-cover" style={l.cover_url ? { backgroundImage: `url("${l.cover_url}")` } : undefined}>
        {!l.cover_url && <span>No cover photo yet</span>}
      </div>
      <div className="form" style={{ maxWidth: "none" }}>
        <label className="btn ghost" style={{ justifySelf: "start", cursor: "pointer" }}>
          {busy || (l.cover_url ? "Change cover photo" : "Upload a cover photo")}
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        </label>
        <p className="fine">A wide photo of a finished job works best (about 1700 × 750 pixels).</p>
        <div className="row2">
          <label className="field">Dark band color<span className="look-color"><input type="color" value={l.band} onChange={(e) => setL({ ...l, band: e.target.value })} /><input value={l.band} onChange={(e) => setL({ ...l, band: e.target.value })} /></span></label>
          <label className="field">Light band color<span className="look-color"><input type="color" value={l.accent} onChange={(e) => setL({ ...l, accent: e.target.value })} /><input value={l.accent} onChange={(e) => setL({ ...l, accent: e.target.value })} /></span></label>
        </div>
        <label className="field">Prepared By (one line each: name, company, phone, email, address)<textarea rows={5} value={lines} onChange={(e) => setLines(e.target.value)} /></label>
        {msg.error && <p className="err">{msg.error}</p>}
        {msg.ok && <p className="ok">{msg.ok}</p>}
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button className="btn" disabled={pending || !!busy} onClick={save}>{pending ? "Saving…" : "Save proposal look"}</button>
        </div>
        <p className="fine">Each document template keeps its own intro (on the cover) and terms (Allowances, Inclusions, Exclusions, Terms and Conditions…). Edit those on each template. Already-sent documents keep the look until they&apos;re resent.</p>
      </div>
    </div>
  );
}
