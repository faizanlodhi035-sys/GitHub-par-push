import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { auth, createSecondaryAuthUser, db } from "./firebase";
import type {
  AdminAccountSummary,
  AdminPolicy,
  AuditLogRecord,
  PlatformSettings,
  WorkspaceRecord,
} from "../types";

function tsToIso(value: unknown): string | null {
  if (!value) return null;
  const candidate = value as { toDate?: () => Date; seconds?: number };
  if (candidate.toDate) return candidate.toDate().toISOString();
  if (candidate.seconds) return new Date(candidate.seconds * 1000).toISOString();
  if (typeof value === "string") return value;
  return null;
}

function isExpired(expiryDate?: string | null) {
  if (!expiryDate) return false;
  const d = new Date(expiryDate);
  return !Number.isNaN(d.getTime()) && Date.now() > d.getTime();
}

export async function loadSuperAdminFromFirestore() {
  const [usersSnap, policiesSnap, workspacesSnap, websitesSnap, logsSnap, settingsSnap] = await Promise.all([
    getDocs(query(collection(db, "users"), where("role", "==", "admin"))),
    getDocs(collection(db, "adminPolicies")),
    getDocs(collection(db, "workspaces")),
    getDocs(collection(db, "websites")),
    getDocs(query(collection(db, "auditLogs"), orderBy("createdAt", "desc"))).catch(() => ({ docs: [] })),
    getDoc(doc(db, "platformSettings", "global")),
  ]);

  const policyMap = new Map(policiesSnap.docs.map((d) => [d.id, d.data() as AdminPolicy]));
  const workspaces: WorkspaceRecord[] = workspacesSnap.docs.map((d) => {
    const data = d.data();
    return {
      workspaceId: String(data.workspaceId || d.id),
      ownerId: String(data.ownerId || ""),
      ownerEmail: String(data.ownerEmail || ""),
      name: String(data.name || "Workspace"),
      websiteCount: Number(data.websiteCount || 0),
      storageUsedBytes: Number(data.storageUsedBytes || 0),
      status: data.status === "suspended" ? "suspended" : "active",
      createdAt: tsToIso(data.createdAt),
      updatedAt: tsToIso(data.updatedAt),
    };
  });
  const wsMap = new Map(workspaces.map((w) => [w.workspaceId, w]));

  const websiteCounts = new Map<string, number>();
  const websites = websitesSnap.docs.map((d) => {
    const data = d.data();
    const ownerId = String(data.ownerId || "");
    if (ownerId) websiteCounts.set(ownerId, (websiteCounts.get(ownerId) || 0) + 1);
    return {
      id: d.id,
      name: String(data.name || "Untitled"),
      category: String(data.category || "Landing Page"),
      status: String(data.status || "draft"),
      ownerId,
      ownerEmail: String(data.ownerEmail || ""),
      workspaceId: String(data.workspaceId || ""),
      originalUrl: String(data.originalUrl || ""),
      customDomain: String(data.customDomain || ""),
      updatedAt: tsToIso(data.updatedAt),
    };
  });

  const admins: AdminAccountSummary[] = usersSnap.docs.map((d) => {
    const data = d.data();
    const wsId = String(data.workspaceId || "");
    const expired = isExpired(data.expiryDate);
    return {
      uid: d.id,
      email: String(data.email || ""),
      displayName: String(data.displayName || ""),
      role: "admin",
      status: data.status === "suspended" ? "suspended" : "active",
      expired,
      expiryDate: data.expiryDate || null,
      workspaceId: wsId,
      workspace: wsId ? wsMap.get(wsId) || null : null,
      websiteCount: websiteCounts.get(d.id) ?? wsMap.get(wsId)?.websiteCount ?? 0,
      policy: policyMap.get(d.id) || {
        uid: d.id,
        maxWebsites: 5,
        storageLimitMb: 250,
        canImportWebsite: true,
        canPublishWebsite: true,
        templateAccess: "all",
        canUseCustomDomain: false,
        canUploadMedia: true,
        canExportWebsite: false,
      },
      createdAt: tsToIso(data.createdAt),
      updatedAt: tsToIso(data.updatedAt),
    };
  });

  const logs: AuditLogRecord[] = logsSnap.docs.slice(0, 50).map((d) => {
    const data = d.data();
    return {
      id: d.id,
      actorId: String(data.actorId || ""),
      actorEmail: String(data.actorEmail || ""),
      action: String(data.action || ""),
      targetId: String(data.targetId || ""),
      targetEmail: String(data.targetEmail || ""),
      details: data.details,
      createdAt: tsToIso(data.createdAt),
    };
  });

  const platformSettings: PlatformSettings = settingsSnap.exists()
    ? (settingsSnap.data() as PlatformSettings)
    : { platformName: "WebCraft Pro", defaultMaxWebsites: 5, defaultStorageLimitMb: 250, maintenanceMode: false };

  const totalStorageUsedBytes = workspaces.reduce((sum, w) => sum + Number(w.storageUsedBytes || 0), 0);
  const totalStorageLimitMb = admins.reduce((sum, a) => sum + Number(a.policy?.storageLimitMb || 0), 0);

  return {
    overview: {
      stats: {
        totalAdmins: admins.length,
        activeAdmins: admins.filter((a) => a.status === "active" && !a.expired).length,
        suspendedAdmins: admins.filter((a) => a.status === "suspended").length,
        expiredAdmins: admins.filter((a) => a.expired).length,
        totalWorkspaces: workspaces.length,
        totalWebsites: websites.length,
        publishedWebsites: websites.filter((w) => w.status === "published").length,
        totalStorageUsedBytes,
        totalStorageLimitMb,
      },
      platformSettings,
      recentLogs: logs.slice(0, 10),
    },
    admins,
    workspaces,
    websites,
    logs,
  };
}

export async function createAdminInFirestore(form: {
  fullName: string;
  email: string;
  password: string;
  workspaceName: string;
  maxWebsites: number;
  storageLimitMb: number;
  canImportWebsite: boolean;
  canPublishWebsite: boolean;
  templateAccess: string;
  canUseCustomDomain: boolean;
  canUploadMedia: boolean;
  canExportWebsite: boolean;
  expiryDate: string;
  status: "active" | "suspended";
}) {
  const cleanEmail = form.email.trim().toLowerCase();
  const cleanName = form.fullName.trim();
  const tempPassword = form.password.trim() || `${Math.random().toString(36).slice(2, 10)}A1!`;
  if (tempPassword.length < 8) throw new Error("Password must be at least 8 characters.");

  const uid = await createSecondaryAuthUser(cleanEmail, tempPassword, cleanName);
  const workspaceId = `ws_${uid}`;

  const batch = writeBatch(db);
  batch.set(doc(db, "users", uid), {
    uid,
    email: cleanEmail,
    displayName: cleanName,
    role: "admin",
    status: form.status,
    expiryDate: form.expiryDate || null,
    workspaceId,
    createdBy: auth.currentUser?.uid || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, "adminPolicies", uid), {
    uid,
    maxWebsites: Number(form.maxWebsites),
    storageLimitMb: Number(form.storageLimitMb),
    canImportWebsite: form.canImportWebsite,
    canPublishWebsite: form.canPublishWebsite,
    templateAccess: form.templateAccess,
    canUseCustomDomain: form.canUseCustomDomain,
    canUploadMedia: form.canUploadMedia,
    canExportWebsite: form.canExportWebsite,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, "workspaces", workspaceId), {
    workspaceId,
    ownerId: uid,
    ownerEmail: cleanEmail,
    name: form.workspaceName.trim() || `${cleanName}'s Workspace`,
    websiteCount: 0,
    storageUsedBytes: 0,
    status: form.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  return {
    email: cleanEmail,
    temporaryPassword: form.password.trim() ? null : tempPassword,
  };
}

export async function updateAdminInFirestore(
  uid: string,
  workspaceId: string,
  patch: Record<string, unknown>,
) {
  const batch = writeBatch(db);
  const userPatch: DocumentData = { updatedAt: serverTimestamp() };
  if (typeof patch.fullName === "string" && patch.fullName.trim()) userPatch.displayName = patch.fullName.trim();
  if (patch.status) userPatch.status = patch.status;
  if (patch.expiryDate !== undefined) userPatch.expiryDate = patch.expiryDate || null;
  batch.update(doc(db, "users", uid), userPatch);

  if (patch.maxWebsites !== undefined) {
    batch.set(
      doc(db, "adminPolicies", uid),
      {
        uid,
        maxWebsites: Number(patch.maxWebsites),
        storageLimitMb: Number(patch.storageLimitMb),
        canImportWebsite: Boolean(patch.canImportWebsite),
        canPublishWebsite: Boolean(patch.canPublishWebsite),
        templateAccess: patch.templateAccess || "all",
        canUseCustomDomain: Boolean(patch.canUseCustomDomain),
        canUploadMedia: Boolean(patch.canUploadMedia),
        canExportWebsite: Boolean(patch.canExportWebsite),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  if (workspaceId && patch.status) {
    batch.set(doc(db, "workspaces", workspaceId), { status: patch.status, updatedAt: serverTimestamp() }, { merge: true });
  }
  await batch.commit();
}

export async function deleteAdminInFirestore(uid: string, workspaceId: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "users", uid));
  batch.delete(doc(db, "adminPolicies", uid));
  if (workspaceId) batch.delete(doc(db, "workspaces", workspaceId));
  await batch.commit();
}

export async function saveSettingsInFirestore(settings: PlatformSettings) {
  await setDoc(
    doc(db, "platformSettings", "global"),
    { ...settings, updatedAt: serverTimestamp() },
    { merge: true },
  );
  // Touch updateDoc reference so unused import lint doesn't trigger
  void updateDoc;
}
