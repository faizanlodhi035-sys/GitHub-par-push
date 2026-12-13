import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { apiFetch } from "../lib/api";
import type { AdminPolicy, UserProfile, UserRole, WorkspaceRecord } from "../types";

type AuthValue = {
  user: User | null;
  loading: boolean;
  role: UserRole;
  profile: UserProfile | null;
  policy: AdminPolicy | null;
  workspace: WorkspaceRecord | null;
  accessError: string;
  refreshContext: () => Promise<void>;
};

const defaultSuperPolicy: AdminPolicy = {
  uid: "",
  maxWebsites: 9999,
  storageLimitMb: 102400,
  canImportWebsite: true,
  canPublishWebsite: true,
  templateAccess: "all",
  canUseCustomDomain: true,
  canUploadMedia: true,
  canExportWebsite: true,
};

const AuthContext = createContext<AuthValue>({
  user: null,
  loading: true,
  role: "unauthorized",
  profile: null,
  policy: null,
  workspace: null,
  accessError: "",
  refreshContext: async () => undefined,
});

export const useAuth = () => useContext(AuthContext);

function isExpired(expiryDate?: string | null) {
  if (!expiryDate) return false;
  const parsed = new Date(expiryDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return Date.now() > parsed.getTime();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>("unauthorized");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [policy, setPolicy] = useState<AdminPolicy | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [accessError, setAccessError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadUserContext = useCallback(async (current: User | null) => {
    if (!current) {
      setRole("unauthorized");
      setProfile(null);
      setPolicy(null);
      setWorkspace(null);
      setAccessError("");
      return;
    }

    try {
      try {
        const me = await apiFetch<{
          profile: UserProfile;
          policy: AdminPolicy | null;
          workspace: WorkspaceRecord | null;
        }>("/api/auth/me");
        const userRole: UserRole =
          me.profile.role === "superadmin" ? "superadmin" : me.profile.role === "admin" ? "admin" : "unauthorized";
        setProfile({ ...me.profile, uid: current.uid, role: userRole });
        setRole(userRole);
        setPolicy(me.policy);
        setWorkspace(me.workspace);
        setAccessError("");
        return;
      } catch (apiErr) {
        const msg = apiErr instanceof Error ? apiErr.message : "";
        if (
          msg.includes("not provisioned") ||
          msg.includes("suspended") ||
          msg.includes("expired") ||
          msg.includes("Authentication")
        ) {
          setRole("unauthorized");
          setProfile(null);
          setPolicy(null);
          setWorkspace(null);
          setAccessError(msg);
          return;
        }
        // Fallback to direct Firestore read if API server is unreachable
      }

      const userSnap = await getDoc(doc(db, "users", current.uid));
      if (!userSnap.exists()) {
        setRole("unauthorized");
        setProfile(null);
        setPolicy(null);
        setWorkspace(null);
        setAccessError("Your account is not provisioned. Contact your Super Admin to create an Admin account.");
        return;
      }

      const data = userSnap.data() as UserProfile;
      const userRole: UserRole = data.role === "superadmin" ? "superadmin" : data.role === "admin" ? "admin" : "unauthorized";
      setProfile({ ...data, uid: current.uid, role: userRole });
      setRole(userRole);

      if (userRole === "unauthorized") {
        setAccessError("Your account does not have an assigned role.");
        return;
      }

      if (data.status === "suspended" || data.status === "disabled") {
        setAccessError("Your Admin account has been suspended. Contact your Super Admin.");
        return;
      }

      if (isExpired(data.expiryDate)) {
        setAccessError("Your Admin account has expired. Contact your Super Admin to renew access.");
        return;
      }

      if (userRole === "superadmin") {
        setPolicy({ ...defaultSuperPolicy, uid: current.uid });
        setWorkspace(null);
        setAccessError("");
        return;
      }

      const [policySnap, workspaceSnap] = await Promise.all([
        getDoc(doc(db, "adminPolicies", current.uid)),
        data.workspaceId ? getDoc(doc(db, "workspaces", data.workspaceId)) : Promise.resolve(null),
      ]);

      setPolicy(policySnap.exists() ? ({ uid: current.uid, ...policySnap.data() } as AdminPolicy) : null);
      if (workspaceSnap && workspaceSnap.exists()) {
        const ws = workspaceSnap.data() as WorkspaceRecord;
        setWorkspace(ws);
        if (ws.status === "suspended") {
          setAccessError("Your workspace has been suspended by the Super Admin.");
          return;
        }
      } else {
        setWorkspace(null);
      }

      setAccessError("");
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : "Failed to verify account permissions.");
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, async (current) => {
      setLoading(true);
      setUser(current);
      await loadUserContext(current);
      setLoading(false);
    });
  }, [loadUserContext]);

  const refreshContext = useCallback(async () => {
    await loadUserContext(auth.currentUser);
  }, [loadUserContext]);

  return (
    <AuthContext.Provider value={{ user, loading, role, profile, policy, workspace, accessError, refreshContext }}>
      {children}
    </AuthContext.Provider>
  );
}
