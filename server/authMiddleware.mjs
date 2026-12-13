import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, isAdminConfigured, getAdminInitError } from "./firebaseAdmin.mjs";

export function isExpiredDate(expiryDate) {
  if (!expiryDate) return false;
  const parsed = new Date(expiryDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return Date.now() > parsed.getTime();
}

export async function writeAuditLog({ actorId, actorEmail, action, targetId = "", targetEmail = "", details = {} }) {
  if (!adminDb) return;
  try {
    await adminDb.collection("auditLogs").add({
      actorId,
      actorEmail,
      action,
      targetId,
      targetEmail,
      details,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("Failed to write audit log:", error);
  }
}

export async function requireAuth(req, res, next) {
  if (!isAdminConfigured()) {
    return res.status(503).json({
      error: getAdminInitError() || "Firebase Admin SDK is not configured on the server.",
    });
  }

  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    return res.status(401).json({ error: "Authentication required." });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
    if (!userSnap.exists) {
      return res.status(403).json({ error: "Account is not provisioned. Contact your Super Admin." });
    }

    const userDoc = { id: userSnap.id, ...userSnap.data() };
    req.authContext = {
      uid: decoded.uid,
      email: decoded.email || userDoc.email || "",
      userDoc,
      policyDoc: null,
      workspaceDoc: null,
    };
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid authentication token.";
    return res.status(401).json({ error: message.includes("revoked") ? "Session revoked. Please sign in again." : "Authentication required." });
  }
}

export async function requireSuperAdmin(req, res, next) {
  await requireAuth(req, res, async () => {
    const { userDoc } = req.authContext;
    if (userDoc.role !== "superadmin") {
      return res.status(403).json({ error: "Super Admin access required." });
    }
    if (userDoc.status && userDoc.status !== "active") {
      return res.status(403).json({ error: "Super Admin account is not active." });
    }
    next();
  });
}

export async function requireActiveAdmin(req, res, next) {
  await requireAuth(req, res, async () => {
    const { uid, userDoc } = req.authContext;
    if (userDoc.role !== "admin" && userDoc.role !== "superadmin") {
      return res.status(403).json({ error: "Admin access required." });
    }
    if (userDoc.status === "suspended" || userDoc.status === "disabled") {
      return res.status(403).json({ error: "Your Admin account has been suspended. Contact your Super Admin." });
    }
    if (isExpiredDate(userDoc.expiryDate)) {
      return res.status(403).json({ error: "Your Admin account has expired. Contact your Super Admin." });
    }

    if (userDoc.role === "superadmin") {
      req.authContext.policyDoc = {
        maxWebsites: 9999,
        storageLimitMb: 102400,
        canImportWebsite: true,
        canPublishWebsite: true,
        templateAccess: "all",
        canUseCustomDomain: true,
        canUploadMedia: true,
        canExportWebsite: true,
      };
      return next();
    }

    const [policySnap, workspaceSnap] = await Promise.all([
      adminDb.collection("adminPolicies").doc(uid).get(),
      userDoc.workspaceId ? adminDb.collection("workspaces").doc(userDoc.workspaceId).get() : Promise.resolve(null),
    ]);

    if (!policySnap.exists) {
      return res.status(403).json({ error: "Admin policy not found. Contact your Super Admin." });
    }
    if (!workspaceSnap || !workspaceSnap.exists) {
      return res.status(403).json({ error: "Assigned workspace not found. Contact your Super Admin." });
    }

    const workspaceDoc = { id: workspaceSnap.id, ...workspaceSnap.data() };
    if (workspaceDoc.status === "suspended") {
      return res.status(403).json({ error: "Your workspace is suspended. Contact your Super Admin." });
    }

    req.authContext.policyDoc = { id: policySnap.id, ...policySnap.data() };
    req.authContext.workspaceDoc = workspaceDoc;
    next();
  });
}

export function requirePolicy(permissionKey) {
  return (req, res, next) => {
    const { userDoc, policyDoc } = req.authContext || {};
    if (!userDoc || !policyDoc) {
      return res.status(403).json({ error: "Policy context missing." });
    }
    if (userDoc.role === "superadmin") return next();
    if (!policyDoc[permissionKey]) {
      return res.status(403).json({ error: `Permission denied: ${permissionKey} is disabled by your policy.` });
    }
    next();
  };
}

