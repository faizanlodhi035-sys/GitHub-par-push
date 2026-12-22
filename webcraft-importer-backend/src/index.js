import express from "express";
import cors from "cors";
import { chromium } from "playwright";
import { assertPublicHttpUrl } from "./urlSafety.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173,http://localhost:5174,http://localhost:5175";

app.use(cors({ origin: FRONTEND_ORIGIN.split(",").map(x => x.trim()) }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "webcraft-importer" }));

function getNavigationError(error) {
  const message = String(error?.message || "");
  if (error?.name === "TimeoutError" || /timed out|timeout/i.test(message)) {
    return "The website took too long to respond. Try again or use a simpler public page.";
  }
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND|getaddrinfo/i.test(message)) {
    return "The website domain could not be resolved. Check that the URL is correct and publicly accessible.";
  }
  if (/ERR_CONNECTION_REFUSED|ECONNREFUSED/i.test(message)) {
    return "The website refused the connection. Confirm that it is online and accepts public HTTP or HTTPS traffic.";
  }
  if (/ERR_CERT|certificate|SSL/i.test(message)) {
    return "The website has an HTTPS certificate problem and cannot be analyzed safely.";
  }
  if (/ERR_TOO_MANY_REDIRECTS/i.test(message)) {
    return "The website redirected too many times. Try its final, public page URL.";
  }
  if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|ERR_FAILED/i.test(message)) {
    return "The browser could not complete the page request. The website or its network may be blocking the importer.";
  }
  return "The page could not be loaded. It may require sign-in, block automated browsing, or be temporarily unavailable.";
}

function getDiagnosticCode(error) {
  const message = String(error?.message || "");
  const browserCode = message.match(/net::(ERR_[A-Z_]+)/i)?.[1];
  if (browserCode) return browserCode.toUpperCase();
  if (/Executable doesn't exist|browserType\.launch/i.test(message)) return "BROWSER_UNAVAILABLE";
  if (/Target page, context or browser has been closed/i.test(message)) return "BROWSER_CLOSED";
  if (/TimeoutError|timed out|timeout/i.test(message)) return "NAVIGATION_TIMEOUT";
  return error?.name === "Error" ? "BROWSER_NAVIGATION_FAILED" : String(error?.name || "UNKNOWN_ERROR").replace(/[^A-Z0-9_]/gi, "").toUpperCase().slice(0, 40);
}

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

    const navigation = await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(1200);

    const status = navigation?.status() || 0;
    if (status === 401 || status === 403) {
      return res.status(502).json({ error: `The website returned HTTP ${status} (access denied). Use a publicly accessible page; the importer cannot bypass sign-in or access restrictions.` });
    }
    if (status === 429) {
      return res.status(502).json({ error: "The website is temporarily rate-limiting requests. Wait a little and try again." });
    }
    if (status >= 400) {
      return res.status(502).json({ error: `The website returned HTTP ${status}. Check the URL or try a publicly accessible page.` });
    }

    const accessCheck = await page.evaluate(() => {
      const text = `${document.title} ${document.body?.innerText || ""}`.slice(0, 4000).toLowerCase();
      return /verify you are human|checking your browser|captcha|unusual traffic|access denied|enable javascript and cookies to continue/.test(text);
    });
    if (accessCheck) {
      return res.status(502).json({ error: "The website presented an anti-bot or access-verification page. The importer will not bypass it; try a public page that permits automated analysis." });
    }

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
      const seenImages = new Set();
      const contentElements = [...document.querySelectorAll("h1,h2,h3,p,a,button,img,li")]
        .slice(0, 120)
        .map(el => {
          const tag = el.tagName.toLowerCase();
          const rect = el.getBoundingClientRect();
          const computed = getComputedStyle(el);
          if (computed.display === "none" || computed.visibility === "hidden" || Number(computed.opacity) === 0 || rect.width < 2 || rect.height < 2) return null;
          if (tag === "img") {
            const src = el.currentSrc || el.src;
            if (!src || seenImages.has(src) || rect.width < 24 || rect.height < 24) return null;
            seenImages.add(src);
            return { type:"image", text:"", src, alt:el.alt || "", width:Math.round(rect.width), height:Math.round(rect.height), style:{ objectFit:computed.objectFit, borderRadius:computed.borderRadius } };
          }
          const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
          if (!text || text.length > 700) return null;
          if (tag === "li" && el.querySelector("a,button")) return null;
          if (tag === "a" && el.closest("button")) return null;
          return {
            type:/^h[1-3]$/.test(tag) ? "heading" : tag === "p" || tag === "li" ? "paragraph" : "button",
            tag, text,
            style:{ fontFamily:computed.fontFamily, fontSize:parseFloat(computed.fontSize) || 16, fontWeight:parseInt(computed.fontWeight, 10) || 400, color:computed.color, backgroundColor:computed.backgroundColor, textAlign:computed.textAlign, lineHeight:computed.lineHeight, borderRadius:computed.borderRadius }
          };
        })
        .filter(Boolean)
        .slice(0, 80);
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
        contentElements,
        sections,
        theme: {
          bodyFont: bodyStyle.fontFamily,
          bodyBackground: bodyStyle.backgroundColor,
          bodyTextColor: bodyStyle.color,
          colors: topColors
        }
      };
    });

    const screenshot = await page.screenshot({ type: "jpeg", quality: 65, fullPage: false });
    res.json({
      success: true,
      analysis,
      screenshotDataUrl: `data:image/jpeg;base64,${screenshot.toString("base64")}`,
      notice: "This is a design reference analysis. It does not copy source code, private content, protected assets, or backend functionality."
    });
  } catch (error) {
    const message = getNavigationError(error);
    const diagnostic = getDiagnosticCode(error);
    console.warn("Website analysis failed:", diagnostic, error?.message || "No error details");
    res.status(502).json({ error: message, diagnostic });
  } finally {
    if (browser) await browser.close();
  }
});

app.listen(PORT, () => {
  console.log(`WebCraft importer API running at http://localhost:${PORT}`);
});