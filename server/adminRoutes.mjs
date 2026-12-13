import crypto from "node:crypto";
import express from "express";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "./firebaseAdmin.mjs";
import { isExpiredDate, requireSuperAdmin, writeAuditLog } from "./authMiddleware.mjs";

const router = express.Router();
router.use(requireSuperAdmin);

function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  return value;
}

function buildPolicyInput(body = {}) {
  return {
    maxWebsites: Math.max(0, Number(body.maxWebsites ?? 5)),
    storageLimitMb: Math.max(10, Number(body.storageLimitMb ?? 250)),
    canImportWebsite: body.canImportWebsite !== false,
    canPublishWebsite: body.canPublishWebsite !== false,
    templateAccess: ["all", "basic", "none"].includes(body.templateAccess) ? body.templateAccess : "all",
    canUseCustomDomain: Boolean(body.canUseCustomDomain),
    canUploadMedia: body.canUploadMedia !== false,
    canExportWebsite: Boolean(body.canExportWebsite),
  };
}

router.get("/overview", async (_req, res) => {
  try {
    const [usersSnap, workspacesSnap, websitesSnap, logsSnap, settingsSnap] = await Promise.all([
      adminDb.collection("users").where("role", "==", "admin").get(),
      adminDb.collection("workspaces").get(),
      adminDb.collection("websites").get(),
      adminDb.collection("auditLogs").orderBy("createdAt", "desc").limit(10).get(),
      adminDb.collection("platformSettings").doc("global").get(),
    ]);

    const admins = usersSnap.docs.map((d) => d.data());
    const activeAdmins = admins.filter((a) => a.status === "active" && !isExpiredDate(a.expiryDate)).length;
    const suspendedAdmins = admins.filter((a) => a.status === "suspended" || a.status === "disabled").length;
    const expiredAdmins = admins.filter((a) => isExpiredDate(a.expiryDate)).length;

    const workspaces = workspacesSnap.docs.map((d) => d.data());
    const websites = websitesSnap.docs.map((d) => d.data());
    const publishedWebsites = websites.filter((w) => w.status === "published").length;
    const totalStorageUsedBytes = workspaces.reduce((sum, w) => sum + Number(w.storageUsedBytes || 0), 0);

    const policiesSnap = await adminDb.collection("adminPolicies").get();
    const totalStorageLimitMb = policiesSnap.docs.reduce((sum, p) => sum + Number(p.data().storageLimitMb || 0), 0);

    res.json({
      stats: {
        totalAdmins: admins.length,
        activeAdmins,
        suspendedAdmins,
        expiredAdmins,
        totalWorkspaces: workspaces.length,
        totalWebsites: websites.length,
        publishedWebsites,
        totalStorageUsedBytes,
        totalStorageLimitMb,
      },
      platformSettings: settingsSnap.exists ? settingsSnap.data() : {},
      recentLogs: logsSnap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: serializeTimestamp(d.data().createdAt) })),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load platform overview." });
  }
});

router.get("/admins", async (_req, res) => {
  try {
    const [usersSnap, policiesSnap, workspacesSnap, websitesSnap] = await Promise.all([
      adminDb.collection("users").where("role", "==", "admin").get(),
      adminDb.collection("adminPolicies").get(),
      adminDb.collection("workspaces").get(),
      adminDb.collection("websites").get(),
    ]);

    const policyMap = new Map(policiesSnap.docs.map((d) => [d.id, d.data()]));
    const workspaceMap = new Map(workspacesSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
    const websiteCounts = new Map();
    for (const doc of websitesSnap.docs) {
      const ownerId = doc.data().ownerId;
      if (ownerId) websiteCounts.set(ownerId, (websiteCounts.get(ownerId) || 0) + 1);
    }

    const admins = usersSnap.docs.map((doc) => {
      const data = doc.data();
      const policy = policyMap.get(doc.id) || {};
      const workspace = data.workspaceId ? workspaceMap.get(data.workspaceId) || null : null;
      const expired = isExpiredDate(data.expiryDate);
      return {
        uid: doc.id,
        email: data.email || "",
        displayName: data.displayName || "",
        role: data.role,
        status: data.status || "active",
        expired,
        expiryDate: data.expiryDate || null,
        workspaceId: data.workspaceId || "",
        workspace: workspace ? { ...workspace, createdAt: serializeTimestamp(workspace.createdAt) } : null,
        websiteCount: websiteCounts.get(doc.id) ?? workspace?.websiteCount ?? 0,
        policy,
        createdAt: serializeTimestamp(data.createdAt),
        updatedAt: serializeTimestamp(data.updatedAt),
      };
    });

    res.json({ admins });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to list admins." });
  }
});

router.post("/admins", async (req, res) => {
  try {
    const {
      fullName = "",
      email = "",
      password = "",
      workspaceName = "",
      expiryDate = null,
      status = "active",
    } = req.body || {};

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(fullName).trim();
    if (!cleanName || !cleanEmail) {
      return res.status(400).json({ error: "Full Name and Email are required." });
    }

    const generatedPassword = !password ? `${crypto.randomBytes(8).toString("hex")}A1!` : String(password);
    if (generatedPassword.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const cleanStatus = status === "suspended" ? "suspended" : "active";
    const policy = buildPolicyInput(req.body);

    const userRecord = await adminAuth.createUser({
      email: cleanEmail,
      password: generatedPassword,
      displayName: cleanName,
      disabled: cleanStatus !== "active",
      emailVerified: true,
    });

    const uid = userRecord.uid;
    const workspaceId = `ws_${uid}`;
    await adminAuth.setCustomUserClaims(uid, { role: "admin", workspaceId });

    const batch = adminDb.batch();
    batch.set(adminDb.collection("users").doc(uid), {
      uid,
      email: cleanEmail,
      displayName: cleanName,
      role: "admin",
      status: cleanStatus,
      expiryDate: expiryDate || null,
      workspaceId,
      createdBy: req.authContext.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.set(adminDb.collection("adminPolicies").doc(uid), {
      uid,
      ...policy,
      updatedBy: req.authContext.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.set(adminDb.collection("workspaces").doc(workspaceId), {
      workspaceId,
      ownerId: uid,
      ownerEmail: cleanEmail,
      name: String(workspaceName).trim() || `${cleanName}'s Workspace`,
      websiteCount: 0,
      storageUsedBytes: 0,
      status: cleanStatus,
      settings: { defaultCategory: "Business" },
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    await writeAuditLog({
      actorId: req.authContext.uid,
      actorEmail: req.authContext.email,
      action: "CREATE_ADMIN",
      targetId: uid,
      targetEmail: cleanEmail,
      details: { workspaceId, policy, status: cleanStatus, expiryDate: expiryDate || null },
    });

    res.status(201).json({
      uid,
      email: cleanEmail,
      displayName: cleanName,
      workspaceId,
      temporaryPassword: !password ? generatedPassword : null,
      policy,
      status: cleanStatus,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create admin account.";
    res.status(400).json({ error: message });
  }
});

router.patch("/admins/:uid", async (req, res) => {
  try {
    const { uid } = req.params;
    const userRef = adminDb.collection("users").doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return res.status(404).json({ error: "Admin account not found." });

    const existing = userSnap.data();
    if (existing.role === "superadmin") {
      return res.status(403).json({ error: "Cannot modify Super Admin via admin endpoint." });
    }

    const body = req.body || {};
    const nextName = typeof body.fullName === "string" && body.fullName.trim() ? body.fullName.trim() : existing.displayName;
    const nextStatus = body.status === "suspended" ? "suspended" : body.status === "active" ? "active" : (existing.status || "active");
    const nextExpiry = body.expiryDate !== undefined ? (body.expiryDate || null) : (existing.expiryDate || null);

    await adminAuth.updateUser(uid, {
      displayName: nextName,
      disabled: nextStatus !== "active",
    });

    const policyRef = adminDb.collection("adminPolicies").doc(uid);
    const policySnap = await policyRef.get();
    const currentPolicy = policySnap.exists ? policySnap.data() : {};
    const nextPolicy = buildPolicyInput({ ...currentPolicy, ...body });

    const batch = adminDb.batch();
    batch.update(userRef, {
      displayName: nextName,
      status: nextStatus,
      expiryDate: nextExpiry,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(policyRef, {
      uid,
      ...nextPolicy,
      updatedBy: req.authContext.uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    if (existing.workspaceId) {
      const wsUpdate = {
        status: nextStatus,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (typeof body.workspaceName === "string" && body.workspaceName.trim()) {
        wsUpdate.name = body.workspaceName.trim();
      }
      batch.set(adminDb.collection("workspaces").doc(existing.workspaceId), wsUpdate, { merge: true });
    }

    await batch.commit();

    const action = nextStatus !== existing.status
      ? (nextStatus === "suspended" ? "SUSPEND_ADMIN" : "ACTIVATE_ADMIN")
      : "UPDATE_ADMIN_POLICY";

    await writeAuditLog({
      actorId: req.authContext.uid,
      actorEmail: req.authContext.email,
      action,
      targetId: uid,
      targetEmail: existing.email || "",
      details: { status: nextStatus, expiryDate: nextExpiry, policy: nextPolicy },
    });

    res.json({ ok: true, uid, status: nextStatus, expiryDate: nextExpiry, policy: nextPolicy });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Could not update admin account." });
  }
});

router.delete("/admins/:uid", async (req, res) => {
  try {
    const { uid } = req.params;
    if (uid === req.authContext.uid) {
      return res.status(400).json({ error: "You cannot delete your own Super Admin account." });
    }

    const userSnap = await adminDb.collection("users").doc(uid).get();
    if (!userSnap.exists) return res.status(404).json({ error: "Admin account not found." });
    const existing = userSnap.data();
    if (existing.role === "superadmin") {
      return res.status(403).json({ error: "Cannot delete a Super Admin account." });
    }

    try {
      await adminAuth.deleteUser(uid);
    } catch (err) {
      if (err?.code !== "auth/user-not-found") throw err;
    }

    const [websitesSnap, mediaSnap] = await Promise.all([
      adminDb.collection("websites").where("ownerId", "==", uid).get(),
      adminDb.collection("media").where("ownerId", "==", uid).get(),
    ]);

    const batch = adminDb.batch();
    batch.delete(adminDb.collection("users").doc(uid));
    batch.delete(adminDb.collection("adminPolicies").doc(uid));
    if (existing.workspaceId) batch.delete(adminDb.collection("workspaces").doc(existing.workspaceId));
    websitesSnap.docs.forEach((d) => batch.delete(d.ref));
    mediaSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    await writeAuditLog({
      actorId: req.authContext.uid,
      actorEmail: req.authContext.email,
      action: "DELETE_ADMIN",
      targetId: uid,
      targetEmail: existing.email || "",
      details: { deletedWebsites: websitesSnap.size, deletedMedia: mediaSnap.size },
    });

    res.json({ ok: true, uid });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Could not delete admin account." });
  }
});

router.get("/workspaces", async (_req, res) => {
  try {
    const snap = await adminDb.collection("workspaces").get();
    const workspaces = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: serializeTimestamp(d.data().createdAt),
      updatedAt: serializeTimestamp(d.data().updatedAt),
    }));
    res.json({ workspaces });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load workspaces." });
  }
});

router.get("/websites", async (_req, res) => {
  try {
    const snap = await adminDb.collection("websites").get();
    const websites = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name || "Untitled",
        category: data.category || "Landing Page",
        status: data.status || "draft",
        ownerId: data.ownerId || "",
        ownerEmail: data.ownerEmail || "",
        workspaceId: data.workspaceId || "",
        originalUrl: data.originalUrl || "",
        customDomain: data.customDomain || "",
        createdAt: serializeTimestamp(data.createdAt),
        updatedAt: serializeTimestamp(data.updatedAt),
      };
    });
    res.json({ websites });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load websites." });
  }
});

router.get("/settings", async (_req, res) => {
  try {
    const snap = await adminDb.collection("platformSettings").doc("global").get();
    res.json({
      settings: snap.exists ? snap.data() : {
        platformName: "WebCraft Pro",
        defaultMaxWebsites: 5,
        defaultStorageLimitMb: 250,
        maintenanceMode: false,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load settings." });
  }
});

router.patch("/settings", async (req, res) => {
  try {
    const body = req.body || {};
    const update = {
      platformName: String(body.platformName || "WebCraft Pro").trim(),
      defaultMaxWebsites: Math.max(1, Number(body.defaultMaxWebsites ?? 5)),
      defaultStorageLimitMb: Math.max(10, Number(body.defaultStorageLimitMb ?? 250)),
      maintenanceMode: Boolean(body.maintenanceMode),
      supportEmail: String(body.supportEmail || "").trim(),
      updatedBy: req.authContext.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    await adminDb.collection("platformSettings").doc("global").set(update, { merge: true });
    await writeAuditLog({
      actorId: req.authContext.uid,
      actorEmail: req.authContext.email,
      action: "UPDATE_PLATFORM_SETTINGS",
      details: update,
    });
    res.json({ settings: update });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to update settings." });
  }
});

router.get("/logs", async (_req, res) => {
  try {
    const snap = await adminDb.collection("auditLogs").orderBy("createdAt", "desc").limit(50).get();
    const logs = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: serializeTimestamp(d.data().createdAt),
    }));
    res.json({ logs });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load audit logs." });
  }
});

export default router;

