"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkPaymentsNow, createInvoice, disconnectQuickBooks, markInvoiceSent, recordManualPayment, removeManualPayment, sendInvoice, setStepReached, updateInvoiceTemplate, voidInvoice, type Result } from "./actions";

export function StepReached({ stepId, projectId, reached }: { stepId: string; projectId: string; reached: boolean }) {
  const [pending, start] = useTransition();
  const [r, setR] = useState<Result>({});
  return (
    <>
      <button className={reached ? "textbtn" : "linkbtn"} disabled={pending} onClick={() => start(async () => setR(await setStepReached(stepId, projectId, !reached)))}>
        {reached ? "Undo" : "Mark reached"}
      </button>
      {r.error && <small className="err">{r.error}</small>}
    </>
  );
}

export function InvoiceButton(props: { projectId: string; estimateId?: string; stepId?: string; amount: number; description: string; email: string; label?: string; canSend: boolean }) {
  const [open, setOpen] = useState(false);
  if (!props.canSend) return null;
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)} style={{ padding: "6px 12px", fontSize: 13 }}>{props.label ?? "Create invoice"}</button>
      {open && <InvoiceDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function InvoiceDialog({ projectId, estimateId, stepId, amount, description, email, onClose }: { projectId: string; estimateId?: string; stepId?: string; amount: number; description: string; email: string; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<Result, FormData>(async (p, f) => {
    const r = await createInvoice(p, f);
    if (r.ok) router.refresh();
    return r;
  }, {});
  const due = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
  return (
    <div className="modal-bg" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="New invoice" style={{ maxWidth: 520 }}>
        <h2 style={{ fontFamily: "var(--f-display)", fontWeight: 500 }}>New invoice</h2>
        {state.ok ? (
          <>
            <p className="ok">{state.ok}</p>
            <div className="actions"><button className="btn" onClick={onClose}>Done</button></div>
          </>
        ) : (
          <form className="form" action={action} style={{ maxWidth: "none" }}>
            <input type="hidden" name="project_id" value={projectId} />
            {estimateId && <input type="hidden" name="estimate_id" value={estimateId} />}
            {stepId && <input type="hidden" name="step_id" value={stepId} />}
            <label className="field">For<input name="description" defaultValue={description} /></label>
            <div className="row2">
              <label className="field">Amount<input name="amount" inputMode="decimal" defaultValue={amount.toFixed(2)} /></label>
              <label className="field">Due<input name="due_on" type="date" defaultValue={due} /></label>
            </div>
            <label className="field">Email it to<input name="email_to" type="email" defaultValue={email} required /></label>
            <label className="field">Note on the invoice<textarea name="memo" rows={2} placeholder="Optional, e.g. thank you for your business" /></label>
            <p className="fine"><b>Send through QuickBooks:</b> QuickBooks emails it with the Pay Online link (card or ACH), and the payment marks it paid here on its own.<br /><b>Save, I&apos;ll send the PDF:</b> for a bank or loan. Open the invoice, Download PDF, email it yourself, then Mark sent, and Record payment when the money comes in.</p>
            {state.error && <p className="err" role="alert">{state.error}</p>}
            <div className="actions">
              <button className="btn ghost" type="button" onClick={onClose}>Cancel</button>
              <button className="btn ghost" type="submit" name="send" value="0" disabled={pending}>Save, I&apos;ll send the PDF</button>
              <button className="btn" type="submit" name="send" value="1" disabled={pending}>{pending ? "Working…" : "Send through QuickBooks"}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function InvoiceRowActions({ id, status, inQbo, canSend, balance = 0 }: { id: string; status: string; inQbo: boolean; canSend: boolean; balance?: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [r, setR] = useState<Result>({});
  const [paying, setPaying] = useState(false);
  if (!canSend) return null;
  const run = (fn: () => Promise<Result>) => start(async () => { const x = await fn(); setR(x); if (x.ok) router.refresh(); });
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      {status === "draft" && <button className="linkbtn" disabled={pending} onClick={() => run(() => sendInvoice(id))}>{pending ? "Sending…" : "Send"}</button>}
      {status === "draft" && <button className="textbtn" disabled={pending} onClick={() => run(() => markInvoiceSent(id))} title="Sent another way (by hand or your own email)">Mark sent</button>}
      {status === "draft" && !inQbo && <button className="textbtn" disabled={pending} onClick={() => run(() => voidInvoice(id))}>Void</button>}
      {(status === "sent" || status === "partial") && <button className="textbtn" disabled={pending} onClick={() => run(() => sendInvoice(id))}>Resend</button>}
      {status !== "paid" && status !== "void" && <button className="textbtn" disabled={pending} onClick={() => setPaying(true)}>Record payment</button>}
      {r.error && <small className="err">{r.error}</small>}
      {paying && <PaymentDialog balance={balance} onClose={() => setPaying(false)} onSave={(amount, date, method) => run(async () => { const x = await recordManualPayment(id, amount, date, method); if (x.ok) setPaying(false); return x; })} busy={pending} error={r.error} />}
    </span>
  );
}

// Cash, check or a wire received outside QuickBooks.
function PaymentDialog({ balance, onClose, onSave, busy, error }: { balance: number; onClose: () => void; onSave: (amount: number, date: string, method: string) => void; busy: boolean; error?: string }) {
  const [amount, setAmount] = useState(balance > 0 ? balance.toFixed(2) : "");
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }));
  const [method, setMethod] = useState("Check");
  const [ref, setRef] = useState("");
  return (
    <div className="modal-bg" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Record a payment">
        <h2>Record a payment</h2>
        <p className="fine">For money received outside QuickBooks. The invoice shows as paid (or partly paid) right away, and the client sees it on their invoice.</p>
        <div className="form" style={{ maxWidth: "none" }}>
          <div className="row2">
            <label className="field">Amount<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="field">Received<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <div className="row2">
            <label className="field">How<select value={method} onChange={(e) => setMethod(e.target.value)}>{["Check", "Bank loan / financing", "Wire / ACH", "Cash", "Card", "Other"].map((m) => <option key={m}>{m}</option>)}</select></label>
            <label className="field">{method === "Check" ? "Check number" : method.startsWith("Bank") ? "Bank or loan reference" : "Note"}<input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" /></label>
          </div>
          {error && <p className="err">{error}</p>}
          <div className="actions">
            <button className="btn ghost" type="button" onClick={onClose}>Cancel</button>
            <button className="btn" type="button" disabled={busy} onClick={() => onSave(Number(amount.replace(/[$,\s]/g, "")), date, ref.trim() ? `${method} ${method === "Check" ? "#" : "· "}${ref.trim()}` : method)}>{busy ? "Saving…" : "Record payment"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RemovePayment({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="textbtn" disabled={pending} onClick={() => confirm("Remove this payment?") && start(async () => { await removeManualPayment(id); router.refresh(); })}>Remove</button>;
}

// Office → Invoicing: the wording every invoice carries.
export function TemplateEditor({ intro, howToPay, terms }: { intro: string; howToPay: string; terms: string }) {
  const [pending, start] = useTransition();
  const [r, setR] = useState<Result>({});
  const [t, setT] = useState({ intro, howToPay, terms });
  return (
    <div className="form" style={{ maxWidth: "none" }}>
      <label className="field">Note at the top<textarea rows={2} value={t.intro} onChange={(e) => setT({ ...t, intro: e.target.value })} /></label>
      <label className="field">How to pay (shown until it&apos;s paid)<textarea rows={3} value={t.howToPay} onChange={(e) => setT({ ...t, howToPay: e.target.value })} /></label>
      <label className="field">Terms at the bottom<textarea rows={3} value={t.terms} onChange={(e) => setT({ ...t, terms: e.target.value })} /></label>
      {r.error && <p className="err">{r.error}</p>}
      {r.ok && <p className="ok">{r.ok}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button className="btn" disabled={pending} onClick={() => start(async () => setR(await updateInvoiceTemplate(t.intro, t.howToPay, t.terms)))}>{pending ? "Saving…" : "Save template"}</button>
      </div>
    </div>
  );
}

export function QboControls({ connected, canManage }: { connected: boolean; canManage: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [r, setR] = useState<Result>({});
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      {connected && <button className="btn ghost" disabled={pending} onClick={() => start(async () => { const x = await checkPaymentsNow(); setR(x); router.refresh(); })}>{pending ? "Checking…" : "Check payments now"}</button>}
      {canManage && !connected && <a className="btn" href="/api/qbo/connect">Connect QuickBooks Online</a>}
      {canManage && connected && <button className="textbtn" disabled={pending} onClick={() => start(async () => { const x = await disconnectQuickBooks(); setR(x); router.refresh(); })}>Disconnect</button>}
      {r.error && <small className="err">{r.error}</small>}
      {r.ok && <small className="ok">{r.ok}</small>}
    </span>
  );
}
