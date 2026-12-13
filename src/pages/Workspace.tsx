import { useEffect, useState } from "react";
import { CheckCircle2, FolderKanban, Globe2, HardDrive, KeyRound, Save, XCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../lib/api";

function formatDate(value: unknown) {
  if (!value) return "—";
  const candidate = value as { toDate?: () => Date; seconds?: number };
  const date = candidate.toDate
    ? candidate.toDate()
    : candidate.seconds
      ? new Date(candidate.seconds * 1000)
      : new Date(value as string);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export default function WorkspacePage() {
  const { user, profile, policy, workspace, refreshContext } = useAuth();
  const [wsName, setWsName] = useState(workspace?.name || "");
  const [counts, setCounts] = useState({ websites: workspace?.websiteCount || 0, published: 0, media: 0 });
  const [storageUsedBytes, setStorageUsedBytes] = useState(workspace?.storageUsedBytes || 0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setWsName(workspace?.name || "");
  }, [workspace?.name]);

  useEffect(() => {
    apiFetch<{
      workspace: { name: string; websiteCount: number; storageUsedBytes: number };
      counts: { websites: number; published: number; media: number };
    }>("/api/workspace/me")
      .then((res) => {
        setCounts(res.counts);
        setStorageUsedBytes(res.workspace.storageUsedBytes || 0);
        if (res.workspace.name) setWsName(res.workspace.name);
      })
      .catch(() => undefined);
  }, []);

  async function saveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!wsName.trim()) return;
    setSaving(true);
    setMessage("");
    try {
      await apiFetch("/api/workspace/settings", {
        method: "PATCH",
        body: JSON.stringify({ name: wsName.trim() }),
      });
      await refreshContext();
      setMessage("Workspace settings updated.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not update workspace.");
    } finally {
      setSaving(false);
    }
  }

  const maxWebsites = policy?.maxWebsites ?? 0;
  const websitePct = maxWebsites > 0 ? Math.min(100, Math.round((counts.websites / maxWebsites) * 100)) : 100;
  const storageLimitMb = policy?.storageLimitMb ?? 250;
  const storageUsedMb = Math.round((storageUsedBytes / (1024 * 1024)) * 10) / 10;
  const storagePct = storageLimitMb > 0 ? Math.min(100, Math.round((storageUsedMb / storageLimitMb) * 100)) : 0;

  const permissions = [
    ["Import Website", policy?.canImportWebsite],
    ["Publish Website", policy?.canPublishWebsite],
    ["Media Upload", policy?.canUploadMedia],
    ["Custom Domain", policy?.canUseCustomDomain],
    ["Website Export", policy?.canExportWebsite],
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Isolated tenant environment</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">My Workspace</h1>
        <p className="mt-2 text-sm text-slate-400">Your dedicated workspace, resource quotas, and assigned policy permissions.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="panel p-5">
          <div className="flex items-center justify-between text-sm text-slate-400">
            <span>Workspace Status</span>
            <FolderKanban size={18} className="text-indigo-300" />
          </div>
          <p className="mt-3 text-xl font-bold capitalize">{workspace?.status || profile?.status || "active"}</p>
          <p className="mt-1 text-xs text-slate-500">Created {formatDate(workspace?.createdAt)}</p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between text-sm text-slate-400">
            <span>Website Quota</span>
            <Globe2 size={18} className="text-emerald-300" />
          </div>
          <p className="mt-3 text-xl font-bold">{counts.websites} / {maxWebsites}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${websitePct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{Math.max(0, maxWebsites - counts.websites)} websites remaining</p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between text-sm text-slate-400">
            <span>Storage Quota</span>
            <HardDrive size={18} className="text-amber-300" />
          </div>
          <p className="mt-3 text-xl font-bold">{storageUsedMb} MB / {storageLimitMb} MB</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-amber-400" style={{ width: `${storagePct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{counts.media} media assets stored</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={saveWorkspace} className="panel p-6">
          <h2 className="text-lg font-semibold">Workspace Details</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-slate-400">Workspace Name</label>
              <input value={wsName} onChange={(e) => setWsName(e.target.value)} className="field" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs text-slate-400">Workspace ID</label>
                <input value={workspace?.workspaceId || profile?.workspaceId || "—"} disabled className="field font-mono text-xs opacity-60" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-slate-400">Owner ID</label>
                <input value={workspace?.ownerId || user?.uid || "—"} disabled className="field font-mono text-xs opacity-60" />
              </div>
            </div>
            {message && <p className="text-sm text-indigo-300">{message}</p>}
            <button type="submit" disabled={saving} className="btn btn-primary">
              <Save size={15} /> {saving ? "Saving…" : "Save Workspace"}
            </button>
          </div>
        </form>

        <div className="panel p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Assigned Policy Permissions</h2>
            <KeyRound size={18} className="text-indigo-300" />
          </div>
          <p className="mt-1 text-xs text-slate-400">Template Access: <span className="font-semibold uppercase text-indigo-300">{policy?.templateAccess || "all"}</span></p>
          <div className="mt-4 divide-y divide-slate-800/80">
            {permissions.map(([label, enabled]) => (
              <div key={label} className="flex items-center justify-between py-3 text-sm">
                <span className="text-slate-300">{label}</span>
                {enabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                    <CheckCircle2 size={13} /> Allowed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300">
                    <XCircle size={13} /> Restricted
                  </span>
                )}
              </div>
            ))}
          </div>
          {profile?.expiryDate && (
            <p className="mt-4 text-xs text-amber-300">Account expires on: {formatDate(profile.expiryDate)}</p>
          )}
        </div>
      </div>
    </div>
  );
}

