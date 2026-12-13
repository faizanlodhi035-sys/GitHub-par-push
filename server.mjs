import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeWebsite, fetchPublicResource } from "./server/importService.mjs";
import { requireAuth, requireActiveAdmin, requirePolicy, isExpiredDate } from "./server/authMiddleware.mjs";
import { adminDb } from "./server/firebaseAdmin.mjs";
import adminRoutes from "./server/adminRoutes.mjs";
import workspaceRoutes from "./server/workspaceRoutes.mjs";

const app = express();
const port = Number(process.env.PORT || 5175);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const importerApiUrl = (process.env.VITE_IMPORTER_API_URL || "http://localhost:4000").replace(/\/$/, "");

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const { uid, userDoc } = req.authContext;
    if (userDoc.status === "suspended" || userDoc.status === "disabled") {
      return res.status(403).json({ error: "Your Admin account has been suspended. Contact your Super Admin." });
    }
    if (isExpiredDate(userDoc.expiryDate)) {
      return res.status(403).json({ error: "Your Admin account has expired. Contact your Super Admin to renew access." });
    }

    if (userDoc.role === "superadmin") {
      return res.json({
        profile: { ...userDoc, uid },
        policy: {
          uid,
          maxWebsites: 9999,
          storageLimitMb: 102400,
          canImportWebsite: true,
          canPublishWebsite: true,
          templateAccess: "all",
          canUseCustomDomain: true,
          canUploadMedia: true,
          canExportWebsite: true,
        },
        workspace: null,
      });
    }

    const [policySnap, wsSnap] = await Promise.all([
      adminDb.collection("adminPolicies").doc(uid).get(),
      userDoc.workspaceId ? adminDb.collection("workspaces").doc(userDoc.workspaceId).get() : Promise.resolve(null),
    ]);

    const workspace = wsSnap && wsSnap.exists ? wsSnap.data() : null;
    if (workspace && workspace.status === "suspended") {
      return res.status(403).json({ error: "Your workspace has been suspended by the Super Admin." });
    }

    res.json({
      profile: { ...userDoc, uid },
      policy: policySnap.exists ? { uid, ...policySnap.data() } : null,
      workspace,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load account context." });
  }
});

app.use("/api/superadmin", adminRoutes);
app.use("/api/workspace", workspaceRoutes);

app.post("/api/import/playwright", requireActiveAdmin, requirePolicy("canImportWebsite"), async (req, res) => {
  try {
    const response = await fetch(`${importerApiUrl}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(35000),
    });
    const data = await response.json().catch(() => ({ error: "The importer returned an unreadable response." }));
    res.status(response.status).json(data);
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "Could not reach the Playwright importer service.",
    });
  }
});

async function verifyFirebaseToken(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new Error("Authentication required.");
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Authentication required.");
  const payload = await response.json();
  if (!payload.sub) throw new Error("Authentication required.");
  return payload;
}

app.post("/api/import/analyze", requireActiveAdmin, requirePolicy("canImportWebsite"), async (req, res) => {
  try {
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!url) return res.status(400).json({ error:"Website URL is required." });
    let result = await analyzeWebsite(url);

    if (process.env.OPENAI_API_KEY && process.env.AI_RECONSTRUCTION_ENABLED === "true") {
      try {
        const aiResponse = await fetch(process.env.OPENAI_API_URL || "https://api.openai.com/v1/chat/completions", {
          method:"POST",
          signal:AbortSignal.timeout(15000),
          headers:{"Authorization":`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json"},
          body:JSON.stringify({ model:process.env.OPENAI_MODEL || "gpt-4o-mini", temperature:0.1, response_format:{type:"json_object"}, messages:[
            {role:"system",content:"Return only valid JSON that adds a reconstructionSuggestions array to the supplied website analysis. Do not include scripts, HTML, executable code, or arbitrary URLs. Follow supported types: navbar, hero, heading, paragraph, image, button, section, container, columns, grid, features, testimonials, pricing, contact, footer."},
            {role:"user",content:JSON.stringify({name:result.name,sections:result.sections,designTokens:result.designTokens,assets:result.assets.slice(0,12)})}
          ]})
        });
        if (aiResponse.ok) {
          const ai = await aiResponse.json();
          const content = ai.choices?.[0]?.message?.content;
          if (content) {
            const parsed = JSON.parse(content);
            if (Array.isArray(parsed.reconstructionSuggestions)) result = { ...result, aiSuggestions:parsed.reconstructionSuggestions.slice(0,12), aiUsed:true };
          }
        }
      } catch { result = { ...result, aiUsed:false, warnings:[...result.warnings,"AI reconstruction was unavailable; basic HTML analysis was used."].slice(0,12) }; }
    } else {
      result = { ...result, aiUsed:false };
    }

    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Website import failed.";
    const status = message.includes("Authentication") ? 401 : 400;
    res.status(status).json({ error:message });
  }
});

app.get("/api/import/asset", async (req, res) => {
  try {
    await verifyFirebaseToken(req);
    const url = typeof req.query.url === "string" ? req.query.url : "";
    if (!url) return res.status(400).json({ error:"Asset URL is required." });
    const asset = await fetchPublicResource(url, { asset:true });
    res.setHeader("Content-Type", asset.contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(asset.buffer);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Asset could not be loaded.";
    res.status(message.includes("Authentication") ? 401 : 400).json({ error:message });
  }
});

app.use(express.static(path.join(__dirname, "dist")));
app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error:"API route not found." });
  res.sendFile(path.join(__dirname, "dist", "index.html"));
});

app.listen(port, () => console.log(`WebCraft Pro import server listening on http://localhost:${port}`));
