"use server";

import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/auth";
import { saveBranding, type Branding } from "@/lib/proposal-branding";
import { isAdminRole } from "@/lib/types";

export async function saveProposalLook(b: Branding): Promise<{ error?: string; ok?: string }> {
  const me = await getMe();
  if (!isAdminRole(me.role)) return { error: "Only the Principal Contractor or an Admin can change the proposal look." };
  try {
    await saveBranding(b);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/", "layout");
  return { ok: "Saved. Every proposal shows the new look." };
}
