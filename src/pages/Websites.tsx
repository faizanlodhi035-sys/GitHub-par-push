import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, Eye, Globe2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { deleteWebsite, duplicateWebsite, exportWebsite, subscribeToWebsites, updateWebsite } from "../lib/websites";
import type { WebsiteRecord } from "../types";

function dateLabel(value: unknown) {
  if (!value) return "Just now";
  const candidate = value as { toDate?: () => Date };
  const date = candidate.toDate ? candidate.toDate() : new Date(value as string);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export default function Websites() {
  const { user, profile, policy } = useAuth();
  const [sites, setSites] = useState<WebsiteRecord[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "draft" | "published">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!user) return;
    return subscribeToWebsites(user.uid, (items) => {
      setSites(items);
      setLoading(false);
    }, (reason) => {
      setError(reason.message);
      setLoading(false);
    }, profile?.workspaceId);
  }, [user, profile?.workspaceId]);

  const filtered = useMemo(() => sites.filter((site) => {
    const matchesSearch = site.name.toLowerCase().includes(search.trim().toLowerCase()) || site.category.toLowerCase().includes(search.trim().toLowerCase());
    return matchesSearch && (status === "all" || site.status === status);
  }), [sites, search, status]);

  async function duplicate(site: WebsiteRecord) {
    if (!user) return;
    setBusyId(site.id);
    try { await duplicateWebsite(user.uid, site); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not duplicate website."); }
    finally { setBusyId(""); }
  }

  async function remove(site: WebsiteRecord) {
    if (!user || !window.confirm(`Delete “${site.name}”? This cannot be undone.`)) return;
    setBusyId(site.id);
    try { await deleteWebsite(user.uid, site.id); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete website."); }
    finally { setBusyId(""); }
  }

  async function toggleStatus(site: WebsiteRecord) {
    if (!user) return;
    setBusyId(site.id);
    setError("");
    try { await updateWebsite(user.uid, site.id, { status: site.status === "published" ? "draft" : "published" }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update website status."); }
    finally { setBusyId(""); }
  }

  async function downloadExport(site: WebsiteRecord) {
    setBusyId(site.id);
    setError("");
    try {
      const payload = await exportWebsite(site.id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "website"}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export website.");
    } finally {
      setBusyId("");
    }
  }

  return <div>
    <section className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Website management</p><h1 className="mt-2 text-3xl font-bold tracking-tight">My Websites</h1><p className="mt-2 text-sm text-slate-400">Manage all your website projects in one place.</p></div>
      <Link to="/create" className="btn btn-primary h-11 px-4"><Plus size={17} />Create Website</Link>
    </section>

    {error && <div role="alert" className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}

    <section className="mb-5 flex flex-col gap-3 sm:flex-row">
      <div className="relative flex-1"><Search size={17} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search websites…" className="field h-11 pl-10" /></div>
      <select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="field h-11 sm:w-44"><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select>
    </section>

    {loading ? <div className="panel p-10 text-center text-sm text-slate-500">Loading websites…</div> : filtered.length === 0 ? <div className="panel flex min-h-72 flex-col items-center justify-center p-8 text-center"><div className="grid h-14 w-14 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-300"><Globe2 size={27} /></div><h2 className="mt-4 text-lg font-semibold">{sites.length ? "No matching websites" : "No websites yet"}</h2><p className="mt-2 text-sm text-slate-400">{sites.length ? "Try changing your search or status filter." : "Create your first website to get started."}</p>{!sites.length && <Link to="/create" className="btn btn-primary mt-5"><Plus size={16} />Create website</Link>}</div> : <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {filtered.map((site) => {
        const snapshotHtml = typeof (site.importMetadata as { snapshotHtml?: unknown } | undefined)?.snapshotHtml === "string"
          ? (site.importMetadata as { snapshotHtml: string }).snapshotHtml
          : "";
        return <article key={site.id} className="group overflow-hidden rounded-2xl border border-slate-800/80 bg-[#111827]/90 transition hover:-translate-y-0.5 hover:border-indigo-400/35 hover:shadow-xl hover:shadow-black/20">
        <div className="relative h-44 overflow-hidden bg-gradient-to-br from-indigo-500/25 via-slate-800 to-cyan-500/10">
          {snapshotHtml ? (
            <iframe
              title={`${site.name} preview`}
              srcDoc={snapshotHtml}
              sandbox="allow-same-origin"
              scrolling="no"
              className="pointer-events-none h-[800px] w-[1280px] origin-top-left scale-[0.28] border-0 bg-white"
            />
          ) : (
            <><div className="absolute left-5 top-5 h-3 w-24 rounded-full bg-slate-100/75" /><div className="absolute left-5 top-11 h-8 w-40 rounded-lg bg-slate-100/90" /><div className="absolute bottom-5 right-5 h-20 w-28 rounded-xl bg-indigo-500/70 shadow-xl" /><div className="absolute bottom-5 left-5 h-7 w-20 rounded-lg border border-slate-500/40 bg-slate-900/30" /></>
          )}
          <span className={`absolute right-3 top-3 z-10 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase ${site.status === "published" ? "border-emerald-400/20 bg-emerald-500/15 text-emerald-300" : "border-slate-600/70 bg-slate-900/75 text-slate-300"}`}>{site.status}</span>
        </div>
        <div className="p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate font-semibold">{site.name}</h2><p className="mt-1 text-xs text-slate-500">{site.category} · Edited {dateLabel(site.updatedAt)}</p></div><button type="button" onClick={() => toggleStatus(site)} disabled={busyId === site.id} className="rounded-lg border border-slate-700/80 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-indigo-400/40 hover:text-indigo-200" title={site.status === "published" ? "Move to draft" : "Publish"}>{site.status === "published" ? "Unpublish" : "Publish"}</button></div>
          <div className="mt-5 grid grid-cols-2 gap-2"><Link to={`/builder/${site.id}`} className="btn btn-primary h-10 text-sm"><Pencil size={15} />Edit</Link><Link to={`/builder/${site.id}?preview=1`} className="btn btn-muted h-10 text-sm"><Eye size={15} />Preview</Link></div>
          <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => duplicate(site)} disabled={busyId === site.id} className="btn h-9 border border-slate-800 text-xs text-slate-400 hover:border-slate-700 hover:text-slate-200"><Copy size={14} />Duplicate</button><button type="button" onClick={() => remove(site)} disabled={busyId === site.id} className="btn h-9 border border-slate-800 text-xs text-slate-400 hover:border-rose-400/30 hover:text-rose-300"><Trash2 size={14} />Delete</button></div>
          {policy?.canExportWebsite && (
            <button type="button" onClick={() => downloadExport(site)} disabled={busyId === site.id} className="btn mt-2 h-9 w-full border border-slate-800 text-xs text-slate-400 hover:border-indigo-400/40 hover:text-indigo-200"><Download size={14} />Export Website</button>
          )}
        </div>
      </article>;
      })}
    </div>}
  </div>;
}