import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { signOut } from "firebase/auth";
import { auth } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import {
  BarChart3,
  Blocks,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FolderOpen,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  Image,
  X,
} from "lucide-react";

export default function Layout({ children }: { children: React.ReactNode }) {
  const { user, role, policy, workspace } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const adminLinks = [
    { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true, allowed: true },
    { to: "/workspace", label: "My Workspace", icon: FolderOpen, end: false, allowed: true },
    { to: "/websites", label: "My Websites", icon: Globe2, end: false, allowed: true },
    { to: "/create", label: "Create Website", icon: PlusCircle, end: false, allowed: true },
    { to: "/import-website", label: "Import Website", icon: Globe2, end: false, allowed: policy?.canImportWebsite !== false },
    { to: "/templates", label: "Templates", icon: Blocks, end: false, allowed: policy?.templateAccess !== "none" },
    { to: "/media", label: "Media Library", icon: Image, end: false, allowed: policy?.canUploadMedia !== false },
    { to: "/analytics", label: "Analytics", icon: BarChart3, end: false, allowed: true },
    { to: "/settings", label: "Settings", icon: Settings, end: false, allowed: true },
    { to: "/help", label: "Help & Support", icon: CircleHelp, end: false, allowed: true },
  ] as const;

  const links = role === "superadmin"
    ? [{ to: "/admin", label: "Super Admin", icon: Shield, end: false, allowed: true }]
    : adminLinks.filter((item) => item.allowed);

  async function logout() {
    await signOut(auth);
    navigate("/login", { replace: true });
  }

  const sidebar = (
    <aside className={`${collapsed ? "md:w-[82px]" : "md:w-[248px]"} relative flex h-screen w-[248px] shrink-0 flex-col border-r border-slate-800/80 bg-[#0b1222] px-3 py-4 transition-[width] duration-200`}>
      <div className="flex h-12 items-center justify-between px-1">
        <button type="button" onClick={() => navigate("/")} className="flex min-w-0 items-center gap-3" aria-label="Go to dashboard">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-950/40"><Blocks size={21} /></div>
          {!collapsed && <div className="truncate text-left"><div className="text-[15px] font-bold">WebCraft <span className="text-indigo-300">Pro</span></div><div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Workspace</div></div>}
        </button>
        <button type="button" onClick={() => setMobileOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 md:hidden" aria-label="Close navigation"><X size={19} /></button>
      </div>

      {role !== "superadmin" && (
        <button type="button" onClick={() => navigate("/create")} className={`mt-5 flex h-11 items-center rounded-xl bg-indigo-500 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-400 ${collapsed ? "justify-center px-0" : "gap-2 px-3"}`} title="Create Website"><PlusCircle size={17} /><span className={collapsed ? "md:hidden" : ""}>Create Website</span></button>
      )}

      <nav className="mt-6 grid gap-1">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} onClick={() => setMobileOpen(false)} className={({ isActive }) => `group flex h-10 items-center rounded-xl text-sm transition ${collapsed ? "justify-center px-0" : "gap-3 px-3"} ${isActive ? "bg-indigo-500/15 text-indigo-200" : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"}`} title={label}><Icon size={18} className="shrink-0" /><span className={collapsed ? "md:hidden" : ""}>{label}</span></NavLink>
        ))}
      </nav>

      <div className="mt-auto">
        <div className={`flex items-center rounded-xl border border-slate-800/80 bg-slate-900/50 p-2 ${collapsed ? "justify-center" : "gap-3"}`}>
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-sm font-bold">{(user?.displayName || user?.email || "U").slice(0, 1).toUpperCase()}</div>
          {!collapsed && <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{user?.displayName || "WebCraft user"}</div><div className="truncate text-[11px] text-slate-500">{user?.email}</div></div>}
          <button type="button" onClick={logout} className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-800 hover:text-rose-300 md:grid" aria-label="Sign out"><LogOut size={15} /></button>
        </div>
        <button type="button" onClick={() => setCollapsed((value) => !value)} className="absolute -right-3 top-[72px] hidden h-7 w-7 place-items-center rounded-full border border-slate-700 bg-[#111827] text-slate-400 shadow-md md:grid" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}</button>
      </div>
    </aside>
  );

  return <div className="min-h-screen bg-[#080d1a] text-slate-100 md:flex">
    <div className="hidden md:block">{sidebar}</div>
    {mobileOpen && <><button className="fixed inset-0 z-40 bg-black/70 md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" /><div className="fixed inset-y-0 left-0 z-50 md:hidden">{sidebar}</div></>}

    <main className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#080d1a]/95 px-4 backdrop-blur-xl md:px-7">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setMobileOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-800 text-slate-300 md:hidden" aria-label="Open navigation"><Menu size={19} /></button>
          <div className="hidden items-center gap-2 text-sm text-slate-500 sm:flex"><FolderOpen size={15} /><span>{role === "superadmin" ? "Platform" : (workspace?.name || "Workspace")}</span><span>/</span><span className="text-slate-300">{role === "superadmin" ? "Super Admin" : "Overview"}</span></div>
        </div>
        {role !== "superadmin" && (
          <button type="button" onClick={() => navigate("/create")} className="btn btn-primary h-10 px-3 text-sm md:px-4"><PlusCircle size={16} /><span className="hidden sm:inline">Create website</span><span className="sm:hidden">Create</span></button>
        )}
      </header>
      <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">{children}</div>
    </main>
  </div>;
}