import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, Globe, Image as ImageIcon, LoaderCircle, ScanSearch, ShieldCheck, TriangleAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { createWebsite } from "../lib/websites";
import type { EditorElement } from "../types/editor";
import type { PlaywrightImportResponse } from "../types/import";

const importerUrl = (import.meta.env.VITE_IMPORTER_API_URL || "http://localhost:4000").replace(/\/$/, "");

function validateUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; }
  catch { return false; }
}

function makeElement(type: EditorElement["type"], content: string, options?: Partial<EditorElement>): EditorElement {
  return {
    id: crypto.randomUUID(),
    type,
    name: type.charAt(0).toUpperCase() + type.slice(1),
    content,
    styles: { desktop:{}, tablet:{}, mobile:{} },
    properties: {},
    children: [],
    ...options,
  };
}

export default function ImporterApi() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PlaywrightImportResponse | null>(null);
  const [creating, setCreating] = useState(false);

  const palette = useMemo(() => result?.analysis.theme.colors.slice(0, 8) || [], [result]);

  async function analyze(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!validateUrl(url.trim())) { setError("Enter a valid public HTTP or HTTPS website URL."); return; }
    if (!permissionConfirmed) { setError("Confirm that you own this website or have permission to analyze it."); return; }

    setLoading(true);
    setResult(null);
    try {
      const response = await fetch(`${importerUrl}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type":"application/json" },
        body: JSON.stringify({ url:url.trim(), permissionConfirmed:true }),
      });
      const data = await response.json().catch(() => ({ error:"The importer returned an unreadable response." }));
      if (!response.ok) throw new Error(data.error || "The website could not be analyzed.");
      if (!data.success || !data.analysis) throw new Error("The importer did not return website analysis data.");
      setResult(data as PlaywrightImportResponse);
    } catch (reason) {
      const isNetworkError = reason instanceof TypeError && /fetch|network/i.test(reason.message);
      setError(isNetworkError
        ? "Could not reach the local website importer. Start it with `npm run dev:importer` in a terminal, then try again."
        : reason instanceof Error ? reason.message : "Could not connect to the website importer.");
    } finally { setLoading(false); }
  }

  async function continueToEditor() {
    if (!user || !result) return;
    setCreating(true);
    setError("");
    try {
      const analysis = result.analysis;
      const primaryColor = palette[0]?.color || "#2563eb";
      const elements: EditorElement[] = [];
      const extracted = analysis.contentElements || [];
      if (extracted.length) {
        extracted.forEach((item) => {
          if (item.type === "image" && item.src) {
            elements.push(makeElement("image", item.src, {
              properties:{ alt:item.alt || "Imported image", width:item.width || 0, height:item.height || 0 },
              styles:{ desktop:{ width:item.width ? `${item.width}px` : "auto", height:"auto", objectFit:(item.style?.objectFit === "contain" ? "contain" : "cover"), borderRadius:parseFloat(item.style?.borderRadius || "0") || 0 }, tablet:{}, mobile:{} },
            }));
            return;
          }
          if (!item.text) return;
          const type = item.type === "heading" ? "heading" : item.type === "button" ? "button" : "paragraph";
          const style = item.style || {};
          elements.push(makeElement(type, item.text, {
            styles:{ desktop:{
              ...(style.fontFamily ? { fontFamily:style.fontFamily } : {}),
              ...(style.fontSize ? { fontSize:style.fontSize } : {}),
              ...(style.fontWeight ? { fontWeight:style.fontWeight } : {}),
              ...(style.color ? { color:style.color } : {}),
              ...(style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)" ? { backgroundColor:style.backgroundColor } : {}),
              ...(style.textAlign === "center" || style.textAlign === "right" || style.textAlign === "justify" ? { textAlign:style.textAlign } : {}),
              ...(style.lineHeight ? { lineHeight:style.lineHeight } : {}),
              ...(style.borderRadius ? { borderRadius:parseFloat(style.borderRadius) || 0 } : {}),
            }, tablet:{}, mobile:{} },
          }));
        });
      } else {
        const seenImages = new Set<string>();
        analysis.headings.slice(0, 1).forEach((heading) => elements.push(makeElement("heading", heading.text)));
        if (analysis.description) elements.push(makeElement("paragraph", analysis.description));
        analysis.images.forEach((image) => {
          if (seenImages.has(image.src)) return;
          seenImages.add(image.src);
          elements.push(makeElement("image", image.src, { properties:{ alt:image.alt, width:image.width, height:image.height } }));
        });
      }
      if (!elements.length) elements.push(makeElement("heading", analysis.title));

      const website = await createWebsite(user.uid, {
        name: analysis.title,
        description: analysis.description || `Imported from ${analysis.url}`,
        category: "Landing Page",
        templateId: "playwright-import",
        thumbnail: primaryColor,
        originalUrl: analysis.url,
        designTokens: {
          colors:{ primary:primaryColor, secondary:analysis.theme.bodyTextColor, accent:palette[1]?.color || primaryColor, background:analysis.theme.bodyBackground, text:analysis.theme.bodyTextColor },
          typography:{ heading:analysis.theme.bodyFont, body:analysis.theme.bodyFont },
          spacing:{ section:"64px", container:"1200px", cardRadius:"16px" },
        },
        importMetadata: {
          status:"completed",
          source:"playwright",
          notice:result.notice,
          headings:analysis.headings,
          sections:analysis.sections,
          images:analysis.images,
          theme:analysis.theme,
          screenshotCaptured:true,
        },
        pages:[{ id:"home", name:"Home", path:"/", blocks:elements, elements }],
      });
      navigate(`/builder/${website.id}`, { replace:true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the imported website.");
    } finally { setCreating(false); }
  }

  return <div className="mx-auto max-w-6xl">
    <div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Website importer</p><h1 className="mt-2 text-3xl font-bold">Analyze a live website</h1><p className="mt-2 max-w-2xl text-sm text-slate-400">Capture a design reference and extract headings, images, sections, colors and typography. Imported assets are analyzed only with permission.</p></div>

    <section className="panel p-5 sm:p-7">
      <form onSubmit={analyze}>
        <label htmlFor="website-url" className="mb-2 block text-sm font-medium text-slate-300">Website URL</label>
        <div className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Globe size={17} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500"/><input id="website-url" value={url} onChange={(event)=>setUrl(event.target.value)} placeholder="https://example.com" className="field h-12 pl-10" /></div><button type="submit" disabled={loading} className="btn btn-primary h-12 px-5">{loading?<LoaderCircle size={16} className="animate-spin"/>:<ScanSearch size={16}/>}Analyze Website</button></div>
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-400"><input type="checkbox" checked={permissionConfirmed} onChange={(event)=>setPermissionConfirmed(event.target.checked)} className="mt-1 accent-indigo-500"/>I own this website or have explicit permission to analyze and recreate it.</label>
      </form>
      {error && <div role="alert" className="mt-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
    </section>

    {loading && <section className="panel mt-5 flex min-h-72 flex-col items-center justify-center p-8 text-center"><LoaderCircle size={30} className="animate-spin text-indigo-300"/><h2 className="mt-4 font-semibold">Analyzing the website</h2><p className="mt-2 text-sm text-slate-500">Capturing screenshot and extracting public design information…</p></section>}

    {result && <div className="mt-5 grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
      <section className="panel overflow-hidden p-3"><div className="flex h-9 items-center gap-1.5 border-b border-slate-800 px-2"><span className="h-2 w-2 rounded-full bg-rose-400"/><span className="h-2 w-2 rounded-full bg-amber-400"/><span className="h-2 w-2 rounded-full bg-emerald-400"/></div>{result.screenshotDataUrl?<img src={result.screenshotDataUrl} alt={`Screenshot of ${result.analysis.title}`} className="mt-3 max-h-[520px] w-full rounded-xl object-contain object-top bg-slate-950"/>:<div className="grid h-80 place-items-center text-slate-500"><ImageIcon size={28}/>Screenshot unavailable</div>}</section>
      <aside className="grid content-start gap-4"><section className="panel p-5"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Website information</p><h2 className="mt-3 text-lg font-semibold">{result.analysis.title}</h2><p className="mt-2 text-sm leading-6 text-slate-400">{result.analysis.description || "No meta description found."}</p><a href={result.analysis.url} target="_blank" rel="noreferrer" className="mt-3 block truncate text-xs text-indigo-300">{result.analysis.url}</a></section>
      <section className="panel p-5"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Color palette</p><div className="mt-3 grid grid-cols-4 gap-2">{palette.map(({color,count})=><div key={color}><div className="h-10 rounded-lg border border-white/10" style={{background:color}}/><p className="mt-1 truncate text-[9px] text-slate-500">{color} · {count}</p></div>)}</div></section>
      <section className="panel p-5"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Typography</p><p className="mt-3 text-sm text-slate-300">Body font: <span className="text-slate-100">{result.analysis.theme.bodyFont}</span></p><p className="mt-2 text-sm text-slate-300">Background: <span className="text-slate-100">{result.analysis.theme.bodyBackground}</span></p><p className="mt-2 text-sm text-slate-300">Text: <span className="text-slate-100">{result.analysis.theme.bodyTextColor}</span></p></section></aside>

      <section className="panel p-5 xl:col-span-2"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Extracted structure</p><h2 className="mt-2 font-semibold">Headings and images</h2></div><span className="text-xs text-slate-500">{result.analysis.headings.length} headings · {result.analysis.images.length} images</span></div><div className="mt-4 grid gap-5 md:grid-cols-2"><div><p className="mb-2 text-xs text-slate-500">Headings</p><div className="grid max-h-56 gap-2 overflow-auto">{result.analysis.headings.slice(0,18).map((heading,index)=><div key={`${heading.tag}-${index}`} className="rounded-lg border border-slate-800 px-3 py-2"><span className="mr-2 text-[10px] uppercase text-indigo-300">{heading.tag}</span><span className="text-sm text-slate-300">{heading.text}</span></div>)}</div></div><div><p className="mb-2 text-xs text-slate-500">Detected images</p><div className="grid grid-cols-3 gap-2">{result.analysis.images.slice(0,9).map((image,index)=><div key={`${image.src}-${index}`} className="overflow-hidden rounded-lg border border-slate-800"><img src={image.src} alt={image.alt} className="h-20 w-full object-cover" onError={(event)=>{event.currentTarget.style.display="none"}}/></div>)}</div>{result.analysis.images.length===0&&<p className="text-sm text-slate-500">No public images detected.</p>}</div></div></section>

      <section className="panel flex items-start gap-3 p-5 xl:col-span-2"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-300"/><div><p className="text-sm font-medium">Import notice</p><p className="mt-1 text-xs leading-5 text-slate-400">{result.notice}</p></div></section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between xl:col-span-2"><button type="button" onClick={()=>setResult(null)} className="btn btn-muted"><TriangleAlert size={16}/>Analyze another</button><button type="button" onClick={continueToEditor} disabled={creating||!user} className="btn btn-primary h-11 px-5">{creating?<LoaderCircle size={16} className="animate-spin"/>:<Check size={16}/>}Continue to Editor<ArrowRight size={16}/></button></div>
    </div>}
  </div>;
}
