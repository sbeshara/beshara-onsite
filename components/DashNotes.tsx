"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Todo = { id: string; text: string; due_on: string | null; project_id: string; job: string };
type Note = { id: string; body: string; project_id: string; job: string; author: string; created_at: string; open: number };

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const nyToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// The dashboard's Notes & To-Dos: write a note on any job (optionally a to-do
// for someone), tick off what's assigned to you, and see the team's latest
// notes. Team only; clients never see notes.
export default function DashNotes({ todos: initialTodos, notes, jobs, team, meId, readOnly }: {
  todos: Todo[]; notes: Note[]; jobs: { id: string; name: string }[]; team: { id: string; name: string }[]; meId: string; readOnly: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [todos, setTodos] = useState(initialTodos);
  const [job, setJob] = useState(jobs[0]?.id ?? "");
  const [body, setBody] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  async function post() {
    if (!job) return setMsg({ error: "Pick the job." });
    if (!body.trim()) return setMsg({ error: "Write the note." });
    setBusy(true);
    setMsg({});
    const asTodo = !!assignee;
    const { data, error } = await supabase.from("job_notes").insert({ project_id: job, body: asTodo ? "" : body.trim() }).select("id").single();
    if (!error && data && asTodo) {
      await supabase.from("note_todos").insert({ note_id: data.id, project_id: job, text: body.trim(), assignee_id: assignee === "anyone" ? null : assignee, due_on: due || null, position: 0 });
    }
    setBusy(false);
    if (error) return setMsg({ error: "Couldn't post it. Try again." });
    setBody("");
    setDue("");
    setAssignee("");
    setMsg({ ok: asTodo ? "To-do added." : "Note posted." });
    router.refresh();
  }
  async function tick(t: Todo) {
    setTodos((all) => all.filter((x) => x.id !== t.id));
    const { error } = await supabase.from("note_todos").update({ done_at: new Date().toISOString(), done_by: meId }).eq("id", t.id);
    if (error) { setTodos((all) => [t, ...all]); setMsg({ error: "Couldn't check that off. Try again." }); }
  }

  return (
    <section>
      <div className="sec-h"><h2>Notes &amp; To-Dos</h2><span>Team only</span></div>
      <div className="box dnotes">
        {!readOnly && jobs.length > 0 && (
          <div className="dnotes-new">
            <div className="dnotes-row">
              <select value={job} onChange={(e) => setJob(e.target.value)} aria-label="Job">
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
              </select>
              <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Make it a to-do for">
                <option value="">Just a note</option>
                <option value="anyone">To-do for anyone</option>
                {team.map((t) => <option key={t.id} value={t.id}>To-do for {t.id === meId ? "me" : t.name}</option>)}
              </select>
              {assignee && <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due" />}
            </div>
            <div className="dnotes-row">
              <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={assignee ? "What needs doing?" : "Write a note for the team…"} aria-label="Note" />
              <button className="btn" disabled={busy} onClick={post}>{busy ? "Posting…" : assignee ? "Add to-do" : "Post"}</button>
            </div>
            {msg.error && <p className="err">{msg.error}</p>}
            {msg.ok && <p className="ok">{msg.ok}</p>}
          </div>
        )}

        <div className="dash-sec"><span>Assigned to you</span><span className="pg-count">{todos.length}</span></div>
        {todos.length ? (
          <ul className="dnotes-list">
            {todos.map((t) => {
              const late = t.due_on && t.due_on < nyToday();
              return (
                <li key={t.id}>
                  <input type="checkbox" disabled={readOnly} onChange={() => tick(t)} aria-label={`Done: ${t.text}`} />
                  <Link href={`/projects/${t.project_id}/notes`}>
                    <span className="t">{t.job}</span>
                    <span className="s">{t.text}</span>
                  </Link>
                  {t.due_on && <span className={`todo-due ${late ? "late" : ""}`}>Due {day(t.due_on)}</span>}
                </li>
              );
            })}
          </ul>
        ) : <p className="fine dnotes-empty">Nothing assigned to you.</p>}

        <div className="dash-sec"><span>Latest notes</span></div>
        {notes.length ? (
          <ul className="act">
            {notes.map((n) => (
              <li key={n.id}>
                <Link href={`/projects/${n.project_id}/notes`}>
                  <span className="act-ic" aria-hidden="true">✎</span>
                  <span style={{ minWidth: 0 }}>
                    <span className="t"><b>{n.author}</b> · {n.job}{n.open ? ` · ${n.open} open to-do${n.open === 1 ? "" : "s"}` : ""}</span>
                    <span className="s dnotes-body">{n.body || "To-dos"}</span>
                  </span>
                  <span className="act-when">{ago(n.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="fine dnotes-empty">No notes yet. Write the first one above.</p>}
      </div>
    </section>
  );
}
