"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Camera from "@/components/Camera";
import { createClient } from "@/lib/supabase/client";

// The trades on site that day, each with what they did and how many people.
export const TRADES = ["Daily Labor", "Demo", "Framing", "Drywall", "Electrical", "Plumbing", "HVAC", "Fire / Sprinkler", "Low Voltage / IT", "Flooring", "Tile", "Cabinetry / Millwork", "Painting", "Doors & Hardware", "Glass", "Roofing", "Concrete", "Cleaning", "Inspection", "Delivery", "Other"];
export type Entry = { trade: string; people: number | null; notes: string };
export type Log = {
  id: string; log_date: string; author_id: string | null; author: string; notes: string; weather: string; crew: string; entries: Entry[]; created_at: string;
  photos: { id: string; path: string; url: string }[];
};

const nyToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

// Daily logs for one job: write today's (notes, weather, who was on site,
// photos from the in-app camera), and read back the history.
export default function DailyLogs({ projectId, logs, meId, admin, readOnly, startNew }: { projectId: string; logs: Log[]; meId: string; admin: boolean; readOnly: boolean; startNew: boolean }) {
  const [editing, setEditing] = useState<string | null>(startNew && !readOnly ? "new" : null);
  const [open, setOpen] = useState<string | null>(null); // photo being viewed
  const today = nyToday();
  const loggedToday = logs.some((l) => l.log_date === today);
  return (
    <div className="page">
      <div className="otools" style={{ justifyContent: "space-between" }}>
        <p className="fine" style={{ margin: 0 }}>{loggedToday ? "Today's log is in." : "No log yet today."} Team only: clients never see daily logs.</p>
        {!readOnly && editing !== "new" && <button className="btn" onClick={() => setEditing("new")}>+ Today&apos;s daily log</button>}
      </div>
      {editing === "new" && <LogForm projectId={projectId} onDone={() => setEditing(null)} />}
      {logs.map((l) =>
        editing === l.id ? (
          <LogForm key={l.id} projectId={projectId} log={l} onDone={() => setEditing(null)} />
        ) : (
          <article key={l.id} className="dlog">
            <header>
              <div>
                <h3>{dayLabel(l.log_date)}</h3>
                <small>{l.author} · {time(l.created_at)}{l.weather ? ` · ${l.weather}` : ""}</small>
              </div>
              {!readOnly && (l.author_id === meId || admin) && <button className="textbtn" onClick={() => setEditing(l.id)}>Edit</button>}
            </header>
            {l.entries.length > 0 && (
              <ul className="dlog-trades">
                {l.entries.map((e, i) => (
                  <li key={i}><b>{e.trade}</b>{e.people ? <span className="dlog-ppl">{e.people} {e.people === 1 ? "person" : "people"}</span> : null}{e.notes && <span>{e.notes}</span>}</li>
                ))}
                {l.entries.some((e) => e.people) && <li className="dlog-total"><b>On site</b><span className="dlog-ppl">{l.entries.reduce((n, e) => n + (e.people ?? 0), 0)} people</span></li>}
              </ul>
            )}
            {l.crew && <p className="dlog-crew"><b>On site:</b> {l.crew}</p>}
            {l.notes && <p className="dlog-notes">{l.notes}</p>}
            {l.photos.length > 0 && (
              <div className="dlog-photos">
                {l.photos.map((p) => (
                  <button key={p.id} className="dlog-ph" onClick={() => setOpen(p.url)} aria-label="Open photo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </article>
        ),
      )}
      {!logs.length && editing !== "new" && <p className="empty">No daily logs yet.</p>}
      {open && (
        <div className="modal-bg" role="presentation" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open} alt="" className="dlog-big" />
        </div>
      )}
    </div>
  );
}

function LogForm({ projectId, log, onDone }: { projectId: string; log?: Log; onDone: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [date, setDate] = useState(log?.log_date ?? nyToday());
  const [weather, setWeather] = useState(log?.weather ?? "");
  const [crew] = useState(log?.crew ?? "");
  const [entries, setEntries] = useState<Entry[]>(log?.entries?.length ? log.entries : [{ trade: "Daily Labor", people: null, notes: "" }]);
  const setEntry = (i: number, patch: Partial<Entry>) => setEntries((all) => all.map((e, n) => (n === i ? { ...e, ...patch } : e)));
  const people = entries.reduce((n, e) => n + (e.people ?? 0), 0);
  const [notes, setNotes] = useState(log?.notes ?? "");
  const [kept, setKept] = useState(log?.photos ?? []);
  const [added, setAdded] = useState<{ blob: Blob; url: string }[]>([]);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setError("");
    const lines = entries.filter((e) => e.notes.trim() || e.people).map((e) => ({ trade: e.trade, people: e.people || null, notes: e.notes.trim() }));
    if (!notes.trim() && !lines.length && !added.length && !kept.length) return setError("Add what a trade did, a note or a photo. Even \"Quiet day, nothing on site\" counts.");
    setBusy("Saving…");
    try {
      let id = log?.id;
      const fields = { log_date: date, weather: weather.trim(), crew: crew.trim(), notes: notes.trim(), entries: lines };
      if (id) {
        const { error } = await supabase.from("daily_logs").update(fields).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("daily_logs").insert({ ...fields, project_id: projectId }).select("id").single();
        if (error || !data) throw error ?? new Error("no id");
        id = data.id as string;
      }
      // Photos taken out while editing.
      const removed = (log?.photos ?? []).filter((p) => !kept.some((k) => k.id === p.id));
      if (removed.length) {
        await supabase.storage.from("daily-logs").remove(removed.map((p) => p.path));
        await supabase.from("daily_log_photos").delete().in("id", removed.map((p) => p.id));
      }
      for (const [n, a] of added.entries()) {
        setBusy(`Uploading photo ${n + 1} of ${added.length}…`);
        const path = `${projectId}/${id}/${crypto.randomUUID()}.jpg`;
        const { error: up } = await supabase.storage.from("daily-logs").upload(path, a.blob, { contentType: a.blob.type || "image/jpeg" });
        if (up) throw up;
        const { error: row } = await supabase.from("daily_log_photos").insert({ log_id: id, project_id: projectId, storage_path: path });
        if (row) throw row;
      }
      added.forEach((a) => URL.revokeObjectURL(a.url));
      onDone();
      router.refresh();
    } catch {
      setError("Couldn't save the log. Check your connection and try again; nothing you typed is lost.");
    } finally {
      setBusy("");
    }
  }
  async function remove() {
    if (!log || !confirm("Delete this daily log and its photos?")) return;
    setBusy("Deleting…");
    if (log.photos.length) await supabase.storage.from("daily-logs").remove(log.photos.map((p) => p.path));
    const { error } = await supabase.from("daily_logs").delete().eq("id", log.id);
    setBusy("");
    if (error) return setError("Couldn't delete it. Try again.");
    onDone();
    router.refresh();
  }

  return (
    <section className="ocard dlog-form">
      <h2>{log ? "Edit daily log" : "Today's daily log"}</h2>
      <div className="row2">
        <label className="field">Date<input type="date" value={date} max={nyToday()} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">Weather<input value={weather} onChange={(e) => setWeather(e.target.value)} placeholder="e.g. Sunny, 45°F" /></label>
      </div>
      <div className="trades">
        <div className="trades-h"><span>Trade</span><span># People</span><span>What they did</span><span /></div>
        {entries.map((e, i) => (
          <div key={i} className="trade-row">
            <select value={e.trade} onChange={(ev) => setEntry(i, { trade: ev.target.value })} aria-label="Trade">
              {TRADES.map((t) => <option key={t}>{t}</option>)}
            </select>
            <input type="number" min={0} inputMode="numeric" value={e.people ?? ""} onChange={(ev) => setEntry(i, { people: ev.target.value === "" ? null : Math.max(0, Math.round(Number(ev.target.value))) })} placeholder={e.trade === "Daily Labor" ? "How many" : "Optional"} aria-label="Number of people" />
            <textarea rows={1} value={e.notes} onChange={(ev) => setEntry(i, { notes: ev.target.value })} placeholder={e.trade === "Daily Labor" ? "e.g. Cleanup, moved material to 2nd floor" : `What ${e.trade.toLowerCase()} did today`} aria-label="What they did" />
            <button type="button" className="ei-x" onClick={() => setEntries((all) => all.filter((_, n) => n !== i))} aria-label="Remove this trade">×</button>
          </div>
        ))}
        <div className="trades-f">
          <button type="button" className="textbtn" onClick={() => setEntries((all) => [...all, { trade: "Framing", people: null, notes: "" }])}>+ Add a trade</button>
          {people > 0 && <span className="fine">{people} {people === 1 ? "person" : "people"} on site</span>}
        </div>
      </div>
      <label className="field">Other notes<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Deliveries, inspections, issues, what's next." /></label>
      <div className="dlog-photos">
        {kept.map((p) => (
          <span key={p.id} className="dlog-ph edit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" />
            <button onClick={() => setKept((all) => all.filter((x) => x.id !== p.id))} aria-label="Remove photo">×</button>
          </span>
        ))}
        {added.map((a, i) => (
          <span key={a.url} className="dlog-ph edit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.url} alt="" />
            <button onClick={() => { URL.revokeObjectURL(a.url); setAdded((all) => all.filter((_, n) => n !== i)); }} aria-label="Remove photo">×</button>
          </span>
        ))}
        <button className="dlog-cam" onClick={() => setCamera(true)}><span aria-hidden="true">📷</span> Take photos</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button className="btn" disabled={!!busy} onClick={save}>{busy || (log ? "Save changes" : "Post daily log")}</button>
        <button className="btn ghost" disabled={!!busy} onClick={onDone}>Cancel</button>
        {log && <button className="textbtn" style={{ marginLeft: "auto", color: "#B3261E" }} disabled={!!busy} onClick={remove}>Delete log</button>}
      </div>
      {camera && (
        <Camera
          onClose={() => setCamera(false)}
          onDone={(blobs) => { setAdded((all) => [...all, ...blobs.map((b) => ({ blob: b, url: URL.createObjectURL(b) }))]); setCamera(false); }}
        />
      )}
    </section>
  );
}
