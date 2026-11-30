"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Camera from "@/components/Camera";
import { FILES_BUCKET } from "@/lib/constants";
import { storagePath } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export type Punch = {
  id: string; title: string; location: string; photo_path: string | null; photo_url: string | null; created_by: string | null; by: string; from_client: boolean;
  done_at: string | null; done_by: string | null; done_by_name: string; created_at: string; position: number;
};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function PunchList({ projectId, items: initial, team, meId, readOnly }: { projectId: string; items: Punch[]; team: boolean; meId: string; readOnly: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const openItems = items.filter((i) => !i.done_at);
  const done = items.filter((i) => i.done_at);
  const pct = items.length ? Math.round((done.length / items.length) * 100) : 0;

  async function add() {
    if (!title.trim()) return setError("Describe the item.");
    setBusy(true);
    setError("");
    let photo_path: string | null = null;
    if (photo) {
      // The photo is a project file, so it shows in Files too and the client can open it.
      const path = storagePath(projectId, `Punch list ${new Date().toISOString().slice(0, 10)}.jpg`);
      const up = await supabase.storage.from(FILES_BUCKET).upload(path, photo.blob, { contentType: photo.blob.type || "image/jpeg" });
      if (!up.error) {
        await supabase.from("files").insert({ project_id: projectId, name: `Punch list: ${title.trim().slice(0, 60)}.jpg`, storage_path: path, size_bytes: photo.blob.size, mime_type: photo.blob.type || "image/jpeg", folder: "Photos", is_internal: false, uploaded_by: meId });
        photo_path = path;
      }
    }
    const { data, error } = await supabase.from("punch_items").insert({ project_id: projectId, title: title.trim(), location: location.trim(), photo_path, position: items.length }).select("id").single();
    setBusy(false);
    if (error || !data) return setError("Couldn't add it. Try again.");
    setTitle("");
    setPhoto(null);
    router.refresh();
  }
  async function toggle(it: Punch) {
    const now = it.done_at ? null : new Date().toISOString();
    setItems((all) => all.map((x) => (x.id === it.id ? { ...x, done_at: now, done_by: now ? meId : null, done_by_name: now ? "You" : "" } : x)));
    const { error } = await supabase.from("punch_items").update({ done_at: now, done_by: now ? meId : null }).eq("id", it.id);
    if (error) { setItems((all) => all.map((x) => (x.id === it.id ? it : x))); setError("Couldn't update it. Try again."); }
  }
  async function remove(it: Punch) {
    if (!confirm(`Remove "${it.title}" from the punch list?`)) return;
    setItems((all) => all.filter((x) => x.id !== it.id));
    await supabase.from("punch_items").delete().eq("id", it.id);
  }

  const row = (it: Punch) => (
    <li key={it.id} className={`punch-i ${it.done_at ? "done" : ""}`}>
      <label className="punch-check">
        <input type="checkbox" checked={!!it.done_at} disabled={!team || readOnly} onChange={() => toggle(it)} aria-label={it.done_at ? "Mark not done" : "Mark done"} />
      </label>
      <div className="punch-main">
        <b>{it.title}</b>
        <small>{[it.location, it.from_client ? `Added by ${it.by} (client)` : it.by ? `Added by ${it.by}` : "", day(it.created_at)].filter(Boolean).join(" · ")}</small>
        {it.done_at && <small className="punch-done">✓ Done {day(it.done_at)}{it.done_by_name ? ` by ${it.done_by_name}` : ""}</small>}
      </div>
      {it.photo_url && (
        <button className="punch-ph" onClick={() => setOpen(it.photo_url)} aria-label="Open photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.photo_url} alt="" />
        </button>
      )}
      {!readOnly && (team || (it.created_by === meId && !it.done_at)) && <button className="ei-x" onClick={() => remove(it)} aria-label={`Remove ${it.title}`}>×</button>}
    </li>
  );

  return (
    <div className="page">
      <div className="punch-top">
        <div>
          <h2>Punch List</h2>
          <p className="fine">{team ? "The final walkthrough items, shared with the client. Check each off as it's finished; the client sees it right away." : "Everything left to finish before your space is complete. Your Beshara team checks each item off as it's done. Notice something? Add it below."}</p>
        </div>
        {items.length > 0 && (
          <div className="punch-prog" aria-label={`${done.length} of ${items.length} done`}>
            <b>{done.length} of {items.length} done</b>
            <span className="punch-bar"><i style={{ width: `${pct}%` }} /></span>
          </div>
        )}
      </div>
      {!readOnly && (
        <div className="punch-add">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={team ? "e.g. Touch up paint by the front desk" : "What needs attention?"} aria-label="Item" onKeyDown={(e) => e.key === "Enter" && add()} />
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where (e.g. Op 3)" aria-label="Location" onKeyDown={(e) => e.key === "Enter" && add()} />
          {photo ? (
            <span className="punch-ph sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="" />
              <button onClick={() => { URL.revokeObjectURL(photo.url); setPhoto(null); }} aria-label="Remove photo">×</button>
            </span>
          ) : (
            <button className="btn ghost" type="button" onClick={() => setCamera(true)}>📷 Photo</button>
          )}
          <button className="btn" disabled={busy} onClick={add}>{busy ? "Adding…" : "Add"}</button>
        </div>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <ul className="punch-list box">
        {openItems.map(row)}
        {!openItems.length && <li className="empty">{items.length ? "Everything is done. 🎉" : "No punch list items yet."}</li>}
      </ul>
      {done.length > 0 && (
        <details className="tucked">
          <summary>Done <span className="pg-count">{done.length}</span></summary>
          <ul className="punch-list">{done.map(row)}</ul>
        </details>
      )}
      {camera && <Camera onClose={() => setCamera(false)} onDone={(blobs) => { if (blobs[0]) setPhoto({ blob: blobs[0], url: URL.createObjectURL(blobs[0]) }); setCamera(false); }} />}
      {open && (
        <div className="modal-bg" role="presentation" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open} alt="" className="dlog-big" />
        </div>
      )}
    </div>
  );
}
