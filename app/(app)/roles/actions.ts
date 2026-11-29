"use server";

import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/auth";
import { saveCell, type RoleColumn } from "@/lib/permissions";

// Ticks or unticks one box on Roles & Permissions. Only the Principal Contractor.
export async function setCell(key: string, col: RoleColumn, on: boolean): Promise<{ error?: string }> {
  const me = await getMe();
  if (me.role !== "owner") return { error: "Only the Principal Contractor can change permissions." };
  const err = await saveCell(key, col, on);
  if (err) return { error: err };
  revalidatePath("/", "layout");
  return {};
}
