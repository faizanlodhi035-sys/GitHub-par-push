import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Websites from "./pages/Websites";
import CreateWebsite from "./pages/CreateWebsite";
import Builder from "./pages/Builder";
import ImporterApi from "./pages/ImporterApi";
import Importer from "./pages/Importer";
import Admin from "./pages/Admin";
import WorkspacePage from "./pages/Workspace";
import { TemplatesPage, MediaPage, AnalyticsPage, SettingsPage, HelpPage } from "./pages/WorkspacePages";
import { useAuth } from "./context/AuthContext";

function AdminRoute() {
  const { role } = useAuth();
  return role === "superadmin" ? <Admin /> : <Navigate to="/" replace />;
}

function HomeRoute() {
  const { role } = useAuth();
  return role === "superadmin" ? <Navigate to="/admin" replace /> : <Dashboard />;
}

function PolicyGuard({ allowed, label, children }: { allowed: boolean; label: string; children: React.ReactNode }) {
  if (!allowed) {
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <h2 className="text-xl font-bold">Feature Restricted</h2>
        <p className="mt-2 text-sm text-slate-400">Your current Admin policy does not allow {label}. Contact your Super Admin.</p>
      </div>
    );
  }
  return <>{children}</>;
}

function Workspace({ children }: { children: React.ReactNode }) {
  return <ProtectedRoute><Layout>{children}</Layout></ProtectedRoute>;
}

export default function App() {
  const { policy, role } = useAuth();
  const isSuper = role === "superadmin";

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Login />} />
      <Route path="/builder/:siteId" element={<ProtectedRoute><Builder /></ProtectedRoute>} />
      <Route path="/" element={<Workspace><HomeRoute /></Workspace>} />
      <Route path="/workspace" element={<Workspace><WorkspacePage /></Workspace>} />
      <Route path="/websites" element={<Workspace><Websites /></Workspace>} />
      <Route path="/create" element={<Workspace><CreateWebsite /></Workspace>} />
      <Route
        path="/import-website"
        element={
          <Workspace>
            <PolicyGuard allowed={isSuper || policy?.canImportWebsite !== false} label="Website Import">
              <ImporterApi />
            </PolicyGuard>
          </Workspace>
        }
      />
      <Route
        path="/import"
        element={
          <Workspace>
            <PolicyGuard allowed={isSuper || policy?.canImportWebsite !== false} label="Website Import">
              <Importer />
            </PolicyGuard>
          </Workspace>
        }
      />
      <Route
        path="/templates"
        element={
          <Workspace>
            <PolicyGuard allowed={isSuper || policy?.templateAccess !== "none"} label="Template Access">
              <TemplatesPage />
            </PolicyGuard>
          </Workspace>
        }
      />
      <Route
        path="/media"
        element={
          <Workspace>
            <PolicyGuard allowed={isSuper || policy?.canUploadMedia !== false} label="Media Library">
              <MediaPage />
            </PolicyGuard>
          </Workspace>
        }
      />
      <Route path="/analytics" element={<Workspace><AnalyticsPage /></Workspace>} />
      <Route path="/settings" element={<Workspace><SettingsPage /></Workspace>} />
      <Route path="/help" element={<Workspace><HelpPage /></Workspace>} />
      <Route path="/admin" element={<Workspace><AdminRoute /></Workspace>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
