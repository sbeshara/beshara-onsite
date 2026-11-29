export type Role = "owner" | "admin" | "construction" | "client";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  title: string | null;
  avatar_url?: string | null; // profile photo, once uploaded
};

export type Project = {
  id: string;
  name: string;
  town: string;
  scope: string | null;
  phase: number;
  primary_client_id: string | null;
  created_at: string;
};

export type Chat = {
  id: string;
  project_id: string;
  name: string;
  is_internal: boolean;
  position: number;
  created_by: string | null;
  source_id?: string | null; // set when imported from Basecamp
};

export type FileRow = {
  id: string;
  project_id: string;
  message_id: string | null;
  name: string;
  storage_path: string;
  size_bytes: number | null;
  mime_type: string | null;
  folder: string;
  is_internal: boolean;
  uploaded_by: string | null;
  created_at: string;
  source_id?: string | null;
  source_folder?: string | null; // Basecamp Docs & Files folder it came from
  archived_at?: string | null; // tucked into the Archive folder
  approval?: "approved" | "declined" | null; // the client's answer on a Selections & Finishes photo
  approval_by?: string | null;
  approval_at?: string | null;
};

export type Message = {
  id: string;
  chat_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  posted_as?: "company" | null;
  imported_author?: string | null; // name from Basecamp when they aren't in OnSite
  source_id?: string | null;
  files?: FileRow[];
};

export const isAdminRole = (r: Role) => r === "owner" || r === "admin";
export const isTeamRole = (r: Role) => r !== "client";
