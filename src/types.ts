import type { EditorElement } from "./types/editor";

export type UserRole = "superadmin" | "admin" | "unauthorized";
export type AccountStatus = "active" | "suspended" | "disabled";
export type TemplateAccess = "all" | "basic" | "none";

export type UserProfile = {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  expiryDate?: string | null;
  workspaceId?: string;
  emailNotifications?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
};

export type AdminPolicy = {
  uid: string;
  maxWebsites: number;
  storageLimitMb: number;
  canImportWebsite: boolean;
  canPublishWebsite: boolean;
  templateAccess: TemplateAccess;
  canUseCustomDomain: boolean;
  canUploadMedia: boolean;
  canExportWebsite: boolean;
  updatedAt?: unknown;
};

export type WorkspaceRecord = {
  workspaceId: string;
  ownerId: string;
  ownerEmail?: string;
  name: string;
  websiteCount: number;
  storageUsedBytes: number;
  status: AccountStatus;
  settings?: Record<string, unknown>;
  createdAt?: unknown;
  updatedAt?: unknown;
};

export type AdminAccountSummary = {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  expired: boolean;
  expiryDate?: string | null;
  workspaceId: string;
  workspace: WorkspaceRecord | null;
  websiteCount: number;
  policy: AdminPolicy;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type MediaRecord = {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  url: string;
  storagePath: string;
  sizeBytes: number;
  contentType?: string;
  createdAt?: string | null;
};

export type AuditLogRecord = {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetId?: string;
  targetEmail?: string;
  details?: Record<string, unknown>;
  createdAt?: string | null;
};

export type PlatformSettings = {
  platformName: string;
  defaultMaxWebsites: number;
  defaultStorageLimitMb: number;
  maintenanceMode: boolean;
  supportEmail?: string;
};

export type LegacySiteBlock = {
  id: string;
  type: "heading" | "text" | "button" | "image";
  content: string;
};

export type SiteBlock = EditorElement | LegacySiteBlock;

export type WebsitePage = {
  id: string;
  name: string;
  path: string;
  blocks: SiteBlock[];
  elements?: import("./types/editor").EditorElement[];
};

export type WebsiteSettings = {
  templateId: string;
  accentColor: string;
};

export type WebsiteRecord = {
  id: string;
  ownerId?: string;
  ownerEmail?: string;
  workspaceId?: string;
  name: string;
  description: string;
  category: string;
  status: "draft" | "published";
  thumbnail: string;
  originalUrl?: string;
  customDomain?: string;
  designTokens?: unknown;
  importMetadata?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  pages: WebsitePage[];
  settings: WebsiteSettings;
};

export type SiteRecord = WebsiteRecord & {
  ownerId: string;
  slug: string;
  blocks: SiteBlock[];
};
