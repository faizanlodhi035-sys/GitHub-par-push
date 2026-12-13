import express from "express";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebaseAdmin.mjs";
import { requireActiveAdmin, requirePolicy } from "./authMiddleware.mjs";

const router = express.Router();
router.use(requireActiveAdmin);

function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  return value;
}

function getWorkspaceId(req) {
  return req.authContext.userDoc.workspaceId || `ws_${req.authContext.uid}`;
}

router.get("/me", async (req, res) => {
  try {
    const { uid, userDoc, policyDoc, workspaceDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);

    const [websitesSnap, mediaSnap] = await Promise.all([
      adminDb.collection("websites").where("workspaceId", "==", workspaceId).get(),
      adminDb.collection("media").where("workspaceId", "==", workspaceId).get(),
    ]);

    const publishedCount = websitesSnap.docs.filter((d) => d.data().status === "published").length;
    const storageUsedBytes = mediaSnap.docs.reduce((sum, d) => sum + Number(d.data().sizeBytes || 0), 0);

    res.json({
      user: {
        uid,
        email: userDoc.email,
        displayName: userDoc.displayName,
        role: userDoc.role,
        status: userDoc.status || "active",
        expiryDate: userDoc.expiryDate || null,
        workspaceId,
      },
      policy: policyDoc,
      workspace: workspaceDoc
        ? {
            ...workspaceDoc,
            websiteCount: websitesSnap.size,
            storageUsedBytes,
            createdAt: serializeTimestamp(workspaceDoc.createdAt),
            updatedAt: serializeTimestamp(workspaceDoc.updatedAt),
          }
        : {
            workspaceId,
            ownerId: uid,
            name: "Super Admin Workspace",
            websiteCount: websitesSnap.size,
            storageUsedBytes,
            status: "active",
          },
      counts: {
        websites: websitesSnap.size,
        published: publishedCount,
        drafts: websitesSnap.size - publishedCount,
        media: mediaSnap.size,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load workspace." });
  }
});

router.patch("/settings", async (req, res) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const { name, settings } = req.body || {};
    const update = { updatedAt: FieldValue.serverTimestamp() };
    if (typeof name === "string" && name.trim()) update.name = name.trim();
    if (settings && typeof settings === "object") update.settings = settings;

    await adminDb.collection("workspaces").doc(workspaceId).set(update, { merge: true });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Failed to update workspace settings." });
  }
});

router.get("/websites", async (req, res) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const snap = await adminDb.collection("websites").where("workspaceId", "==", workspaceId).get();
    const websites = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: serializeTimestamp(d.data().createdAt),
      updatedAt: serializeTimestamp(d.data().updatedAt),
    }));
    res.json({ websites });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load websites." });
  }
});

router.get("/websites/:id", async (req, res) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const snap = await adminDb.collection("websites").doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ error: "Website not found." });
    const data = snap.data();
    if (req.authContext.userDoc.role !== "superadmin" && (data.ownerId !== req.authContext.uid || data.workspaceId !== workspaceId)) {
      return res.status(403).json({ error: "Cross-workspace access denied." });
    }
    res.json({ website: { id: snap.id, ...data } });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load website." });
  }
});

router.post("/websites", async (req, res) => {
  try {
    const { uid, email, userDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    const input = req.body || {};
    if (!String(input.name || "").trim()) {
      return res.status(400).json({ error: "Website name is required." });
    }

    const templateId = String(input.templateId || "blank");
    const policyAccess = req.authContext.policyDoc?.templateAccess || "all";
    if (templateId !== "blank" && templateId !== "playwright-import" && policyAccess === "none") {
      return res.status(403).json({ error: "Template access is disabled by your policy." });
    }

    const createdId = await adminDb.runTransaction(async (tx) => {
      const policyRef = adminDb.collection("adminPolicies").doc(uid);
      const wsRef = adminDb.collection("workspaces").doc(workspaceId);
      const websitesQuery = adminDb.collection("websites").where("workspaceId", "==", workspaceId);

      const [policySnap, wsSnap, existingSitesSnap] = await Promise.all([
        userDoc.role === "superadmin" ? Promise.resolve(null) : tx.get(policyRef),
        userDoc.role === "superadmin" ? Promise.resolve(null) : tx.get(wsRef),
        tx.get(websitesQuery),
      ]);

      const maxWebsites = userDoc.role === "superadmin"
        ? 9999
        : Number(policySnap?.data()?.maxWebsites ?? 0);

      const currentCount = existingSitesSnap.size;
      if (currentCount >= maxWebsites) {
        const err = new Error(`Website quota reached (${currentCount}/${maxWebsites}). Contact your Super Admin to increase your limit.`);
        err.statusCode = 403;
        throw err;
      }

      const newRef = adminDb.collection("websites").doc();
      tx.set(newRef, {
        ownerId: uid,
        ownerEmail: email,
        workspaceId,
        name: String(input.name).trim(),
        description: String(input.description || ""),
        category: String(input.category || "Landing Page"),
        status: "draft",
        thumbnail: String(input.thumbnail || ""),
        originalUrl: String(input.originalUrl || ""),
        customDomain: "",
        designTokens: input.designTokens || null,
        importMetadata: input.importMetadata || null,
        pages: Array.isArray(input.pages) ? input.pages : [],
        seo: input.seo || { title: String(input.name).trim(), description: String(input.description || ""), image: "" },
        settings: { templateId, accentColor: "#6366f1" },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (wsSnap && wsSnap.exists) {
        tx.update(wsRef, {
          websiteCount: currentCount + 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      return newRef.id;
    });

    res.status(201).json({ id: createdId, workspaceId });
  } catch (error) {
    const status = error?.statusCode || 400;
    res.status(status).json({ error: error instanceof Error ? error.message : "Could not create website." });
  }
});

router.post("/websites/:id/duplicate", async (req, res) => {
  try {
    const { uid, email, userDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);

    const createdId = await adminDb.runTransaction(async (tx) => {
      const sourceRef = adminDb.collection("websites").doc(req.params.id);
      const policyRef = adminDb.collection("adminPolicies").doc(uid);
      const wsRef = adminDb.collection("workspaces").doc(workspaceId);
      const websitesQuery = adminDb.collection("websites").where("workspaceId", "==", workspaceId);

      const [sourceSnap, policySnap, existingSitesSnap] = await Promise.all([
        tx.get(sourceRef),
        userDoc.role === "superadmin" ? Promise.resolve(null) : tx.get(policyRef),
        tx.get(websitesQuery),
      ]);

      if (!sourceSnap.exists) {
        const err = new Error("Source website not found.");
        err.statusCode = 404;
        throw err;
      }

      const source = sourceSnap.data();
      if (userDoc.role !== "superadmin" && (source.ownerId !== uid || source.workspaceId !== workspaceId)) {
        const err = new Error("Cross-workspace access denied.");
        err.statusCode = 403;
        throw err;
      }

      const maxWebsites = userDoc.role === "superadmin" ? 9999 : Number(policySnap?.data()?.maxWebsites ?? 0);
      if (existingSitesSnap.size >= maxWebsites) {
        const err = new Error(`Website quota reached (${existingSitesSnap.size}/${maxWebsites}).`);
        err.statusCode = 403;
        throw err;
      }

      const newRef = adminDb.collection("websites").doc();
      tx.set(newRef, {
        ...source,
        ownerId: uid,
        ownerEmail: email,
        workspaceId,
        name: `${source.name} (Copy)`,
        status: "draft",
        customDomain: "",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (userDoc.role !== "superadmin") {
        tx.update(wsRef, {
          websiteCount: existingSitesSnap.size + 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return newRef.id;
    });

    res.status(201).json({ id: createdId });
  } catch (error) {
    res.status(error?.statusCode || 400).json({ error: error instanceof Error ? error.message : "Could not duplicate website." });
  }
});

router.patch("/websites/:id", async (req, res) => {
  try {
    const { uid, userDoc, policyDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    const ref = adminDb.collection("websites").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "Website not found." });

    const existing = snap.data();
    if (userDoc.role !== "superadmin" && (existing.ownerId !== uid || existing.workspaceId !== workspaceId)) {
      return res.status(403).json({ error: "Cross-workspace access denied." });
    }

    const body = req.body || {};
    if (body.status === "published" && userDoc.role !== "superadmin" && !policyDoc.canPublishWebsite) {
      return res.status(403).json({ error: "Permission denied: Publishing websites is disabled by your policy." });
    }
    if (typeof body.customDomain === "string" && body.customDomain.trim() && userDoc.role !== "superadmin" && !policyDoc.canUseCustomDomain) {
      return res.status(403).json({ error: "Permission denied: Custom domains are disabled by your policy." });
    }

    const allowed = {};
    for (const key of ["name", "description", "category", "status", "pages", "seo", "customDomain", "settings", "importMetadata"]) {
      if (body[key] !== undefined) allowed[key] = body[key];
    }
    allowed.updatedAt = FieldValue.serverTimestamp();

    await ref.update(allowed);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Could not update website." });
  }
});

router.delete("/websites/:id", async (req, res) => {
  try {
    const { uid, userDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);

    await adminDb.runTransaction(async (tx) => {
      const ref = adminDb.collection("websites").doc(req.params.id);
      const wsRef = adminDb.collection("workspaces").doc(workspaceId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        const err = new Error("Website not found.");
        err.statusCode = 404;
        throw err;
      }
      const existing = snap.data();
      if (userDoc.role !== "superadmin" && (existing.ownerId !== uid || existing.workspaceId !== workspaceId)) {
        const err = new Error("Cross-workspace access denied.");
        err.statusCode = 403;
        throw err;
      }
      tx.delete(ref);
      if (userDoc.role !== "superadmin") {
        const wsSnap = await tx.get(wsRef);
        if (wsSnap.exists) {
          tx.update(wsRef, {
            websiteCount: Math.max(0, Number(wsSnap.data().websiteCount || 1) - 1),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    });

    res.json({ ok: true });
  } catch (error) {
    res.status(error?.statusCode || 400).json({ error: error instanceof Error ? error.message : "Could not delete website." });
  }
});

router.get("/websites/:id/export", requirePolicy("canExportWebsite"), async (req, res) => {
  try {
    const { uid, userDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    const snap = await adminDb.collection("websites").doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ error: "Website not found." });
    const data = snap.data();
    if (userDoc.role !== "superadmin" && (data.ownerId !== uid || data.workspaceId !== workspaceId)) {
      return res.status(403).json({ error: "Cross-workspace access denied." });
    }
    res.json({
      exportedAt: new Date().toISOString(),
      website: { id: snap.id, name: data.name, description: data.description, category: data.category, pages: data.pages, seo: data.seo, designTokens: data.designTokens },
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Could not export website." });
  }
});

router.get("/media", async (req, res) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const snap = await adminDb.collection("media").where("workspaceId", "==", workspaceId).get();
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: serializeTimestamp(d.data().createdAt),
    }));
    res.json({ items });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load media." });
  }
});

router.post("/media/check-upload", requirePolicy("canUploadMedia"), async (req, res) => {
  try {
    const { uid, userDoc, policyDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    const sizeBytes = Math.max(0, Number(req.body?.sizeBytes || 0));
    const limitBytes = Number(policyDoc.storageLimitMb || 250) * 1024 * 1024;

    const mediaSnap = await adminDb.collection("media").where("workspaceId", "==", workspaceId).get();
    const usedBytes = mediaSnap.docs.reduce((sum, d) => sum + Number(d.data().sizeBytes || 0), 0);

    if (userDoc.role !== "superadmin" && usedBytes + sizeBytes > limitBytes) {
      return res.status(403).json({
        error: `Storage quota exceeded (${Math.round(usedBytes / 1024 / 1024)}MB / ${policyDoc.storageLimitMb}MB).`,
      });
    }
    res.json({ allowed: true, usedBytes, limitBytes });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Could not verify storage quota." });
  }
});

router.post("/media", requirePolicy("canUploadMedia"), async (req, res) => {
  try {
    const { uid, userDoc, policyDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    const { name = "", url = "", storagePath = "", sizeBytes = 0, contentType = "" } = req.body || {};
    const size = Math.max(0, Number(sizeBytes));

    const mediaId = await adminDb.runTransaction(async (tx) => {
      const wsRef = adminDb.collection("workspaces").doc(workspaceId);
      const mediaQuery = adminDb.collection("media").where("workspaceId", "==", workspaceId);
      const mediaSnap = await tx.get(mediaQuery);
      const usedBytes = mediaSnap.docs.reduce((sum, d) => sum + Number(d.data().sizeBytes || 0), 0);
      const limitBytes = Number(policyDoc.storageLimitMb || 250) * 1024 * 1024;

      if (userDoc.role !== "superadmin" && usedBytes + size > limitBytes) {
        const err = new Error(`Storage quota exceeded (${policyDoc.storageLimitMb}MB limit).`);
        err.statusCode = 403;
        throw err;
      }

      const ref = adminDb.collection("media").doc();
      tx.set(ref, {
        ownerId: uid,
        workspaceId,
        name: String(name),
        url: String(url),
        storagePath: String(storagePath),
        sizeBytes: size,
        contentType: String(contentType),
        createdAt: FieldValue.serverTimestamp(),
      });

      if (userDoc.role !== "superadmin") {
        const wsSnap = await tx.get(wsRef);
        if (wsSnap.exists) {
          tx.update(wsRef, { storageUsedBytes: usedBytes + size, updatedAt: FieldValue.serverTimestamp() });
        }
      }
      return ref.id;
    });

    res.status(201).json({ id: mediaId });
  } catch (error) {
    res.status(error?.statusCode || 400).json({ error: error instanceof Error ? error.message : "Could not record media." });
  }
});

router.delete("/media/:id", async (req, res) => {
  try {
    const { uid, userDoc } = req.authContext;
    const workspaceId = getWorkspaceId(req);
    await adminDb.runTransaction(async (tx) => {
      const ref = adminDb.collection("media").doc(req.params.id);
      const wsRef = adminDb.collection("workspaces").doc(workspaceId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        const err = new Error("Media item not found.");
        err.statusCode = 404;
        throw err;
      }
      const data = snap.data();
      if (userDoc.role !== "superadmin" && (data.ownerId !== uid || data.workspaceId !== workspaceId)) {
        const err = new Error("Cross-workspace access denied.");
        err.statusCode = 403;
        throw err;
      }
      tx.delete(ref);
      if (userDoc.role !== "superadmin") {
        const wsSnap = await tx.get(wsRef);
        if (wsSnap.exists) {
          tx.update(wsRef, {
            storageUsedBytes: Math.max(0, Number(wsSnap.data().storageUsedBytes || 0) - Number(data.sizeBytes || 0)),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(error?.statusCode || 400).json({ error: error instanceof Error ? error.message : "Could not delete media." });
  }
});

export default router;

