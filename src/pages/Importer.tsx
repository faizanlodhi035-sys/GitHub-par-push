import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight, Check, Download, Globe, Image as ImageIcon, LoaderCircle,
  ScanSearch, ShieldCheck, TriangleAlert, X,
} from "lucide-react";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { useAuth } from "../context/AuthContext";
import { storage } from "../lib/firebase";
import { createWebsite } from "../lib/websites";
import type { ImportAnalysis } from "../types/import";

function validateUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch { return false; }
}

export default function Importer() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [step, setStep] = useState<"input" | "analyzing" | "preview">("input");
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [storedAssets, setStoredAssets] = useState<Record<string, string>>({});
  const [assetBusy, setAssetBusy] = useState("");

  async function analyze(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!validateUrl(url.trim())) { setError("Enter a valid public HTTP or HTTPS website URL."); return; }
    if (!user) { setError("Sign in before importing a website."); return; }

    setStep("analyzing");
    setImportProgress(18);
    try {
      const token = await user.getIdToken();
      setImportProgress(44);
      const response = await fetch("/api/import/analyze", {
        method: "POST",
        headers: { "Content-Type":"application/json", Authorization:`Bearer ${token}` },
        body: JSON.stringify({ url:url.trim() }),
      });
      const data = await response.json();
      setImportProgress(78);
      if (!response.ok) throw new Error(data.error || "Website analysis failed.");
      setAnalysis(data as ImportAnalysis);
      setImportProgress(100);
      setStep("preview");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not analyze this website.");
      setStep("input");
      setImportProgress(0);
    }
  }

  async function storeAsset(assetUrl: string) {
    if (!user) return;
    setAssetBusy(assetUrl);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/import/asset?url=${encodeURIComponent(assetUrl)}`, { headers:{Authorization:`Bearer ${token}`} });
      if (!response.ok) {
        const data = await response.json().catch(() => ({ error:"Asset could not be downloaded." }));
        throw new Error(data.error);
      }
      const blob = await response.blob();
      const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : blob.type === "image/gif" ? "gif" : "jpg";
      const file = ref(storage, `users/${user.uid}/media/imported-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`);
      await uploadBytes(file, blob, { contentType:blob.type });
      const downloadUrl = await getDownloadURL(file);
      setStoredAssets((current) => ({ ...current, [assetUrl]:downloadUrl }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not store this asset.");
    } finally { setAssetBusy(""); }
  }

  async function confirmImport() {
    if (!user || !analysis) return;
    setConfirming(true);
    setError("");
    try {
      const rewrittenElements = analysis.elements.map((element) => {
        if (element.type !== "image") return element;
        return { ...element, content:storedAssets[element.content] || element.content };
      });
      const ref = await createWebsite(user.uid, {
        name: analysis.name,
        description: `Imported from ${analysis.originalUrl}`,
        category: "Landing Page",
        templateId: "imported",
        thumbnail: analysis.designTokens.colors.primary,
        originalUrl: analysis.originalUrl,
        designTokens: analysis.designTokens,
        importMetadata: {
          status:"completed",
          analyzedSections:analysis.sections.map((section) => section.label),
          warnings:analysis.warnings,
          unsupported:analysis.unsupported,
          assets:analysis.assets,
          aiUsed:Boolean(analysis.aiUsed),
        },
        pages: [{ id:"home", name:"Home", path:"/", blocks:rewrittenElements, elements:rewrittenElements }],
      });
      navigate(`/builder/${ref.id}`, { replace:true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the imported website.");
    } finally { setConfirming(false); }
  }

  return <div className="mx-auto max-w-6xl">
    <div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Website import</p><h1 className="mt-2 text-3xl font-bold">Import a live website</h1><p className="mt-2 max-w-2xl text-sm text-slate-400">Analyze a public website you own or are authorized to recreate, then review and confirm the editable result.</p></div>

    {step === "input" && <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
      <section className="panel p-6 sm:p-8"><div className="grid h-12 w-12 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300"><ScanSearch size={23}/></div><h2 className="mt-5 text-xl font-semibold">Enter website URL</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Only public HTTP and HTTPS pages are analyzed. Private networks, localhost, scripts, paywalls and protected content are not imported.</p>
        <form onSubmit={analyze} className="mt-6"><label htmlFor="import-url" className="mb-2 block text-sm font-medium text-slate-300">Website URL</label><div className="flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Globe size={17} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500"/><input id="import-url" value={url} onChange={(event)=>setUrl(event.target.value)} placeholder="https://example.com" className="field h-12 pl-10" /></div><button type="submit" className="btn btn-primary h-12 px-5"><ScanSearch size={16}/>Analyze Website<ArrowRight size={16}/></button></div></form>
        {error && <div role="alert" className="mt-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
      </section>
      <aside className="grid gap-4"><div className="panel p-5"><ShieldCheck size={20} className="text-emerald-300"/><h3 className="mt-3 font-semibold">Permission-first import</h3><p className="mt-2 text-sm leading-6 text-slate-400">Import only websites you own or have permission to reproduce.</p></div><div className="panel p-5"><TriangleAlert size={20} className="text-amber-300"/><h3 className="mt-3 font-semibold">Approximate reconstruction</h3><p className="mt-2 text-sm leading-6 text-slate-400">Unsupported elements and complex interactions may require manual editing.</p></div></aside>
    </div>}

    {step === "analyzing" && <section className="panel flex min-h-[480px] flex-col items-center justify-center p-8 text-center"><div className="grid h-16 w-16 place-items-center rounded-2xl bg-indigo-500/15 text-indigo-300"><LoaderCircle size={30} className="animate-spin" /></div><h2 className="mt-5 text-xl font-semibold">Analyzing website</h2><p className="mt-2 text-sm text-slate-400">Validating the URL and reconstructing safe editable components…</p><div className="mt-7 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all" style={{width:`${importProgress}%`}} /></div><p className="mt-3 text-xs text-slate-500">{importProgress}% complete</p></section>}

    {step === "preview" && analysis && <div>
      {error && <div role="alert" className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
      <section className="panel p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs text-slate-500">Original website</p><h2 className="mt-1 text-xl font-semibold">{analysis.name}</h2><a href={analysis.originalUrl} target="_blank" rel="noreferrer" className="mt-1 block truncate text-sm text-indigo-300 hover:text-indigo-200">{analysis.originalUrl}</a></div><div className="flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300"><Check size={13}/>Analysis complete</div></div>
        <div className="mt-6 grid gap-4 md:grid-cols-[1fr_320px]"><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/30"><div className="flex h-9 items-center gap-1.5 border-b border-slate-800 px-3"><span className="h-2 w-2 rounded-full bg-rose-400"/><span className="h-2 w-2 rounded-full bg-amber-400"/><span className="h-2 w-2 rounded-full bg-emerald-400"/></div><div className="p-5 sm:p-8" style={{background:analysis.designTokens.colors.background,color:analysis.designTokens.colors.text}}><div className="h-3 w-24 rounded-full" style={{background:analysis.designTokens.colors.primary}}/><div className="mt-6 h-9 w-64 max-w-full rounded-lg" style={{background:analysis.designTokens.colors.secondary}}/><div className="mt-3 h-3 w-80 max-w-full rounded-full opacity-50" style={{background:analysis.designTokens.colors.text}}/><div className="mt-7 h-9 w-28 rounded-lg" style={{background:analysis.designTokens.colors.accent}}/><div className="mt-8 grid gap-3 sm:grid-cols-3">{analysis.sections.slice(0,3).map((section,index)=><div key={`${section.label}-${index}`} className="rounded-lg border p-3" style={{borderColor:`${analysis.designTokens.colors.primary}55`}}><p className="text-xs font-semibold">{section.label}</p><p className="mt-2 line-clamp-2 text-xs opacity-60">{section.text}</p></div>)}</div></div></div>
        <aside className="panel p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Design system</p><div className="mt-4 flex gap-2">{Object.entries(analysis.designTokens.colors).map(([name,color])=><div key={name} className="flex-1"><div className="h-10 rounded-lg border border-white/10" style={{background:color}}/><p className="mt-1 text-center text-[9px] capitalize text-slate-500">{name}</p></div>)}</div><div className="mt-5 border-t border-slate-800 pt-4"><p className="text-xs text-slate-500">Typography</p><p className="mt-2 text-sm"><span className="text-slate-400">Heading:</span> {analysis.designTokens.typography.heading}</p><p className="mt-1 text-sm"><span className="text-slate-400">Body:</span> {analysis.designTokens.typography.body}</p></div><div className="mt-4 border-t border-slate-800 pt-4"><p className="text-xs text-slate-500">Detected sections</p><div className="mt-2 flex flex-wrap gap-1.5">{analysis.sections.slice(0,8).map((section,index)=><span key={`${section.type}-${index}`} className="rounded-full bg-slate-800 px-2 py-1 text-[10px] text-slate-300">{section.label}</span>)}</div></div></aside></div>
      </section>

      <section className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]"><div className="panel p-5"><div className="flex items-center justify-between"><div><p className="text-xs text-slate-500">Assets</p><h3 className="mt-1 font-semibold">Detected images</h3></div><span className="text-xs text-slate-500">{analysis.assets.length} found</span></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{analysis.assets.slice(0,8).map((asset,index)=><div key={`${asset.url}-${index}`} className="overflow-hidden rounded-xl border border-slate-800"><img src={storedAssets[asset.url] || asset.url} alt={asset.alt} className="h-24 w-full object-cover" onError={(event)=>{event.currentTarget.style.display="none"}}/><button type="button" disabled={assetBusy===asset.url} onClick={()=>storeAsset(asset.url)} className="flex h-9 w-full items-center justify-center gap-1 text-[10px] text-slate-400 hover:text-indigo-300"><Download size={12}/>{storedAssets[asset.url]?"Stored":assetBusy===asset.url?"Importing…":"Store asset"}</button></div>)}</div>{analysis.assets.length===0&&<div className="mt-4 flex min-h-32 items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-500"><ImageIcon size={18} className="mr-2"/>No images detected</div>}</div>
      <aside className="panel p-5"><p className="text-xs text-slate-500">Import report</p><h3 className="mt-1 font-semibold">Warnings & limitations</h3>{analysis.warnings.length?<ul className="mt-4 grid gap-2">{analysis.warnings.map((warning,index)=><li key={index} className="flex gap-2 text-xs leading-5 text-amber-200/80"><TriangleAlert size={13} className="mt-0.5 shrink-0"/><span>{warning}</span></li>)}</ul>:<p className="mt-4 text-xs text-emerald-300">No major reconstruction warnings detected.</p>}<p className="mt-4 border-t border-slate-800 pt-4 text-xs text-slate-500">AI reconstruction: {analysis.aiUsed?"Used":"Basic HTML analysis"}</p></aside></section>

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <button type="button" onClick={() => { setStep("input"); setAnalysis(null); setError(""); }} className="btn btn-muted">
          <X size={16} /> Start over
        </button>
        <button type="button" onClick={confirmImport} disabled={confirming} className="btn btn-primary h-11 px-5">
          {confirming ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
          {confirming ? "Creating website…" : "Confirm & open in editor"}
        </button>
      </div>
    </div>}
  </div>;
}