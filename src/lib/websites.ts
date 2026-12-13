import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { ApiUnavailableError, apiFetch } from "./api";
import type { WebsitePage, WebsiteRecord } from "../types";

export const websitesCollection = () => collection(db, "websites");

export function subscribeToWebsites(
  userId: string,
  onChange: (websites: WebsiteRecord[]) => void,
  onError: (error: Error) => void,
  workspaceId?: string,
): Unsubscribe {
  const q = workspaceId
    ? query(websitesCollection(), where("ownerId", "==", userId), where("workspaceId", "==", workspaceId))
    : query(websitesCollection(), where("ownerId", "==", userId));

  return onSnapshot(
    q,
    (snapshot) => {
      onChange(snapshot.docs.map((item) => mapWebsite(item.id, item.data())));
    },
    (error) => {
      apiFetch<{ websites: DocumentData[] }>("/api/workspace/websites")
        .then((res) => onChange(res.websites.map((item) => mapWebsite(String(item.id || ""), item))))
        .catch(() => onError(error));
    },
  );
}

export function mapWebsite(id: string, data: DocumentData): WebsiteRecord {
  return {
    id,
    ownerId: String(data.ownerId || ""),
    ownerEmail: String(data.ownerEmail || ""),
    workspaceId: String(data.workspaceId || ""),
    name: String(data.name || "Untitled website"),
    description: String(data.description || ""),
    category: String(data.category || "Landing Page"),
    status: data.status === "published" ? "published" : "draft",
    thumbnail: String(data.thumbnail || ""),
    originalUrl: String(data.originalUrl || ""),
    customDomain: String(data.customDomain || ""),
    designTokens: data.designTokens,
    importMetadata: data.importMetadata,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    pages: Array.isArray(data.pages) ? data.pages : [],
    settings:
      data.settings && typeof data.settings === "object"
        ? {
            templateId: String(data.settings.templateId || "blank"),
            accentColor: String(data.settings.accentColor || "#6366f1"),
          }
        : { templateId: "blank", accentColor: "#6366f1" },
  };
}

export async function createWebsite(
  userId: string,
  input: {
    name: string;
    description?: string;
    category: string;
    templateId: string;
    thumbnail?: string;
    originalUrl?: string;
    designTokens?: unknown;
    importMetadata?: unknown;
    pages: WebsitePage[];
  },
) {
  try {
    return await apiFetch<{ id: string; workspaceId: string }>("/api/workspace/websites", {
      method: "POST",
      body: JSON.stringify(input),
    });
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    const [userSnap, policySnap] = await Promise.all([
      getDoc(doc(db, "users", userId)),
      getDoc(doc(db, "adminPolicies", userId)),
    ]);
    const workspaceId = String(userSnap.data()?.workspaceId || `ws_${userId}`);
    const existingSnap = await getDocs(
      query(websitesCollection(), where("ownerId", "==", userId), where("workspaceId", "==", workspaceId)),
    );
    const maxWebsites = Number(policySnap.data()?.maxWebsites ?? 5);
    if (existingSnap.size >= maxWebsites) {
      throw new Error(`Website quota reached (${existingSnap.size}/${maxWebsites}).`);
    }
    const created = await addDoc(websitesCollection(), {
      ownerId: userId,
      workspaceId,
      name: input.name,
      description: input.description || "",
      category: input.category,
      status: "draft",
      thumbnail: input.thumbnail || "",
      originalUrl: input.originalUrl || "",
      designTokens: input.designTokens || null,
      importMetadata: input.importMetadata || null,
      pages: input.pages,
      settings: { templateId: input.templateId, accentColor: "#6366f1" },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: created.id, workspaceId };
  }
}

export async function getWebsite(_userId: string, websiteId: string) {
  try {
    const data = await apiFetch<{ website: WebsiteRecord }>(`/api/workspace/websites/${websiteId}`);
    return {
      exists: () => Boolean(data.website),
      data: () => data.website as DocumentData,
    };
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    const snap = await getDoc(doc(db, "websites", websiteId));
    return {
      exists: () => snap.exists(),
      data: () => (snap.data() || {}) as DocumentData,
    };
  }
}

export async function updateWebsite(_userId: string, websiteId: string, data: DocumentData) {
  try {
    return await apiFetch<{ ok: boolean }>(`/api/workspace/websites/${websiteId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    await updateDoc(doc(db, "websites", websiteId), { ...data, updatedAt: serverTimestamp() });
    return { ok: true };
  }
}

export async function deleteWebsite(_userId: string, websiteId: string) {
  try {
    return await apiFetch<{ ok: boolean }>(`/api/workspace/websites/${websiteId}`, {
      method: "DELETE",
    });
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    await deleteDoc(doc(db, "websites", websiteId));
    return { ok: true };
  }
}

export async function duplicateWebsite(userId: string, website: WebsiteRecord) {
  try {
    return await apiFetch<{ id: string }>(`/api/workspace/websites/${website.id}/duplicate`, {
      method: "POST",
    });
  } catch (err) {
    if (!(err instanceof ApiUnavailableError)) throw err;
    return createWebsite(userId, {
      name: `${website.name} (Copy)`,
      description: website.description,
      category: website.category,
      templateId: website.settings?.templateId || "blank",
      thumbnail: website.thumbnail,
      originalUrl: website.originalUrl,
      designTokens: website.designTokens,
      importMetadata: website.importMetadata,
      pages: website.pages,
    });
  }
}

export async function exportWebsite(websiteId: string) {
  return apiFetch<{ exportedAt: string; website: unknown }>(`/api/workspace/websites/${websiteId}/export`);
}
