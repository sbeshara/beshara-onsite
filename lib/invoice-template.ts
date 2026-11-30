import "server-only";
import { createAdminClient } from "./supabase/admin";

// The wording on every invoice: a short note at the top, how to pay (shown
// until it's paid), and terms at the bottom. Edited on Office → Invoicing.
export type InvoiceTemplate = { intro: string; howToPay: string; terms: string };
export const DEFAULT_TEMPLATE: InvoiceTemplate = {
  intro: "Thank you for building with Beshara Builders. This invoice is for the payment step below.",
  howToPay: "Pay online with a card or bank transfer using the Pay Online button. To pay by check, make it payable to Beshara Builders and mail it to our office, writing the invoice number on the memo line.",
  terms: "Payment is due by the due date shown. Please contact us with any questions about this invoice.",
};
const KEY = "invoice_template";

export async function getInvoiceTemplate(): Promise<InvoiceTemplate> {
  const { data } = await createAdminClient().from("app_settings").select("value").eq("key", KEY).maybeSingle();
  try {
    return { ...DEFAULT_TEMPLATE, ...(data?.value ? (JSON.parse(String(data.value)) as Partial<InvoiceTemplate>) : {}) };
  } catch {
    return DEFAULT_TEMPLATE;
  }
}

export async function saveInvoiceTemplate(t: InvoiceTemplate) {
  const clean = { intro: t.intro.slice(0, 2000), howToPay: t.howToPay.slice(0, 2000), terms: t.terms.slice(0, 4000) };
  const { error } = await createAdminClient().from("app_settings").upsert({ key: KEY, value: JSON.stringify(clean) });
  if (error) throw new Error("Couldn't save the invoice template. Try again.");
}
