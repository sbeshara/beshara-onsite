"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Todo = { id: string; text: string; assignee_id: string | null; due_on: string | null; done_at: string | null; done_by: string | null; position: number };
export type Note = { id: string; author_id: string | null; body: string; pinned: boolean; created_at: string; updated_at: string; note_todos: Todo[] };
type Draft = { text: string; assignee_id: string; due_on: string };

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const nyToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export default function Notes({ projectId, notes, team, names, meId, admin, readOnly }: {
  projectId: string; notes: Note[]; team: { id: string; name: string }[]; names: Record<string, string>; meId: string; admin: boolean; readOnly: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [todos, setTodos] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [list, setList] = useState(notes);
  const [filter, setFilter] = useState<"all" | "mine" | "open">("all");

  async function post() {
    const lines = todos.filter((t) => t.text.trim());
    if (!body.trim() && !lines.length) return setError("Write a note or add a to-do.");
    setBusy(true);
    setError("");
    const { data, error } = await supabase.from("job_notes").insert({ project_id: projectId, body: body.trim() }).select("id").single();
    if (!error && data && lines.length) {
      await supabase.from("note_todos").insert(lines.map((t, i) => ({ note_id: data.id, project_id: projectId, text: t.text.trim(), assignee_id: t.assignee_id || null, due_on: t.due_on || null, position: i })));
    }
    setBusy(false);
    if (error) return setError("Couldn't post the note. Try again.");
    setBody("");
    setTodos([]);
    router.refresh();
  }
  async function tick(n: Note, t: Todo) {
    const now = t.done_at ? null : new Date().toISOString();
    const patch = (fn: (x: Todo) => Todo) => setList((all) => all.map((x) => (x.id === n.id ? { ...x, note_todos: x.note_todos.map((y) => (y.id === t.id ? fn(y) : y)) } : x)));
    patch((y) => ({ ...y, done_at: now, done_by: now ? meId : null }));
    const { error } = await supabase.from("note_todos").update({ done_at: now, done_by: now ? meId : null }).eq("id", t.id);
    if (error) { patch(() => t); setError("Couldn't update that to-do. Try again."); }
  }
  async function addTodo(n: Note, d: Draft) {
    if (!d.text.trim()) return;
    const { data, error } = await supabase.from("note_todos").insert({ note_id: n.id, project_id: projectId, text: d.text.trim(), assignee_id: d.assignee_id || null, due_on: d.due_on || null, position: n.note_todos.length }).select("id, text, assignee_id, due_on, done_at, done_by, position").single();
    if (error || !data) return setError("Couldn't add the to-do. Try again.");
    setList((all) => all.map((x) => (x.id === n.id ? { ...x, note_todos: [...x.note_todos, data as Todo] } : x)));
  }
  async function removeNote(n: Note) {
    if (!confirm("Delete this note and its to-dos?")) return;
    setList((all) => all.filter((x) => x.id !== n.id));
    await supabase.from("job_notes").delete().eq("id", n.id);
  }
  async function pin(n: Note) {
    setList((all) => all.map((x) => (x.id === n.id ? { ...x, pinned: !x.pinned } : x)));
    await supabase.from("job_notes").update({ pinned: !n.pinned }).eq("id", n.id);
  }
  const shown = list.filter((n) => filter === "all" || (filter === "open" ? n.note_todos.some((t) => !t.done_at) : n.note_todos.some((t) => t.assignee_id === meId && !t.done_at) || n.author_id === meId));

  return (
    <div className="page">
      <p className="fine" style={{ marginTop: 0 }}>Team only: clients never see notes. Add to-dos to a note and assign them; anyone on the job can check them off.</p>
      {!readOnly && (
        <section className="ocard note-new">
          <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a note for the team…" aria-label="Note" />
          {todos.map((t, i) => (
            <TodoRow key={i} d={t} team={team} onChange={(d) => setTodos((all) => all.map((x, n) => (n === i ? d : x)))} onRemove={() => setTodos((all) => all.filter((_, n) => n !== i))} />
          ))}
          {error && <p className="err" role="alert">{error}</p>}
          <div className="actions" style={{ justifyContent: "space-between" }}>
            <button className="textbtn" type="button" onClick={() => setTodos((all) => [...all, { text: "", assignee_id: "", due_on: "" }])}>+ Add a to-do</button>
            <button className="btn" disabled={busy} onClick={post}>{busy ? "Posting…" : "Post note"}</button>
          </div>
        </section>
      )}
      <div className="chips" role="group" aria-label="Show">
        <button className="chip" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All notes</button>
        <button className="chip" aria-pressed={filter === "open"} onClick={() => setFilter("open")}>Open to-dos</button>
        <button className="chip" aria-pressed={filter === "mine"} onClick={() => setFilter("mine")}>Mine</button>
      </div>
      {shown.map((n) => (
        <article key={n.id} className={`note ${n.pinned ? "pinned" : ""}`}>
          <header>
            <span><b>{(n.author_id && names[n.author_id]) || "Someone"}</b> · {when(n.created_at)}{n.pinned && <span className="pill">Pinned</span>}</span>
            {!readOnly && (
              <span className="note-acts">
                <button className="textbtn" onClick={() => pin(n)}>{n.pinned ? "Unpin" : "Pin"}</button>
                {(n.author_id === meId || admin) && <button className="textbtn" onClick={() => removeNote(n)}>Delete</button>}
              </span>
            )}
          </header>
          {n.body && <p className="note-body">{n.body}</p>}
          {n.note_todos.length > 0 && (
            <ul className="todos">
              {n.note_todos.map((t) => {
                const late = !t.done_at && t.due_on && t.due_on < nyToday();
                return (
                  <li key={t.id} className={t.done_at ? "done" : ""}>
                    <input type="checkbox" checked={!!t.done_at} disabled={readOnly} onChange={() => tick(n, t)} aria-label={t.text} />
                    <span className="todo-t">{t.text}</span>
                    {t.assignee_id && <span className={`todo-who ${t.assignee_id === meId ? "me" : ""}`}>{t.assignee_id === meId ? "You" : names[t.assignee_id] ?? "Someone"}</span>}
                    {t.due_on && <span className={`todo-due ${late ? "late" : ""}`}>Due {day(t.due_on)}</span>}
                    {t.done_at && <span className="todo-done">✓ {t.done_by === meId ? "You" : (t.done_by && names[t.done_by]) || ""} · {when(t.done_at)}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {!readOnly && <AddTodo team={team} onAdd={(d) => addTodo(n, d)} />}
        </article>
      ))}
      {!shown.length && <p className="empty">{list.length ? "Nothing here." : "No notes yet."}</p>}
    </div>
  );
}

function TodoRow({ d, team, onChange, onRemove }: { d: Draft; team: { id: string; name: string }[]; onChange: (d: Draft) => void; onRemove: () => void }) {
  return (
    <div className="todo-row">
      <span aria-hidden="true">☐</span>
      <input value={d.text} onChange={(e) => onChange({ ...d, text: e.target.value })} placeholder="To-do" aria-label="To-do" />
      <select value={d.assignee_id} onChange={(e) => onChange({ ...d, assignee_id: e.target.value })} aria-label="Assign to">
        <option value="">Anyone</option>
        {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input type="date" value={d.due_on} onChange={(e) => onChange({ ...d, due_on: e.target.value })} aria-label="Due" />
      <button type="button" className="ei-x" onClick={onRemove} aria-label="Remove to-do">×</button>
    </div>
  );
}

function AddTodo({ team, onAdd }: { team: { id: string; name: string }[]; onAdd: (d: Draft) => void }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Draft>({ text: "", assignee_id: "", due_on: "" });
  if (!open) return <button className="textbtn note-addtodo" onClick={() => setOpen(true)}>+ To-do</button>;
  return (
    <div className="note-addtodo">
      <TodoRow d={d} team={team} onChange={setD} onRemove={() => setOpen(false)} />
      <button className="btn ghost" onClick={() => { onAdd(d); setD({ text: "", assignee_id: "", due_on: "" }); setOpen(false); }}>Add</button>
    </div>
  );
}
