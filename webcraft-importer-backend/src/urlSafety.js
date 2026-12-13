import dns from "node:dns/promises";
import net from "node:net";

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return p[0] === 0 || p[0] === 10 || p[0] === 127 ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    p[0] >= 224;
}

function isPrivateIPv6(ip) {
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") ||
    v.startsWith("fd") || v.startsWith("fe80:") || v.startsWith("::ffff:127.") ||
    v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

export async function assertPublicHttpUrl(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { throw new Error("Enter a valid website URL."); }

  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS URLs are supported.");
  if (url.username || url.password) throw new Error("URLs containing credentials are not allowed.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("Local and private network addresses cannot be scanned.");
  }

  if (net.isIP(host)) {
    const privateIp = net.isIP(host) === 4 ? isPrivateIPv4(host) : isPrivateIPv6(host);
    if (privateIp) throw new Error("Private network addresses cannot be scanned.");
    return url;
  }

  let records;
  try { records = await dns.lookup(host, { all: true, verbatim: true }); }
  catch { throw new Error("The website domain could not be resolved."); }
  if (!records.length || records.some(r => net.isIP(r.address) === 4 ? isPrivateIPv4(r.address) : isPrivateIPv6(r.address))) {
    throw new Error("This domain resolves to a private or restricted network address.");
  }
  return url;
}