import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  Edit3,
  Globe2,
  HardDrive,
  LoaderCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ApiUnavailableError, apiFetch } from "../lib/api";
import {
  createAdminInFirestore,
  deleteAdminInFirestore,
  loadSuperAdminFromFirestore,
  saveSettingsInFirestore,
  updateAdminInFirestore,
} from "../lib/superadminFallback";
import type {
  AdminAccountSummary,
  AuditLogRecord,
  PlatformSettings,
  TemplateAccess,
  WorkspaceRecord,
} from "../types";

type Tab = "overview" | "admins" | "workspaces" | "websites" | "policies" | "settings";

type OverviewResponse = {
  stats: {
    totalAdmins: number;
    activeAdmins: number;
    suspendedAdmins: number;
    expiredAdmins: number;
    totalWorkspaces: number;
    totalWebsites: number;
    publishedWebsites: number;
    totalStorageUsedBytes: number;
    totalStorageLimitMb: number;
  };
  platformSettings: PlatformSettings;
  recentLogs: AuditLogRecord[];
};

type MonitoredWebsite = {
  id: string;
  name: string;
  category: string;
  status: string;
  ownerId: string;
  ownerEmail: string;
  workspaceId: string;
  originalUrl?: string;
  customDomain?: string;
  updatedAt?: string | null;
};

type AdminFormState = {
  fullName: string;
  email: string;
  password: string;
  workspaceName: string;
  maxWebsites: number;
  storageLimitMb: number;
  canImportWebsite: boolean;
  canPublishWebsite: boolean;
  templateAccess: TemplateAccess;
  canUseCustomDomain: boolean;
  canUploadMedia: boolean;
  canExportWebsite: boolean;
  expiryDate: string;
  status: "active" | "suspended";
};

const emptyForm: AdminFormState = {
  fullName: "",
  email: "",
  password: "",
  workspaceName: "",
  maxWebsites: 5,
  storageLimitMb: 250,
  canImportWebsite: true,
  canPublishWebsite: true,
  templateAccess: "all",
  canUseCustomDomain: false,
  canUploadMedia: true,
  canExportWebsite: false,
  expiryDate: "",
  status: "active",
};

function fmtDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(d);
}

function fmtMb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Admin() {
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [admins, setAdmins] = useState<AdminAccountSummary[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [websites, setWebsites] = useState<MonitoredWebsite[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    platformName: "WebCraft Pro",
    defaultMaxWebsites: 5,
    defaultStorageLimitMb: 250,
    maintenanceMode: false,
    supportEmail: "",
  });

  const [search, setSearch] = useState("");
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingUid, setEditingUid] = useState("");
  const [form, setForm] = useState<AdminFormState>(emptyForm);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ov, adm, ws, web, lg] = await Promise.all([
        apiFetch<OverviewResponse>("/api/superadmin/overview"),
        apiFetch<{ admins: AdminAccountSummary[] }>("/api/superadmin/admins"),
        apiFetch<{ workspaces: WorkspaceRecord[] }>("/api/superadmin/workspaces"),
        apiFetch<{ websites: MonitoredWebsite[] }>("/api/superadmin/websites"),
        apiFetch<{ logs: AuditLogRecord[] }>("/api/superadmin/logs"),
      ]);
      setOverview(ov);
      setAdmins(adm.admins);
      setWorkspaces(ws.workspaces);
      setWebsites(web.websites);
      setLogs(lg.logs);
      if (ov.platformSettings) {
        setSettings((prev) => ({ ...prev, ...ov.platformSettings }));
      }
    } catch (err) {
      if (err instanceof ApiUnavailableError) {
        try {
          const fb = await loadSuperAdminFromFirestore();
          setOverview(fb.overview);
          setAdmins(fb.admins);
          setWorkspaces(fb.workspaces);
          setWebsites(fb.websites);
          setLogs(fb.logs);
          setSettings((prev) => ({ ...prev, ...fb.overview.platformSettings }));
          return;
        } catch (fbErr) {
          setError(fbErr instanceof Error ? fbErr.message : "Failed to load Super Admin data from Firestore.");
          return;
        }
      }
      setError(err instanceof Error ? err.message : "Failed to load Super Admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredAdmins = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter(
      (a) =>
        a.displayName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.workspaceId.toLowerCase().includes(q),
    );
  }, [admins, search]);

  function openCreateModal() {
    setForm({
      ...emptyForm,
      maxWebsites: settings.defaultMaxWebsites || 5,
      storageLimitMb: settings.defaultStorageLimitMb || 250,
    });
    setEditingUid("");
    setModalMode("create");
    setError("");
    setNotice("");
  }

  function openEditModal(admin: AdminAccountSummary) {
    setForm({
      fullName: admin.displayName,
      email: admin.email,
      password: "",
      workspaceName: admin.workspace?.name || "",
      maxWebsites: admin.policy?.maxWebsites ?? 5,
      storageLimitMb: admin.policy?.storageLimitMb ?? 250,
      canImportWebsite: Boolean(admin.policy?.canImportWebsite),
      canPublishWebsite: Boolean(admin.policy?.canPublishWebsite),
      templateAccess: admin.policy?.templateAccess || "all",
      canUseCustomDomain: Boolean(admin.policy?.canUseCustomDomain),
      canUploadMedia: Boolean(admin.policy?.canUploadMedia),
      canExportWebsite: Boolean(admin.policy?.canExportWebsite),
      expiryDate: admin.expiryDate ? admin.expiryDate.slice(0, 10) : "",
      status: admin.status === "suspended" ? "suspended" : "active",
    });
    setEditingUid(admin.uid);
    setModalMode("edit");
    setError("");
    setNotice("");
  }

  async function submitAdminForm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (modalMode === "create") {
        let created: { email: string; temporaryPassword: string | null };
        try {
          created = await apiFetch<{ email: string; temporaryPassword: string | null }>(
            "/api/superadmin/admins",
            { method: "POST", body: JSON.stringify(form) },
          );
        } catch (err) {
          if (err instanceof ApiUnavailableError) {
            created = await createAdminInFirestore(form);
          } else {
            throw err;
          }
        }
        setNotice(
          created.temporaryPassword
            ? `Admin ${created.email} created. Temporary password: ${created.temporaryPassword}`
            : `Admin ${created.email} created successfully.`,
        );
      } else if (modalMode === "edit" && editingUid) {
        try {
          await apiFetch(`/api/superadmin/admins/${editingUid}`, {
            method: "PATCH",
            body: JSON.stringify(form),
          });
        } catch (err) {
          if (err instanceof ApiUnavailableError) {
            const target = admins.find((a) => a.uid === editingUid);
            await updateAdminInFirestore(editingUid, target?.workspaceId || "", form);
          } else {
            throw err;
          }
        }
        setNotice("Admin account & policy updated.");
      }
      setModalMode(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(admin: AdminAccountSummary) {
    const nextStatus = admin.status === "suspended" ? "active" : "suspended";
    setError("");
    setNotice("");
    try {
      try {
        await apiFetch(`/api/superadmin/admins/${admin.uid}`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        });
      } catch (err) {
        if (err instanceof ApiUnavailableError) {
          await updateAdminInFirestore(admin.uid, admin.workspaceId, { status: nextStatus });
        } else {
          throw err;
        }
      }
      setNotice(`Admin ${admin.email} is now ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    }
  }

  async function deleteAdmin(admin: AdminAccountSummary) {
    if (!window.confirm(`Delete Admin "${admin.email}" and all their workspace websites/media? This cannot be undone.`)) {
      return;
    }
    setError("");
    setNotice("");
    try {
      try {
        await apiFetch(`/api/superadmin/admins/${admin.uid}`, { method: "DELETE" });
      } catch (err) {
        if (err instanceof ApiUnavailableError) {
          await deleteAdminInFirestore(admin.uid, admin.workspaceId);
        } else {
          throw err;
        }
      }
      setNotice(`Admin ${admin.email} deleted.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete admin.");
    }
  }

  async function savePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      try {
        await apiFetch("/api/superadmin/settings", {
          method: "PATCH",
          body: JSON.stringify(settings),
        });
      } catch (err) {
        if (err instanceof ApiUnavailableError) {
          await saveSettingsInFirestore(settings);
        } else {
          throw err;
        }
      }
      setNotice("Platform settings saved.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: "overview", label: "Platform Overview", icon: Activity },
    { id: "admins", label: "Admin Management", icon: Users },
    { id: "workspaces", label: "Workspaces", icon: Building2 },
    { id: "websites", label: "Website Usage", icon: Globe2 },
    { id: "policies", label: "Policies & Storage", icon: Shield },
    { id: "settings", label: "Platform Settings", icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Platform Control Plane</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Super Admin Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">Manage Admin accounts, quotas, workspaces, policies, and platform settings.</p>
        </div>
        <button type="button" onClick={openCreateModal} className="btn btn-primary h-11 px-4">
          <Plus size={17} /> Create Admin Account
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === id ? "bg-indigo-500/20 text-indigo-200" : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</div>}

      {loading ? (
        <div className="panel flex min-h-52 items-center justify-center gap-2 text-sm text-slate-400">
          <LoaderCircle size={18} className="animate-spin text-indigo-300" /> Loading platform data…
        </div>
      ) : (
        <>
          {tab === "overview" && overview?.stats && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="panel p-5">
                  <p className="text-xs uppercase tracking-wider text-slate-400">Total Admins</p>
                  <p className="mt-2 text-3xl font-bold">{overview.stats.totalAdmins}</p>
                  <p className="mt-1 text-xs text-slate-500">{overview.stats.activeAdmins} active · {overview.stats.suspendedAdmins} suspended · {overview.stats.expiredAdmins} expired</p>
                </div>
                <div className="panel p-5">
                  <p className="text-xs uppercase tracking-wider text-slate-400">Workspaces</p>
                  <p className="mt-2 text-3xl font-bold">{overview.stats.totalWorkspaces}</p>
                  <p className="mt-1 text-xs text-slate-500">Isolated tenant environments</p>
                </div>
                <div className="panel p-5">
                  <p className="text-xs uppercase tracking-wider text-slate-400">Total Websites</p>
                  <p className="mt-2 text-3xl font-bold">{overview.stats.totalWebsites}</p>
                  <p className="mt-1 text-xs text-slate-500">{overview.stats.publishedWebsites} published</p>
                </div>
                <div className="panel p-5">
                  <p className="text-xs uppercase tracking-wider text-slate-400">Storage Used</p>
                  <p className="mt-2 text-3xl font-bold">{fmtMb(overview.stats.totalStorageUsedBytes)}</p>
                  <p className="mt-1 text-xs text-slate-500">Allocated: {overview.stats.totalStorageLimitMb} MB</p>
                </div>
              </div>

              <div className="panel p-5">
                <h2 className="text-lg font-semibold">Recent Policy &amp; Account Audit Logs</h2>
                <div className="mt-4 divide-y divide-slate-800/80">
                  {overview.recentLogs.length === 0 ? (
                    <p className="py-6 text-sm text-slate-500">No audit events recorded yet.</p>
                  ) : (
                    overview.recentLogs.map((log) => (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                        <div>
                          <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-xs text-indigo-300">{log.action}</span>
                          <span className="ml-2 text-slate-300">{log.targetEmail || log.actorEmail}</span>
                        </div>
                        <span className="text-xs text-slate-500">{fmtDate(log.createdAt)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "admins" && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search admins by name, email, or workspace…" className="field pl-10" />
              </div>

              <div className="panel overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Admin</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Websites</th>
                      <th className="px-4 py-3">Storage Limit</th>
                      <th className="px-4 py-3">Permissions</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredAdmins.map((admin) => (
                      <tr key={admin.uid} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-100">{admin.displayName}</div>
                          <div className="text-xs text-slate-500">{admin.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            admin.expired
                              ? "bg-amber-500/15 text-amber-300"
                              : admin.status === "active"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-rose-500/15 text-rose-300"
                          }`}>
                            {admin.expired ? "Expired" : admin.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {admin.websiteCount} / {admin.policy?.maxWebsites ?? 0}
                        </td>
                        <td className="px-4 py-3">{admin.policy?.storageLimitMb ?? 0} MB</td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          {[
                            admin.policy?.canImportWebsite && "Import",
                            admin.policy?.canPublishWebsite && "Publish",
                            admin.policy?.canUploadMedia && "Media",
                            admin.policy?.canExportWebsite && "Export",
                            admin.policy?.canUseCustomDomain && "Domain",
                          ].filter(Boolean).join(", ") || "None"}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">{fmtDate(admin.expiryDate)}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button type="button" onClick={() => openEditModal(admin)} className="btn btn-muted h-8 px-2.5 text-xs" title="Edit Admin & Policy">
                              <Edit3 size={14} /> Edit
                            </button>
                            <button type="button" onClick={() => toggleStatus(admin)} className="btn btn-muted h-8 px-2.5 text-xs" title={admin.status === "suspended" ? "Activate" : "Suspend"}>
                              {admin.status === "suspended" ? <PlayCircle size={14} className="text-emerald-300" /> : <PauseCircle size={14} className="text-amber-300" />}
                            </button>
                            <button type="button" onClick={() => deleteAdmin(admin)} className="btn btn-muted h-8 px-2.5 text-xs text-rose-300 hover:border-rose-500/40" title="Delete Admin">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredAdmins.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">No Admin accounts found. Click "Create Admin Account" to add one.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "workspaces" && (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {workspaces.map((ws) => (
                <div key={ws.workspaceId} className="panel p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold">{ws.name}</h3>
                      <p className="mt-1 text-xs text-slate-500">{ws.ownerEmail || ws.ownerId}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs ${ws.status === "active" ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>{ws.status}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-400">
                    <div className="rounded-lg border border-slate-800 p-2.5">
                      <p className="text-slate-500">Websites</p>
                      <p className="mt-1 text-base font-semibold text-slate-100">{ws.websiteCount || 0}</p>
                    </div>
                    <div className="rounded-lg border border-slate-800 p-2.5">
                      <p className="text-slate-500">Storage Used</p>
                      <p className="mt-1 text-base font-semibold text-slate-100">{fmtMb(ws.storageUsedBytes || 0)}</p>
                    </div>
                  </div>
                  <p className="mt-3 truncate font-mono text-[11px] text-slate-500">ID: {ws.workspaceId}</p>
                </div>
              ))}
              {workspaces.length === 0 && <div className="panel p-8 text-sm text-slate-500">No workspaces created yet.</div>}
            </div>
          )}

          {tab === "websites" && (
            <div className="panel overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Website</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {websites.map((site) => (
                    <tr key={site.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{site.name}</div>
                        <div className="text-xs text-slate-500">{site.category}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">{site.ownerEmail || site.ownerId}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{site.workspaceId}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs ${site.status === "published" ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>{site.status}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{fmtDate(site.updatedAt)}</td>
                    </tr>
                  ))}
                  {websites.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No websites created across any workspace yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "policies" && (
            <div className="grid gap-4 md:grid-cols-2">
              {admins.map((admin) => (
                <div key={admin.uid} className="panel p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold">{admin.displayName}</h3>
                      <p className="text-xs text-slate-500">{admin.email}</p>
                    </div>
                    <button type="button" onClick={() => openEditModal(admin)} className="btn btn-muted h-8 px-3 text-xs">
                      <Edit3 size={13} /> Edit Policy
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Max Websites:</span> <b>{admin.policy?.maxWebsites}</b></div>
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Storage Limit:</span> <b>{admin.policy?.storageLimitMb} MB</b></div>
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Templates:</span> <b className="uppercase">{admin.policy?.templateAccess}</b></div>
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Import:</span> <b>{admin.policy?.canImportWebsite ? "Yes" : "No"}</b></div>
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Publish:</span> <b>{admin.policy?.canPublishWebsite ? "Yes" : "No"}</b></div>
                    <div className="rounded-lg border border-slate-800 p-2.5"><span className="text-slate-500">Export / Domain:</span> <b>{admin.policy?.canExportWebsite ? "Export" : "—"} / {admin.policy?.canUseCustomDomain ? "Domain" : "—"}</b></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "settings" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={savePlatformSettings} className="panel p-6 space-y-4">
                <h2 className="text-lg font-semibold">Platform Settings</h2>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Platform Name</label>
                  <input value={settings.platformName} onChange={(e) => setSettings({ ...settings, platformName: e.target.value })} className="field" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Default Max Websites</label>
                    <input type="number" min={1} value={settings.defaultMaxWebsites} onChange={(e) => setSettings({ ...settings, defaultMaxWebsites: Number(e.target.value) || 1 })} className="field" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Default Storage Limit (MB)</label>
                    <input type="number" min={10} value={settings.defaultStorageLimitMb} onChange={(e) => setSettings({ ...settings, defaultStorageLimitMb: Number(e.target.value) || 50 })} className="field" />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Support Email</label>
                  <input value={settings.supportEmail || ""} onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })} placeholder="support@webcraftpro.com" className="field" />
                </div>
                <label className="flex items-center gap-2.5 text-sm text-slate-300">
                  <input type="checkbox" checked={settings.maintenanceMode} onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })} className="accent-indigo-500" />
                  Maintenance mode
                </label>
                <button type="submit" disabled={busy} className="btn btn-primary">
                  <CheckCircle2 size={16} /> {busy ? "Saving…" : "Save Settings"}
                </button>
              </form>

              <div className="panel p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">Audit Log History</h2>
                  <HardDrive size={17} className="text-indigo-300" />
                </div>
                <div className="mt-4 max-h-96 divide-y divide-slate-800/80 overflow-auto">
                  {logs.map((log) => (
                    <div key={log.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-indigo-300">{log.action}</span>
                        <span className="text-slate-500">{fmtDate(log.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-slate-400">Actor: {log.actorEmail}{log.targetEmail ? ` → Target: ${log.targetEmail}` : ""}</p>
                    </div>
                  ))}
                  {logs.length === 0 && <p className="py-6 text-sm text-slate-500">No audit logs found.</p>}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {modalMode && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl border border-slate-700 bg-[#111827] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 className="text-xl font-bold">{modalMode === "create" ? "Create Admin Account" : "Edit Admin & Policy"}</h2>
              <button type="button" onClick={() => setModalMode(null)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-800">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={submitAdminForm} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Full Name *</label>
                  <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="field" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Email *</label>
                  <input required type="email" disabled={modalMode === "edit"} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="field disabled:opacity-60" />
                </div>
              </div>

              {modalMode === "create" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Initial Password (leave blank to auto-generate)</label>
                    <input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 chars or leave blank" className="field" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Workspace Name</label>
                    <input value={form.workspaceName} onChange={(e) => setForm({ ...form, workspaceName: e.target.value })} placeholder="e.g. Acme Studio" className="field" />
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Max Websites</label>
                  <input type="number" min={0} value={form.maxWebsites} onChange={(e) => setForm({ ...form, maxWebsites: Number(e.target.value) || 0 })} className="field" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Storage Limit (MB)</label>
                  <input type="number" min={10} value={form.storageLimitMb} onChange={(e) => setForm({ ...form, storageLimitMb: Number(e.target.value) || 10 })} className="field" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Template Access</label>
                  <select value={form.templateAccess} onChange={(e) => setForm({ ...form, templateAccess: e.target.value as TemplateAccess })} className="field">
                    <option value="all">All Templates</option>
                    <option value="basic">Basic Only</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Account Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "active" | "suspended" })} className="field">
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-slate-400">Account Expiry Date (optional)</label>
                <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="field max-w-xs" />
              </div>

              <div className="grid gap-3 rounded-xl border border-slate-800 p-4 sm:grid-cols-2">
                {[
                  ["canImportWebsite", "Import Website Permission"],
                  ["canPublishWebsite", "Publish Website Permission"],
                  ["canUploadMedia", "Media Upload Permission"],
                  ["canUseCustomDomain", "Custom Domain Permission"],
                  ["canExportWebsite", "Website Export Permission"],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2.5 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(form[key as keyof AdminFormState])}
                      onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                      className="accent-indigo-500"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModalMode(null)} className="btn btn-muted">Cancel</button>
                <button type="submit" disabled={busy} className="btn btn-primary">
                  {busy && <LoaderCircle size={15} className="animate-spin" />}
                  {modalMode === "create" ? "Create Admin" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
