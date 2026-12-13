import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, CircleHelp, Image as ImageIcon, LayoutTemplate, LockKeyhole, Mail, ShieldCheck, UploadCloud } from "lucide-react";
import { collection, deleteDoc, doc, getDoc, onSnapshot, query, setDoc, where } from "firebase/firestore";
import { updateProfile } from "firebase/auth";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../lib/firebase";
import { apiFetch } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { subscribeToWebsites } from "../lib/websites";
import type { MediaRecord, WebsiteRecord } from "../types";

export function TemplatesPage() {
  const templates = [
    ["Modern Business", "Business", "#6366f1"], ["Creative Portfolio", "Portfolio", "#a855f7"],
    ["Editorial Blog", "Blog", "#0ea5e9"], ["Premium Store", "Ecommerce", "#10b981"],
    ["Bold Agency", "Agency", "#f97316"], ["Table Restaurant", "Restaurant", "#ef4444"],
    ["Learning Hub", "Education", "#14b8a6"], ["Launch Page", "Landing Page", "#8b5cf6"],
  ] as const;
  return <div><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Template library</p><h1 className="mt-2 text-3xl font-bold">Templates</h1><p className="mt-2 text-sm text-slate-400">Choose a starting point for a new website.</p></div><div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{templates.map(([name, category, color]) => <article key={name} className="panel overflow-hidden p-3"><div className="h-44 rounded-xl p-5" style={{ background: `linear-gradient(145deg, ${color}55, #1e293b)` }}><div className="h-2 w-16 rounded-full bg-white/75" /><div className="mt-5 h-8 w-32 rounded-lg bg-white/90" /><div className="mt-3 h-2 w-36 rounded-full bg-white/50" /><div className="mt-8 h-8 w-20 rounded-lg" style={{ backgroundColor: color }} /></div><div className="px-1 pb-1 pt-4"><p className="font-semibold">{name}</p><p className="mt-1 text-xs text-slate-500">{category}</p><Link to="/create" className="btn btn-muted mt-4 h-9 w-full text-sm"><LayoutTemplate size={14} />Use template</Link></div></article>)}</div></div>;
}

export function MediaPage() {
  const { user, profile, policy } = useAuth();
  const [items, setItems] = useState<MediaRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const workspaceId = profile?.workspaceId || `ws_${user?.uid || ""}`;

  async function load() {
    if (!user) return;
    try {
      const res = await apiFetch<{ items: MediaRecord[] }>("/api/workspace/media");
      setItems(res.items);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load media."); }
  }

  useEffect(() => { void load(); }, [user]);

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    if (!user || !event.target.files?.[0]) return;
    const file = event.target.files[0];
    setBusy(true); setError("");
    try {
      await apiFetch("/api/workspace/media/check-upload", {
        method: "POST",
        body: JSON.stringify({ sizeBytes: file.size }),
      });
      const storagePath = `workspaces/${workspaceId}/media/${Date.now()}-${file.name}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file);
      const url = await getDownloadURL(fileRef);
      await apiFetch("/api/workspace/media", {
        method: "POST",
        body: JSON.stringify({ name: file.name, url, storagePath, sizeBytes: file.size, contentType: file.type }),
      });
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not upload media."); }
    finally { setBusy(false); event.target.value = ""; }
  }

  return <div><div className="mb-7 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Assets · Limit {policy?.storageLimitMb ?? 250} MB</p><h1 className="mt-2 text-3xl font-bold">Media Library</h1></div><label className="btn btn-primary h-11 cursor-pointer"><UploadCloud size={16} />{busy ? "Uploading…" : "Upload media"}<input type="file" accept="image/*" className="hidden" onChange={upload} disabled={busy} /></label></div>{error && <div className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}<div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">{items.map((item) => <article key={item.id || item.url} className="panel overflow-hidden p-2"><img src={item.url} alt={item.name} className="h-36 w-full rounded-lg object-cover" /><p className="truncate px-1 py-2 text-xs text-slate-400">{item.name}</p></article>)}</div>{items.length === 0 && <div className="panel flex min-h-72 flex-col items-center justify-center text-center"><ImageIcon size={28} className="text-indigo-300" /><h2 className="mt-4 font-semibold">No media uploaded</h2><p className="mt-2 text-sm text-slate-500">Upload images to use across your websites.</p></div>}</div>;
}

export function AnalyticsPage() {
  const { user, profile } = useAuth();
  const [sites, setSites] = useState<WebsiteRecord[]>([]);
  const [leads, setLeads] = useState<{ id: string; websiteName?: string; fields: Record<string, string>; submittedAt?: unknown }[]>([]);
  useEffect(() => { if (!user) return; return subscribeToWebsites(user.uid, setSites, () => undefined, profile?.workspaceId); }, [user, profile?.workspaceId]);
  useEffect(() => {
    if (!user || !profile?.workspaceId) return;
    const q = query(collection(db, "formSubmissions"), where("ownerId", "==", user.uid), where("workspaceId", "==", profile.workspaceId));
    return onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, websiteName: String(d.data().websiteName || ""), fields: (d.data().fields || {}) as Record<string, string>, submittedAt: d.data().submittedAt }));
      items.sort((a, b) => ((b.submittedAt as { seconds?: number } | undefined)?.seconds || 0) - ((a.submittedAt as { seconds?: number } | undefined)?.seconds || 0));
      setLeads(items);
    }, () => undefined);
  }, [user, profile?.workspaceId]);
  const published = sites.filter((site) => site.status === "published").length;
  return <div><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Performance</p><h1 className="mt-2 text-3xl font-bold">Analytics &amp; Form Leads</h1></div><div className="grid gap-4 sm:grid-cols-4"><div className="panel p-5"><p className="text-sm text-slate-400">Total websites</p><p className="mt-3 text-3xl font-bold">{sites.length}</p></div><div className="panel p-5"><p className="text-sm text-slate-400">Published</p><p className="mt-3 text-3xl font-bold">{published}</p></div><div className="panel p-5"><p className="text-sm text-slate-400">Drafts</p><p className="mt-3 text-3xl font-bold">{sites.length - published}</p></div><div className="panel p-5"><p className="text-sm text-slate-400">Form Submissions</p><p className="mt-3 text-3xl font-bold">{leads.length}</p></div></div><div className="panel mt-5 p-6"><h2 className="text-lg font-semibold">Form Submissions</h2><p className="mt-1 text-xs text-slate-500">Inquiries submitted from your website forms appear here.</p>{leads.length === 0 ? <div className="flex min-h-48 flex-col items-center justify-center text-center"><BarChart3 size={28} className="text-indigo-300" /><p className="mt-3 text-sm text-slate-500">No form submissions yet.</p></div> : <div className="mt-4 grid gap-3 md:grid-cols-2">{leads.map((lead) => <div key={lead.id} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs space-y-1.5"><div className="flex items-center justify-between border-b border-slate-800 pb-2"><span className="font-semibold text-indigo-300">{lead.websiteName || "Website"}</span><button type="button" onClick={() => deleteDoc(doc(db, "formSubmissions", lead.id))} className="text-rose-400 hover:text-rose-300">Delete</button></div>{Object.entries(lead.fields).map(([k, v]) => <div key={k}><span className="text-slate-500">{k}: </span><span className="text-slate-200">{v}</span></div>)}</div>)}</div>}</div></div>;
}

export function SettingsPage() {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "users", user.uid)).then((snapshot) => { if (snapshot.exists()) setEmailNotifications(snapshot.data().emailNotifications !== false); });
  }, [user]);

  async function save() {
    if (!user) return;
    setBusy(true); setMessage("");
    try { await updateProfile(user, { displayName: displayName.trim() }); await setDoc(doc(db, "users", user.uid), { displayName: displayName.trim(), emailNotifications }, { merge: true }); setMessage("Settings saved successfully."); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : "Could not save settings."); }
    finally { setBusy(false); }
  }

  return <div className="max-w-3xl"><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Account preferences</p><h1 className="mt-2 text-3xl font-bold">Settings</h1></div><div className="panel p-6"><h2 className="font-semibold">Profile</h2><div className="mt-5 grid gap-4 sm:grid-cols-2"><div><label className="mb-2 block text-sm text-slate-300">Display name</label><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="field" /></div><div><label className="mb-2 block text-sm text-slate-300">Email address</label><input value={user?.email || ""} disabled className="field opacity-60" /></div></div><label className="mt-5 flex items-start gap-3 text-sm text-slate-400"><input type="checkbox" checked={emailNotifications} onChange={(event) => setEmailNotifications(event.target.checked)} className="mt-0.5 accent-indigo-500" />Email workspace updates</label>{message && <p className="mt-4 text-sm text-indigo-300">{message}</p>}<button type="button" onClick={save} disabled={busy} className="btn btn-primary mt-5">{busy ? "Saving…" : "Save changes"}</button></div></div>;
}

export function HelpPage() {
  return <div className="max-w-4xl"><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Support center</p><h1 className="mt-2 text-3xl font-bold">Help &amp; Support</h1></div><div className="grid gap-4 md:grid-cols-3"><div className="panel p-5"><CircleHelp className="text-indigo-300" /><h2 className="mt-4 font-semibold">Getting started</h2><p className="mt-2 text-sm text-slate-400">Create a website, add blocks, and save your progress from the builder.</p></div><div className="panel p-5"><LockKeyhole className="text-emerald-300" /><h2 className="mt-4 font-semibold">Account security</h2><p className="mt-2 text-sm text-slate-400">Use Firebase Authentication and a strong password to protect your workspace.</p></div><div className="panel p-5"><Mail className="text-sky-300" /><h2 className="mt-4 font-semibold">Contact support</h2><p className="mt-2 text-sm text-slate-400">For project assistance, contact your workspace administrator.</p></div></div><div className="panel mt-5 flex gap-3 p-5 text-sm text-slate-400"><ShieldCheck className="shrink-0 text-emerald-300" />WebCraft Pro uses Firestore security rules to keep your websites private to your account.</div></div>;
}
