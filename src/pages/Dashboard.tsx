import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { subscribeToWebsites } from "../lib/websites";
import type { WebsiteRecord } from "../types";
import { ArrowRight, BarChart3, Clock3, Eye, FilePenLine, Globe2, Plus, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

function timestampLabel(value: unknown) {
  if (!value) return "Just now";
  const candidate = value as { toDate?: () => Date };
  const date = candidate.toDate ? candidate.toDate() : new Date(value as string);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export default function Dashboard() {
  const { user, profile, policy, workspace } = useAuth();
  const [sites, setSites] = useState<WebsiteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    return subscribeToWebsites(user.uid, (items) => {
      setSites(items.sort((a, b) => {
        const ad = a.updatedAt as { seconds?: number } | undefined;
        const bd = b.updatedAt as { seconds?: number } | undefined;
        return (bd?.seconds || 0) - (ad?.seconds || 0);
      }));
      setLoading(false);
    }, (reason) => {
      setError(reason.message);
      setLoading(false);
    }, profile?.workspaceId);
  }, [user, profile?.workspaceId]);

  const published = sites.filter((site) => site.status === "published").length;
  const maxWebsites = policy?.maxWebsites ?? 0;
  const remainingQuota = Math.max(0, maxWebsites - sites.length);
  const cards = [
    { label: "Total websites", value: `${sites.length} / ${maxWebsites}`, icon: Globe2, tone: "from-indigo-500/20 text-indigo-300" },
    { label: "Remaining quota", value: remainingQuota, icon: Sparkles, tone: "from-violet-500/15 text-violet-300" },
    { label: "Published", value: published, icon: Eye, tone: "from-emerald-500/15 text-emerald-300" },
    { label: "Draft websites", value: sites.length - published, icon: FilePenLine, tone: "from-amber-500/15 text-amber-300" },
  ];

  return <div>
    <section className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">{workspace?.name || "Workspace overview"}</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Good to see you{user?.displayName ? `, ${user.displayName.split(" ")[0]}` : ""}</h1><p className="mt-2 text-sm text-slate-400">Create, manage and publish your websites from your isolated workspace.</p></div>
      <Link to="/create" className="btn btn-primary h-11 px-5"><Plus size={17} />Create New Website</Link>
    </section>

    {error && <div role="alert" className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">Could not load websites: {error}</div>}

    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ label, value, icon: Icon, tone }) => <article key={label} className="panel p-5"><div className="flex items-start justify-between"><div><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-3xl font-bold">{loading ? "—" : value}</p></div><div className={`grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br ${tone}`}><Icon size={19} /></div></div></article>)}
    </section>

    <section className="mt-7 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,.45fr)]">
      <div>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Recently edited websites</h2><Link to="/websites" className="flex items-center gap-1 text-sm font-medium text-indigo-300 hover:text-indigo-200">View all <ArrowRight size={14} /></Link></div>
        {loading ? <div className="panel p-8 text-sm text-slate-500">Loading websites…</div> : sites.length === 0 ? <div className="panel flex min-h-72 flex-col items-center justify-center p-8 text-center"><div className="grid h-14 w-14 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-300"><Globe2 size={27} /></div><h3 className="mt-4 text-lg font-semibold">Create your first website</h3><p className="mt-2 max-w-sm text-sm text-slate-400">Choose a category and start with a blank canvas or a ready-made template.</p><Link to="/create" className="btn btn-primary mt-5"><Plus size={16} />Create website</Link></div> : <div className="grid gap-4 sm:grid-cols-2">
          {sites.slice(0, 4).map((site) => {
            const snapshotHtml = typeof (site.importMetadata as { snapshotHtml?: unknown } | undefined)?.snapshotHtml === "string"
              ? (site.importMetadata as { snapshotHtml: string }).snapshotHtml
              : "";
            return <Link key={site.id} to={`/builder/${site.id}`} className="group panel overflow-hidden p-3 transition hover:-translate-y-0.5 hover:border-indigo-400/40"><div className="relative h-36 overflow-hidden rounded-xl bg-gradient-to-br from-indigo-500/25 via-slate-800 to-cyan-500/10">{snapshotHtml ? <iframe title={`${site.name} preview`} srcDoc={snapshotHtml} sandbox="allow-same-origin" scrolling="no" className="pointer-events-none h-[800px] w-[1280px] origin-top-left scale-[0.26] border-0 bg-white" /> : <><div className="absolute left-4 top-4 h-3 w-24 rounded-full bg-slate-100/80" /><div className="absolute left-4 top-9 h-7 w-36 rounded-lg bg-slate-100/90" /><div className="absolute bottom-4 right-4 h-16 w-24 rounded-lg bg-indigo-500/80" /></>}</div><div className="flex items-center justify-between px-1 pb-1 pt-4"><div className="min-w-0"><h3 className="truncate font-semibold">{site.name}</h3><p className="mt-1 text-xs text-slate-500">{timestampLabel(site.updatedAt)} · {site.category}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${site.status === "published" ? "bg-emerald-500/10 text-emerald-300" : "bg-slate-700/60 text-slate-300"}`}>{site.status}</span></div></Link>;
          })}
        </div>}
      </div>

      <aside><h2 className="mb-4 text-lg font-semibold">Recent activities</h2><div className="panel divide-y divide-slate-800/70 p-1">{sites.length ? sites.slice(0, 5).map((site) => <div key={site.id} className="flex gap-3 px-3 py-3"><div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-500/10 text-indigo-300"><Clock3 size={15} /></div><div className="min-w-0"><p className="truncate text-sm text-slate-300">Updated <span className="font-medium text-slate-100">{site.name}</span></p><p className="mt-1 text-xs text-slate-500">{timestampLabel(site.updatedAt)}</p></div></div>) : <div className="px-4 py-8 text-center text-sm text-slate-500">No recent activity</div>}</div></aside>
    </section>

    <div className="mt-5 flex items-center gap-3 rounded-2xl border border-indigo-400/10 bg-gradient-to-r from-indigo-500/[0.08] to-violet-500/[0.04] p-4 text-sm text-slate-400"><BarChart3 size={18} className="text-indigo-300" /><span>Workspace analytics are ready to expand as your websites grow.</span></div>
  </div>;
}