"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useChatPane } from "@/components/ChatPane";
import { useRouter } from "next/navigation";
import { FILES_BUCKET, roleLabel } from "@/lib/constants";
import { dayLabel, guessFolder, isImage, shortDate, storagePath, timeLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { isTeamRole, type Chat, type FileRow, type Message, type Profile, type Role } from "@/lib/types";
import Avatar, { CompanyAvatar } from "./Avatar";
import Composer from "./Composer";
import { DocIcon, LockIcon, PeopleIcon } from "./Icons";
import MessageBody from "./MessageBody";

type Props = {
  chat: Chat;
  initialMessages: Message[];
  initialUrls: Record<string, string>;
  people: Record<string, Profile>;
  me: { id: string; role: Role };
  clientNames: string[];
  readOnly?: boolean;
  hadUnread?: boolean;
};

const SELECT = "*, files(*)";

export default function Thread({ chat, initialMessages, initialUrls, people, me, clientNames, readOnly = false, hadUnread = false }: Props) {
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const [messages, setMessages] = useState(initialMessages);
  const [urls, setUrls] = useState(initialUrls);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [dropped, setDropped] = useState<File[]>([]);
  const takeDropped = useCallback(() => setDropped([]), []);
  const listRef = useRef<HTMLDivElement>(null);
  const pane = useChatPane();

  // Selections & Finishes: the client approves each photo the team posts.
  const selections = /selection/i.test(chat.name);
  async function answer(fileId: string, choice: "approved" | "declined" | null) {
    const patch = (fn: (f: FileRow) => FileRow) => setMessages((all) => all.map((m) => ({ ...m, files: (m.files ?? []).map((f) => (f.id === fileId ? fn(f) : f)) })));
    const before = messages.flatMap((m) => m.files ?? []).find((f) => f.id === fileId);
    patch((f) => ({ ...f, approval: choice, approval_by: choice ? me.id : null, approval_at: choice ? new Date().toISOString() : null }));
    const { error } = await supabase.rpc("set_file_approval", { p_file: fileId, p_choice: choice });
    if (error) {
      if (before) patch(() => before);
      setError(error.message || "Couldn't save your answer. Try again.");
    }
  }

  const urlsRef = useRef(urls);
  urlsRef.current = urls;

  const sign = useCallback(
    async (files: FileRow[]) => {
      const missing = files.map((f) => f.storage_path).filter((p) => !urlsRef.current[p]);
      if (!missing.length) return;
      const { data } = await supabase.storage.from(FILES_BUCKET).createSignedUrls(missing, 3600);
      const add: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) add[d.path] = d.signedUrl;
      setUrls((u) => ({ ...u, ...add }));
    },
    [supabase],
  );

  const reload = useCallback(async () => {
    const { data } = await supabase.from("messages").select(SELECT).eq("chat_id", chat.id).order("created_at", { ascending: false }).limit(200);
    if (!data) return;
    const next = (data as Message[]).reverse();
    setMessages(next);
    sign(next.flatMap((m) => m.files ?? []));
  }, [supabase, chat.id, sign]);

  // Live updates: new messages in this chat, and attachments landing a moment later.
  useEffect(() => {
    const channel = supabase
      .channel(`chat-${chat.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `chat_id=eq.${chat.id}` }, () => reload())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "files", filter: `project_id=eq.${chat.project_id}` }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, chat.id, chat.project_id, reload]);

  // Opening a search result lands on that message; otherwise start at the newest.
  const jumpedRef = useRef(false);
  useEffect(() => {
    const target = !jumpedRef.current && window.location.hash.startsWith("#m-") ? document.getElementById(window.location.hash.slice(1)) : null;
    if (target) {
      jumpedRef.current = true;
      target.scrollIntoView({ block: "center" });
      target.classList.add("flash");
      return;
    }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);
  // Going full screen (or back) keeps the newest message in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [pane.expanded]);

  // Opening a chat (or seeing a new message arrive in it) marks it read,
  // which clears its unread dot and keeps it out of the email digest.
  const refreshedRef = useRef(false);
  useEffect(() => {
    // A chat that isn't on screen (a phone showing just the list) isn't read yet.
    if (readOnly || !listRef.current?.offsetParent) return;
    supabase
      .from("chat_reads")
      .upsert({ user_id: me.id, chat_id: chat.id, last_read_at: new Date().toISOString() }, { onConflict: "user_id,chat_id" })
      .then(() => {
        if (hadUnread && !refreshedRef.current) {
          refreshedRef.current = true;
          router.refresh();
        }
      });
  }, [supabase, me.id, chat.id, messages.length, readOnly, hadUnread, router]);

  // Posts a message (HTML from the editor), the pictures placed in its text,
  // and its attachments.
  async function send(body: string, files: File[], inline: { id: string; file: File }[]): Promise<boolean> {
    if (readOnly || (!body.trim() && !files.length && !inline.length)) return false;
    setError("");
    // Pictures in the text are uploaded first so the message can point at them.
    let html = body.trim();
    const pictures: { name: string; path: string; file: File }[] = [];
    for (const { id, file } of inline) {
      const name = file.name && !/^image\.\w+$/i.test(file.name) ? file.name : `Picture ${pictures.length + 1}.${(file.type.split("/")[1] || "png").replace("jpeg", "jpg")}`;
      const path = storagePath(chat.project_id, name);
      const up = await supabase.storage.from(FILES_BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        setError("A picture in your message didn't upload. Check your connection and try again.");
        return false;
      }
      pictures.push({ name, path, file });
      html = html.replace(new RegExp(`<img[^>]*data-pending="${id}"[^>]*>`), `<img data-path="${path}">`);
    }
    const { data: msg, error: msgErr } = await supabase
      .from("messages")
      .insert({ chat_id: chat.id, author_id: me.id, body: html })
      .select("id")
      .single();
    if (msgErr || !msg) {
      setError("Your message didn't send. Check your connection and try again.");
      return false;
    }
    for (const p of pictures) {
      await supabase.from("files").insert({
        project_id: chat.project_id,
        message_id: msg.id,
        name: p.name,
        storage_path: p.path,
        size_bytes: p.file.size,
        mime_type: p.file.type || null,
        folder: "Photos",
        is_internal: chat.is_internal,
        uploaded_by: me.id,
      });
    }
    let failed = 0;
    for (const file of files) {
      const path = storagePath(chat.project_id, file.name);
      const up = await supabase.storage.from(FILES_BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        failed++;
        continue;
      }
      const { error: rowErr } = await supabase.from("files").insert({
        project_id: chat.project_id,
        message_id: msg.id,
        name: file.name,
        storage_path: path,
        size_bytes: file.size,
        mime_type: file.type || null,
        folder: guessFolder(file.name),
        is_internal: chat.is_internal,
        uploaded_by: me.id,
      });
      if (rowErr) failed++;
    }
    if (failed) setError(`${failed} file${failed > 1 ? "s" : ""} didn't upload. Try attaching ${failed > 1 ? "them" : "it"} again.`);
    await reload();
    router.refresh(); // updates the chat list preview and the Files count
    return true;
  }

  const team = isTeamRole(me.role);
  const names = clientNames.join(" and ") || "The client";
  let lastDay = "";

  return (
    <div
      className={`thread ${team ? (chat.is_internal ? "team-int" : "team-cli") : ""} ${dragging ? "drop" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        // The writing box already took this drop (pictures go in the text).
        const taken = e.nativeEvent.defaultPrevented;
        e.preventDefault();
        setDragging(false);
        if (!readOnly && !taken) setDropped([...e.dataTransfer.files]);
      }}
    >
      <div className="msgs" ref={listRef} aria-live="polite">
        {/* Only the team sees which chats the client can read; clients never hear about Internal Only. */}
        {team &&
          (chat.is_internal ? (
            <div className="banner int"><LockIcon /><span><b>Internal Only.</b> {names} can&apos;t see this chat.</span></div>
          ) : (
            <div className="banner cli"><PeopleIcon /><span><b>Client-visible.</b> {names} {clientNames.length > 1 ? "see" : "sees"} everything posted here.</span></div>
          ))}
        {messages.length === 0 && <div className="empty">No messages yet. Post the first one below.</div>}
        {messages.map((m) => {
          const day = dayLabel(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          const company = m.posted_as === "company";
          const who = company ? null : (m.author_id && people[m.author_id]) || null;
          const name = company ? "Beshara Builders" : who ? who.full_name || who.email : m.imported_author || "Former member";
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {showDay && <div className="day">{day}</div>}
              <div className="msg" id={`m-${m.id}`}>
                {company ? <CompanyAvatar /> : <Avatar id={m.author_id ?? name} name={name} url={who?.avatar_url} />}
                <div style={{ minWidth: 0 }}>
                  <div className="who">
                    <b>{name}</b>
                    {who && <span className="role">{roleLabel(who)}</span>}
                    {who && !isTeamRole(who.role) && <span className="tagc">Client</span>}
                    <time>{m.source_id ? `${shortDate(m.created_at)}, ${timeLabel(m.created_at)}` : timeLabel(m.created_at)}</time>
                    {m.source_id && <span className="tag-bc" title="Brought over from Basecamp">Basecamp</span>}
                  </div>
                  {m.body && (selections && !chat.is_internal && m.body.includes("data-path=") && who && isTeamRole(who.role) ? (
                    // Selections & Finishes: each photo in the text gets its own Yes / No, right where it sits.
                    splitAtPhotos(m.body).map((part, i) => {
                      if (part.kind === "html") return part.html.trim() ? <MessageBody key={i} text={part.html} urls={urls} /> : null;
                      const f = (m.files ?? []).find((x) => x.storage_path === part.path);
                      const url = urls[part.path];
                      return (
                        <div key={i} className="phwrap inline">
                          {url && (
                            <a className="phbtn" href={url} target="_blank" rel="noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={url} alt={f?.name ?? "Photo"} loading="lazy" />
                            </a>
                          )}
                          {f && <Approval file={f} isClient={me.role === "client"} canAnswer={me.role === "client" && !readOnly} who={f.approval_by ? people[f.approval_by]?.full_name : undefined} onAnswer={(choice) => answer(f.id, choice)} />}
                        </div>
                      );
                    })
                  ) : (
                    <MessageBody text={m.body} urls={urls} />
                  ))}
                  {(m.files ?? []).filter((f) => !m.body.includes(`data-path="${f.storage_path}"`)).map((f) => {
                    const url = urls[f.storage_path];
                    const uploader = f.uploaded_by ? people[f.uploaded_by] : undefined;
                    const needsOk = selections && !chat.is_internal && !!uploader && isTeamRole(uploader.role);
                    return isImage(f.mime_type, f.name) && url ? (
                      <div key={f.id} className={needsOk ? "phwrap" : undefined} style={needsOk ? undefined : { display: "contents" }}>
                        <a className="phbtn" href={url} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={f.name} loading="lazy" />
                          <span>{f.name}</span>
                        </a>
                        {needsOk && <Approval file={f} isClient={me.role === "client"} canAnswer={me.role === "client" && !readOnly} who={f.approval_by ? people[f.approval_by]?.full_name : undefined} onAnswer={(choice) => answer(f.id, choice)} />}
                      </div>
                    ) : (
                      <a key={f.id} className="attach" href={url} target="_blank" rel="noreferrer">
                        <DocIcon />
                        {f.name}
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {readOnly ? (
        <div className="compose"><div className="hint">Client view: this is what the client sees. Exit client view to post.</div></div>
      ) : (
      <Composer
        internal={chat.is_internal}
        placeholder={chat.is_internal ? "Write to the team…" : "Write a message…"}
        error={error}
        hint={
          chat.is_internal
            ? "Internal chat. The client won't see this, or anything you attach."
            : me.role === "client"
              ? "Your Beshara team sees everything here."
              : clientNames.length
                ? `${names} will see this message.`
                : "The client will see this message."
        }
        onPost={async (html, files, inline) => {
          const ok = await send(html, files, inline);
          if (ok) pane.collapse();
          return ok;
        }}
        onFocus={pane.expand}
        dropped={dropped}
        onDroppedTaken={takeDropped}
      />
      )}
    </div>
  );
}

// Yes / No on a Selections & Finishes photo. The client answers; the team sees the answer.
function Approval({ file, isClient, canAnswer, who, onAnswer }: { file: FileRow; isClient: boolean; canAnswer: boolean; who?: string; onAnswer: (choice: "approved" | "declined" | null) => void }) {
  const when = file.approval_at ? shortDate(file.approval_at) : "";
  // The team sees the answer; the client (or the team previewing as them) sees the buttons.
  if (!isClient) {
    return (
      <div className={`appbar ${file.approval ?? "wait"}`}>
        {file.approval === "approved" ? `✓ Approved${who ? ` by ${who}` : ""}${when ? ` · ${when}` : ""}` : file.approval === "declined" ? `✕ Not approved${who ? ` by ${who}` : ""}${when ? ` · ${when}` : ""}` : "Waiting for the client's approval"}
      </div>
    );
  }
  return (
    <div className="appbar ask" role="group" aria-label={`Approve ${file.name}?`}>
      <span>Approve this?</span>
      <button disabled={!canAnswer} className={file.approval === "approved" ? "on yes" : "yes"} aria-pressed={file.approval === "approved"} onClick={() => onAnswer(file.approval === "approved" ? null : "approved")}>✓ Yes</button>
      <button disabled={!canAnswer} className={file.approval === "declined" ? "on no" : "no"} aria-pressed={file.approval === "declined"} onClick={() => onAnswer(file.approval === "declined" ? null : "declined")}>✕ No</button>
    </div>
  );
}

// A message's HTML split around its photos (block-level <img data-path>), so
// each photo can be shown with its own Yes / No in place.
function splitAtPhotos(html: string): ({ kind: "html"; html: string } | { kind: "photo"; path: string })[] {
  const out: ({ kind: "html"; html: string } | { kind: "photo"; path: string })[] = [];
  const re = /<img[^>]*data-path="([^"]+)"[^>]*>/g;
  let last = 0;
  for (const m of html.matchAll(re)) {
    out.push({ kind: "html", html: html.slice(last, m.index) });
    out.push({ kind: "photo", path: m[1] });
    last = (m.index ?? 0) + m[0].length;
  }
  out.push({ kind: "html", html: html.slice(last) });
  return out;
}
