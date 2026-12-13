import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { load } from "cheerio";

const MAX_BYTES = 2 * 1024 * 1024;
const ASSET_MAX_BYTES = 8 * 1024 * 1024;

function isPrivateAddress(address) {
  if (!address) return true;
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:")) return true;
  if (normalized.startsWith("::ffff:")) return isPrivateAddress(normalized.slice(7));
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    return parts[0] === 10 || parts[0] === 127 || parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) ||
      (parts[0] >= 224);
  }
  return false;
}

async function validateUrl(input) {
  let parsed;
  try { parsed = new URL(input); } catch { throw new Error("Invalid website URL."); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only HTTP and HTTPS URLs are allowed.");
  if (!parsed.hostname || parsed.username || parsed.password) throw new Error("Invalid website URL.");
  if (["localhost", "localhost.localdomain", "0.0.0.0", "::1"].includes(parsed.hostname.toLowerCase())) throw new Error("Local and private addresses are not allowed.");
  if (net.isIP(parsed.hostname) && isPrivateAddress(parsed.hostname)) throw new Error("Private network addresses are not allowed.");

  const records = await dns.lookup(parsed.hostname, { all: true, verbatim: true });
  if (!records.length) throw new Error("Website hostname could not be resolved.");
  if (records.some((record) => isPrivateAddress(record.address))) throw new Error("Private network addresses are not allowed.");
  return parsed;
}

export async function fetchPublicResource(input, options = {}) {
  let current = await validateUrl(input);
  const maxRedirects = 3;
  const maxBytes = options.asset ? ASSET_MAX_BYTES : MAX_BYTES;

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    const transport = current.protocol === "https:" ? https : http;
    const response = await new Promise((resolve, reject) => {
      const req = transport.request(current, {
        method: "GET",
        timeout: 12000,
        lookup: async (hostname, lookupOptions, callback) => {
          try {
            const records = await dns.lookup(hostname, { all:true, verbatim:true });
            const publicRecord = records.find((record) => !isPrivateAddress(record.address));
            if (!publicRecord) return callback(new Error("Private network addresses are not allowed."));
            callback(null, publicRecord.address, publicRecord.family);
          } catch (error) { callback(error); }
        },
        headers: { "User-Agent": "WebCraftProImporter/1.0 (+authorized-content-analysis)", "Accept": options.asset ? "image/*" : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      }, resolve);
      req.on("timeout", () => req.destroy(new Error("The website took too long to respond.")));
      req.on("error", reject);
      req.end();
    });

    const status = response.statusCode || 0;
    if (status >= 300 && status < 400 && response.headers.location) {
      response.resume();
      if (redirectCount === maxRedirects) throw new Error("Too many redirects.");
      current = await validateUrl(new URL(response.headers.location, current).toString());
      continue;
    }
    if (status < 200 || status >= 300) throw new Error(`Website returned HTTP ${status}.`);

    const contentType = String(response.headers["content-type"] || "").toLowerCase();
    if (!options.asset && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) throw new Error("The URL did not return HTML content.");
    if (options.asset && !contentType.startsWith("image/")) throw new Error("The asset is not a supported image.");

    const chunks = [];
    let length = 0;
    const buffer = await new Promise((resolve, reject) => {
      response.on("data", (chunk) => {
        length += chunk.length;
        if (length > maxBytes) { response.destroy(); reject(new Error("The response exceeded the import size limit.")); return; }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });

    return { buffer, contentType, finalUrl: current.toString() };
  }
  throw new Error("Website analysis could not complete.");
}

function cleanText(value) { return String(value || "").replace(/\s+/g, " ").trim(); }

function extractColors(html, $) {
  const combined = `<style>${$("style").map((_, el) => $(el).html()).get().join("\n")}</style>` + html;
  const hexMatches = combined.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/g) || [];
  const counts = new Map();
  hexMatches.slice(0, 500).forEach((color) => {
    const normalized = color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color;
    counts.set(normalized.toLowerCase(), (counts.get(normalized.toLowerCase()) || 0) + 1);
  });
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([color]) => color);
  const dark = ranked.find((color) => parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5, 7), 16) < 260);
  const bright = ranked.find((color) => parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5, 7), 16) > 600);
  return {
    primary: ranked[0] || "#2563eb",
    secondary: dark || "#0f172a",
    accent: ranked.find((color) => color !== ranked[0] && color !== dark) || ranked[0] || "#8b5cf6",
    background: bright || "#ffffff",
    text: dark || "#1e293b",
  };
}

function extractFonts(html, $) {
  const families = [];
  $("[style]").add("style").each((_, el) => {
    const text = el.tagName === "style" ? $(el).html() || "" : $(el).attr("style") || "";
    const matches = text.match(/font-family\s*:\s*([^;}]+)/gi) || [];
    matches.forEach((match) => {
      const value = cleanText(match.split(":").slice(1).join(":").replace(/["']/g, ""));
      if (value) families.push(value.split(",")[0].trim());
    });
  });
  const heading = families[0] || "Inter";
  return { heading, body: families[1] || heading };
}

function element(type, content = "") {
  return { id: crypto.randomUUID(), type, name: type.charAt(0).toUpperCase() + type.slice(1), content, styles: { desktop:{}, tablet:{}, mobile:{} }, properties:{}, children:[] };
}

function classifySection($, section) {
  const text = cleanText($(section).text()).toLowerCase();
  const tag = (section.tagName || "").toLowerCase();
  if (tag === "header" || $(section).is("nav") || $(section).find("nav").length) return "navbar";
  if (tag === "footer") return "footer";
  if (/testimonial|review|customer/i.test(text) || $(section).find("blockquote").length) return "testimonials";
  if (/price|pricing|plan|\$|€|£/.test(text)) return "pricing";
  if (/contact|email|phone|message/.test(text) || $(section).find("form").length) return "contact";
  if ($(section).find("h1").length) return "hero";
  if (/feature|benefit|service|what we do/.test(text)) return "features";
  return "section";
}

export async function analyzeWebsite(input) {
  const parsed = await validateUrl(input);
  const { buffer, finalUrl } = await fetchPublicResource(parsed.toString());
  const html = buffer.toString("utf8");
  const $ = load(html);
  $("script,style,link,iframe,object,embed").remove();

  const title = cleanText($("title").first().text()) || cleanText($("h1").first().text()) || parsed.hostname;
  const colors = extractColors(html, $);
  const typography = extractFonts(html, $);

  const sections = [];
  const warnings = [];
  const unsupported = [];

  const nav = $("header nav, nav").first();
  if (nav.length) sections.push({ type:"navbar", label:"Navigation", text:cleanText(nav.text()).slice(0, 180) });

  $("header,main,section,article,footer").each((_, section) => {
    const type = classifySection($, section);
    const heading = cleanText($(section).find("h1,h2,h3").first().text());
    const paragraph = cleanText($(section).find("p").first().text());
    if (heading || paragraph || type === "navbar" || type === "footer") {
      sections.push({ type, label:type === "section" ? "Content section" : type.charAt(0).toUpperCase() + type.slice(1), text:heading || paragraph || cleanText($(section).text()).slice(0, 180) });
    }
  });

  const elements = [];
  $("header").first().each((_, header) => elements.push(element("navbar", cleanText($(header).find("nav").text()) || title)));
  const hero = $("main h1").first();
  if (hero.length) {
    elements.push(element("hero", cleanText(hero.text())));
  } else {
    const firstHeading = $("h1").first();
    if (firstHeading.length) elements.push(element("hero", cleanText(firstHeading.text())));
  }

  $("main p, article p").slice(0, 5).each((_, paragraph) => {
    const text = cleanText($(paragraph).text());
    if (text) elements.push(element("paragraph", text));
  });

  $("main img, article img").slice(0, 8).each((_, image) => {
    const rawUrl = $(image).attr("src") || $(image).attr("data-src");
    if (!rawUrl) { warnings.push("An image without a usable source was skipped."); return; }
    let assetUrl;
    try { assetUrl = new URL(rawUrl, finalUrl).toString(); } catch { return; }
    elements.push({ ...element("image", assetUrl), properties:{ alt:cleanText($(image).attr("alt")) || "Imported image", width:$(image).attr("width") || "", height:$(image).attr("height") || "" } });
  });

  $("main a, article a").slice(0, 6).each((_, link) => {
    const text = cleanText($(link).text());
    if (text && $(link).attr("href")) elements.push(element("button", text));
  });

  $("footer").first().each((_, footer) => elements.push(element("footer", cleanText($(footer).text()).slice(0, 220) || "Footer")));

  if (!elements.length) {
    elements.push(element("heading", title));
    warnings.push("No supported visual sections were detected. A safe heading fallback was created.");
  }

  $("video,iframe,canvas,form,input,button").each((_, unsupportedElement) => {
    const tag = unsupportedElement.tagName || "element";
    if (!unsupported.includes(tag)) unsupported.push(tag);
  });
  if (unsupported.length) warnings.push(`Unsupported elements detected: ${[...new Set(unsupported)].join(", ")}. These require manual recreation.`);

  const assets = [];
  $("img").slice(0, 30).each((_, image) => {
    const rawUrl = $(image).attr("src") || $(image).attr("data-src") || $(image).attr("srcset")?.split(" ")[0];
    if (!rawUrl) return;
    try {
      const absolute = new URL(rawUrl, finalUrl).toString();
      if (absolute.startsWith("http://") || absolute.startsWith("https://")) assets.push({ url:absolute, alt:cleanText($(image).attr("alt")) || "Imported asset" });
    } catch {}
  });

  const warningsUnique = [...new Set(warnings)].slice(0, 12);
  return {
    name: title,
    originalUrl: finalUrl,
    designTokens:{ colors, typography, spacing:{ section:"64px", container:"1200px", cardRadius:"16px" } },
    sections: sections.slice(0, 20).length ? sections.slice(0, 20) : [{ type:"section", label:"Content section", text:title }],
    elements,
    assets,
    warnings: warningsUnique,
    unsupported: [...new Set(unsupported)].slice(0, 20),
  };
}
