import express from "express";
import cors from "cors";
import { chromium } from "playwright";
import { assertPublicHttpUrl } from "./urlSafety.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173,http://localhost:5174,http://localhost:5175,https://webcraft-pro-cace2.web.app,https://webcraft-pro-cace2.firebaseapp.com";

app.use((req, res, next) => {
  if (req.headers["access-control-request-private-network"]) {
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
  next();
});
app.use(cors({ origin: FRONTEND_ORIGIN.split(",").map(x => x.trim()) }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "webcraft-importer" }));

app.post("/api/analyze", async (req, res) => {
  const { url: rawUrl, permissionConfirmed } = req.body || {};
  if (permissionConfirmed !== true) {
    return res.status(400).json({ error: "Confirm that you own this website or have permission to analyze it." });
  }

  let target;
  try { target = await assertPublicHttpUrl(rawUrl); }
  catch (error) { return res.status(400).json({ error: error.message }); }

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1
    });

    // Re-check every browser request, including redirects and subresources,
    // to reduce the risk of server-side request forgery.
    await page.route("**/*", async route => {
      const requestUrl = route.request().url();
      try {
        const checked = await assertPublicHttpUrl(requestUrl);
        if (checked.protocol === "http:" || checked.protocol === "https:") await route.continue();
        else await route.abort();
      } catch {
        await route.abort();
      }
    });

    await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(1200);

    const analysis = await page.evaluate(() => {
      const clean = value => (value || "").replace(/\s+/g, " ").trim();
      const meta = document.querySelector('meta[name="description"]')?.getAttribute("content") || "";
      const headings = [...document.querySelectorAll("h1,h2,h3")]
        .slice(0, 35).map(el => ({ tag: el.tagName.toLowerCase(), text: clean(el.textContent) })).filter(x => x.text);
      const images = [...document.images].slice(0, 40).map(img => ({
        src: img.currentSrc || img.src,
        alt: img.alt || "",
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height
      })).filter(x => x.src && /^https?:/.test(x.src));
      const sections = [...document.querySelectorAll("header,nav,main,section,footer,[role='banner'],[role='main']")]
        .slice(0, 35).map((el, index) => ({
          index,
          tag: el.tagName.toLowerCase(),
          text: clean(el.innerText).slice(0, 500),
          backgroundColor: getComputedStyle(el).backgroundColor
        })).filter(x => x.text);
      const sample = [...document.querySelectorAll("body *")].slice(0, 250);
      const colors = {};
      for (const el of sample) {
        const s = getComputedStyle(el);
        for (const color of [s.color, s.backgroundColor]) {
          if (color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") colors[color] = (colors[color] || 0) + 1;
        }
      }
      const topColors = Object.entries(colors).sort((a,b) => b[1]-a[1]).slice(0, 12).map(([color,count]) => ({color,count}));
      const bodyStyle = getComputedStyle(document.body);
      return {
        title: document.title || location.hostname,
        description: clean(meta),
        url: location.href,
        pageText: clean(document.body?.innerText).slice(0, 6000),
        headings,
        images,
        sections,
        theme: {
          bodyFont: bodyStyle.fontFamily,
          bodyBackground: bodyStyle.backgroundColor,
          bodyTextColor: bodyStyle.color,
          colors: topColors
        }
      };
    });

    const snapshotHtml = await page.evaluate(() => {
      const clone = document.documentElement.cloneNode(true);
      clone.querySelectorAll("noscript, iframe").forEach(el => el.remove());
      clone.querySelectorAll("*").forEach(el => {
        if (el.hasAttribute("src")) {
          const rawSrc = el.getAttribute("src");
          if (rawSrc && !rawSrc.startsWith("data:") && !rawSrc.startsWith("blob:")) {
            try { el.setAttribute("src", new URL(rawSrc, location.href).href); } catch {}
          }
        }
        if (el.tagName === "LINK" && el.hasAttribute("href")) {
          const rawHref = el.getAttribute("href");
          if (rawHref) {
            try { el.setAttribute("href", new URL(rawHref, location.href).href); } catch {}
          }
        }
      });

      const head = clone.querySelector("head") || clone.insertBefore(document.createElement("head"), clone.firstChild);
      if (!head.querySelector("base")) {
        const base = document.createElement("base");
        base.setAttribute("href", location.href);
        head.prepend(base);
      }

      const inlinedCss = [];
      for (const sheet of [...document.styleSheets]) {
        try {
          const rules = [...sheet.cssRules].map(r => r.cssText).join("\n");
          if (rules) inlinedCss.push(rules);
        } catch {
          // Cross-origin stylesheet remains linked via <link rel="stylesheet">
        }
      }
      if (inlinedCss.length > 0) {
        const styleEl = document.createElement("style");
        styleEl.setAttribute("data-webcraft-inlined", "true");
        styleEl.textContent = inlinedCss.join("\n");
        head.appendChild(styleEl);
      }

      return "<!DOCTYPE html>\n" + clone.outerHTML;
    });

    const safeSnapshotHtml = typeof snapshotHtml === "string" && snapshotHtml.length <= 750000
      ? snapshotHtml
      : "";

    const screenshot = await page.screenshot({ type: "jpeg", quality: 65, fullPage: false });
    res.json({
      success: true,
      analysis,
      snapshotHtml: safeSnapshotHtml,
      screenshotDataUrl: `data:image/jpeg;base64,${screenshot.toString("base64")}`,
      notice: "This is a design reference analysis. It does not copy source code, private content, protected assets, or backend functionality."
    });
  } catch (error) {
    const message = error?.name === "TimeoutError"
      ? "The website took too long to respond. Try again or use a simpler public page."
      : "The page could not be analyzed. It may block automated browsing or require authentication.";
    res.status(502).json({ error: message });
  } finally {
    if (browser) await browser.close();
  }
});

app.listen(PORT, () => {
  console.log(`WebCraft importer API running at http://localhost:${PORT}`);
});