"use client";

import { useState, useTransition } from "react";
import { setCell } from "./actions";
import type { RoleColumn } from "@/lib/permissions";

type CellV = { on: boolean; locked: boolean; samePm: boolean } | null;
type Row = { key: string; group: string; label: string; detail: string; cells: Record<string, CellV> };

export default function RoleMatrix({ canEdit, columns, rows }: { canEdit: boolean; columns: { key: string; label: string }[]; rows: Row[] }) {
  const [state, setState] = useState(rows);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  const groups = [...new Set(rows.map((r) => r.group))];
  function flip(key: string, col: string, on: boolean) {
    setState((all) => all.map((r) => {
      if (r.key !== key) return r;
      const cells = { ...r.cells, [col]: { ...r.cells[col]!, on } };
      // "Same as PM" boxes follow the PM box.
      if (col === "pm") for (const c of ["senior", "precon"]) if (cells[c]?.samePm) cells[c] = { ...cells[c]!, on };
      return { ...r, cells };
    }));
    start(async () => {
      const r = await setCell(key, col as RoleColumn, on);
      if (r.error) { setMsg({ error: r.error }); setState((all) => all.map((x) => (x.key === key ? rows.find((y) => y.key === key)! : x))); }
      else setMsg({ ok: "Saved. It applies right away." });
    });
  }
  return (
    <div className="box otable-wrap">
      {msg.error && <p className="err" role="alert" style={{ margin: 12 }}>{msg.error}</p>}
      {msg.ok && !pending && <p className="ok" role="status" style={{ margin: 12 }}>{msg.ok}</p>}
      <table className="otable rmatrix">
        <thead>
          <tr><th>Permission</th>{columns.map((c) => <th key={c.key} className="c">{c.label}</th>)}</tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g}>
            <tr className="rm-group"><td colSpan={columns.length + 1}>{g}</td></tr>
            {state.filter((r) => r.group === g).map((r) => (
              <tr key={r.key}>
                <td><b>{r.label}</b><small>{r.detail}</small></td>
                {columns.map((c) => {
                  const cell = r.cells[c.key];
                  if (!cell) return <td key={c.key} className="c fine">—</td>;
                  const fixed = cell.locked || cell.samePm || !canEdit;
                  return (
                    <td key={c.key} className="c">
                      <label className={`rm-box ${cell.locked ? "locked" : ""}`} title={cell.locked ? "Fixed" : cell.samePm ? "Same as PM" : undefined}>
                        <input type="checkbox" checked={cell.on} disabled={fixed} onChange={(e) => flip(r.key, c.key, e.target.checked)} aria-label={`${r.label}: ${c.label}`} />
                        {cell.locked && <span aria-hidden="true">🔒</span>}
                        {cell.samePm && <small>same as PM</small>}
                      </label>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
