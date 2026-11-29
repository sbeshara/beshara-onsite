"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FILES_BUCKET } from "@/lib/constants";
import { fileExt, fileSize, guessFolder, isImage, shortDate, storagePath } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { isTeamRole, type FileRow, type Role } from "@/lib/types";
import { LockIcon, PeopleIcon, UploadIcon } from "./Icons";

type Item = FileRow & { chat_id: string | null };

type Props = {
  projectId: string;
  files: Item[];
  chats: { id: string; name: string; is_internal: boolean; imported: boolean }[];
  readOnly?: boolean;
  urls: Record<string, string>;
  names: Record<string, string>;
  me: { id: string; role: Role };
};

export default function FilesView({ projectId, files: initial, chats, urls, names, me, readOnly = false }: Props) {
  const router = useRouter();
  const team = isTeamRole(me.role);
  const [files, setFiles] = useState(initial);
  useEffect(() => setFiles(initial), [initial]);
  // One folder per chat (files posted there), plus "direct" for files uploaded on this tab.
  const [filter, setFilter] = useState<string>("all");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const chatName = Object.fromEntries(chats.map((c) => [c.id, c.name]));
  // Files from Basecamp get two folders (post attachments, and its Docs &
  // Files) rather than one per imported post.
  const importedChats = new Set(chats.filter((c) => c.imported).map((c) => c.id));
  // Archived files only show in the Archive folder; approved finishes also
  // collect in their own folder.
  const inFolder = (f: Item, id: string) =>
    id === "archive" ? !!f.archived_at :
    f.archived_at ? false :
    id === "approved" ? f.approval === "approved" :
    id === "all" ||
    (id === "direct" ? !f.chat_id && !f.source_folder : id === "bc-posts" ? !!f.chat_id && importedChats.has(f.chat_id) : id === "bc-files" ? !f.chat_id && !!f.source_folder : f.chat_id === id);
  const folders = [
    { id: "all", label: "All Files", kind: "all" },
    ...(files.some((f) => f.approval === "approved" && !f.archived_at) ? [{ id: "approved", label: "Approved Finishes", kind: "ok" }] : []),
    ...chats.filter((c) => !c.imported).map((c) => ({ id: c.id, label: c.name, kind: c.is_internal ? "int" : "cli" })),
    { id: "direct", label: "Uploaded Here", kind: "direct" },
    ...(importedChats.size ? [{ id: "bc-posts", label: "Basecamp Posts", kind: "bc" }] : []),
    ...(files.some((f) => !f.chat_id && f.source_folder) ? [{ id: "bc-files", label: "Basecamp Docs & Files", kind: "bc" }] : []),
    ...(files.some((f) => f.archived_at) ? [{ id: "archive", label: "Archive", kind: "arch" }] : []),
  ].map((g) => ({ ...g, count: files.filter((f) => inFolder(f, g.id)).length }));
  const inChat = chats.find((c) => c.id === filter);
  const list = files.filter((f) => inFolder(f, filter));

  async function upload(chosen: File[]) {
    if (!chosen.length) return;
    const supabase = createClient();
    setError("");
    let failed = 0;
    // Uploading into a chat's folder posts the files in that chat, so they
    // land in its folder with the chat's visibility.
    let messageId: string | null = null;
    if (inChat) {
      const { data: msg, error: msgErr } = await supabase.from("messages").insert({ chat_id: inChat.id, author_id: me.id, body: "" }).select("id").single();
      if (msgErr || !msg) {
        setError("Couldn't add files to that chat. Try again.");
        return;
      }
      messageId = msg.id;
    }
    for (const [i, file] of chosen.entries()) {
      setBusy(`Uploading ${i + 1} of ${chosen.length}…`);
      const path = storagePath(projectId, file.name);
      const up = await supabase.storage.from(FILES_BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        failed++;
        continue;
      }
      const { error } = await supabase.from("files").insert({
        project_id: projectId,
        message_id: messageId,
        name: file.name,
        storage_path: path,
        size_bytes: file.size,
        mime_type: file.type || null,
        folder: guessFolder(file.name),
        is_internal: inChat ? inChat.is_internal : team ? !share : false,
        uploaded_by: me.id,
      });
      if (error) failed++;
    }
    setBusy("");
    if (failed) setError(`${failed} file${failed > 1 ? "s" : ""} didn't upload. Try again.`);
    router.refresh();
  }

  async function archive(f: Item, on: boolean) {
    const at = on ? new Date().toISOString() : null;
    setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, archived_at: at } : x)));
    const { error } = await createClient().from("files").update({ archived_at: at }).eq("id", f.id);
    if (error) {
      setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, archived_at: f.archived_at ?? null } : x)));
      setError("Couldn't move that file. Try again.");
    }
  }

  async function toggle(f: Item) {
    const next = !f.is_internal;
    setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, is_internal: next } : x)));
    const { error } = await createClient().from("files").update({ is_internal: next }).eq("id", f.id);
    if (error) {
      setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, is_internal: f.is_internal } : x)));
      setError("Couldn't change who sees that file. Try again.");
    }
  }

  return (
    <div className="files">
      <div className="folders" aria-label="Folders">
        {folders.map((g) => (
          <button key={g.id} type="button" className={`folder ${g.kind}`} aria-pressed={g.id === filter} onClick={() => setFilter(g.id)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6.5h6l2 2h10V19H3z" />
            </svg>
            <span className="fl-name">{g.label}</span>
            <span className="fl-count">{g.count === 1 ? "1 file" : `${g.count} files`}</span>
          </button>
        ))}
      </div>
      <div className="fbar">
        <span className="fl-where">
          {inChat ? (
            <>
              Files posted in <b>{inChat.name}</b>
              {team && (inChat.is_internal ? " · team only" : " · the client sees these")}
            </>
          ) : filter === "direct" ? (
            "Files uploaded on this tab"
          ) : filter === "bc-posts" ? (
            "Attachments from Basecamp Message Board posts"
          ) : filter === "bc-files" ? (
            "Basecamp Docs & Files, with their original folders"
          ) : filter === "approved" ? (
            "Finishes the client approved in Selections & Finishes"
          ) : filter === "archive" ? (
            "Archived files, out of the way. Restore one to put it back."
          ) : (
            "Every file on this project"
          )}
        </span>
        {team && !inChat && (
          <label className="share">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} /> Share uploads with client
          </label>
        )}
        {!readOnly && (
        <label className="btn" style={{ cursor: "pointer" }}>
          <UploadIcon />
          {busy || (inChat ? `Upload to ${inChat.name}` : "Upload")}
          <input
            type="file"
            multiple
            hidden
            disabled={!!busy}
            onChange={(e) => {
              const chosen = [...(e.target.files ?? [])];
              e.target.value = "";
              upload(chosen);
            }}
          />
        </label>
        )}
      </div>
      {error && <p className="err" style={{ padding: "8px 16px 0" }}>{error}</p>}
      <div className="ftable-wrap">
        {list.length ? (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>From</th>
                <th className="col-by">Added By</th>
                <th className="col-date">Date</th>
                <th className="col-size">Size</th>
                {team && <th>Who Sees It</th>}
                {team && !readOnly && <th />}
              </tr>
            </thead>
            <tbody>
              {list.map((f) => {
                const url = urls[f.storage_path];
                return (
                  <tr key={f.id}>
                    <td>
                      <a className="fname" href={url} target="_blank" rel="noreferrer">
                        {isImage(f.mime_type, f.name) && url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className="mini" src={url} alt="" loading="lazy" />
                        ) : (
                          <span className="ext">{fileExt(f.name)}</span>
                        )}
                        <span>{f.name}</span>
                      </a>
                    </td>
                    <td>
                      {f.chat_id ? chatName[f.chat_id] ?? "Chat" : f.source_folder ? `Basecamp · ${f.source_folder}` : "Files Tab"}
                      {f.approval && <small className={`appr ${f.approval}`}>{f.approval === "approved" ? "✓ Approved" : "✕ Not approved"}{f.approval_by && names[f.approval_by] ? ` by ${names[f.approval_by]}` : ""}{f.approval_at ? ` · ${shortDate(f.approval_at)}` : ""}</small>}
                    </td>
                    <td className="col-by">{(f.uploaded_by && names[f.uploaded_by]) || ""}</td>
                    <td className="num col-date">{shortDate(f.created_at)}</td>
                    <td className="num col-size">{fileSize(f.size_bytes)}</td>
                    {team && (
                      <td>
                        <button type="button" className={`vis ${f.is_internal ? "int" : "cli"}`} title="Click to change" onClick={() => toggle(f)}>
                          {f.is_internal ? <><LockIcon />Team Only</> : <><PeopleIcon />Client + Team</>}
                        </button>
                      </td>
                    )}
                    {team && !readOnly && (
                      <td><button type="button" className="textbtn" onClick={() => archive(f, !f.archived_at)}>{f.archived_at ? "Restore" : "Archive"}</button></td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="empty">
            {inChat ? `Nothing in ${inChat.name} yet. Attachments posted in that chat land here, or use Upload.` : "No files yet. Attachments posted in any chat show up here automatically, or use Upload."}
          </div>
        )}
      </div>
    </div>
  );
}
