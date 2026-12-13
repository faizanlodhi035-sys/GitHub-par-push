import { Navigate } from "react-router-dom";
import { signOut } from "firebase/auth";
import { ShieldAlert, LogOut } from "lucide-react";
import { auth } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, accessError } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center bg-[#080d1a] text-slate-400">Loading WebCraft Pro…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (accessError) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#080d1a] p-6 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/20 bg-[#111827] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-rose-500/10 text-rose-400">
            <ShieldAlert size={24} />
          </div>
          <h1 className="text-xl font-bold">Access Restricted</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">{accessError}</p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="btn btn-muted mt-6 w-full justify-center"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
