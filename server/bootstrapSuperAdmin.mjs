import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, isAdminConfigured, getAdminInitError } from "./firebaseAdmin.mjs";
import { writeAuditLog } from "./authMiddleware.mjs";

async function bootstrap() {
  if (!isAdminConfigured()) {
    console.error("ERROR:", getAdminInitError());
    process.exit(1);
  }

  const email = (process.env.SUPER_ADMIN_EMAIL || "").trim();
  const password = process.env.SUPER_ADMIN_PASSWORD || "";
  const displayName = (process.env.SUPER_ADMIN_NAME || "Platform Super Admin").trim();

  if (!email || !password || password.length < 8) {
    console.error("ERROR: Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (min 8 chars) in .env or environment.");
    process.exit(1);
  }

  let userRecord;
  try {
    userRecord = await adminAuth.getUserByEmail(email);
    userRecord = await adminAuth.updateUser(userRecord.uid, {
      password,
      displayName,
      disabled: false,
    });
    console.log(`Updated existing Auth user: ${email} (${userRecord.uid})`);
  } catch (err) {
    if (err?.code === "auth/user-not-found") {
      userRecord = await adminAuth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
      });
      console.log(`Created new Auth user: ${email} (${userRecord.uid})`);
    } else {
      throw err;
    }
  }

  await adminAuth.setCustomUserClaims(userRecord.uid, { role: "superadmin" });

  await adminDb.collection("users").doc(userRecord.uid).set(
    {
      uid: userRecord.uid,
      email,
      displayName,
      role: "superadmin",
      status: "active",
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await adminDb.collection("platformSettings").doc("global").set(
    {
      platformName: "WebCraft Pro",
      defaultMaxWebsites: 5,
      defaultStorageLimitMb: 250,
      maintenanceMode: false,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await writeAuditLog({
    actorId: userRecord.uid,
    actorEmail: email,
    action: "BOOTSTRAP_SUPER_ADMIN",
    targetId: userRecord.uid,
    targetEmail: email,
    details: { displayName },
  });

  console.log(`Super Admin ready: ${email} (uid: ${userRecord.uid})`);
  process.exit(0);
}

bootstrap().catch((error) => {
  console.error("Bootstrap failed:", error);
  process.exit(1);
});

