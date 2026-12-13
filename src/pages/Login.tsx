import { useEffect, useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Blocks,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { auth } from "../lib/firebase";

type FormErrors = Partial<Record<"email" | "password", string>>;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function firebaseErrorMessage(error: unknown) {
  if (!(error instanceof FirebaseError)) {
    if (error instanceof Error && error.message) return error.message;
    return "Authentication failed. Please try again.";
  }
  switch (error.code) {
    case "auth/invalid-email": return "Please enter a valid email address.";
    case "auth/operation-not-allowed": return "Email/password sign-in is disabled in Firebase.";
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/wrong-password":
    case "auth/user-not-found": return "The email or password is incorrect.";
    case "auth/too-many-requests": return "Too many attempts. Please wait and try again.";
    case "auth/network-request-failed": return "Network error. Check your connection and try again.";
    case "auth/user-disabled": return "This account has been disabled or suspended. Contact your Super Admin.";
    default: return `Authentication failed (${error.code}). Please try again.`;
  }
}

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const isSignupRoute = location.pathname === "/signup";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setErrors({});
    setMessage(null);
  }, [location.pathname]);

  function validate() {
    const next: FormErrors = {};
    if (!email.trim()) next.email = "Email address is required.";
    else if (!emailPattern.test(email.trim())) next.email = "Please enter a valid email address.";
    if (!password) next.password = "Password is required.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (!validate()) return;

    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      navigate("/");
    } catch (error) {
      setMessage({ type: "error", text: firebaseErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  const inputClass = (field: keyof FormErrors) =>
    `w-full rounded-xl border bg-[#0d1527] py-3 pl-11 pr-11 text-[15px] text-slate-100 outline-none transition placeholder:text-slate-600 ${
      errors[field] ? "border-rose-500/70 focus:border-rose-400" : "border-slate-700/80 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
    }`;

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080d1a] text-slate-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(99,102,241,.16),transparent_28%),radial-gradient(circle_at_85%_80%,rgba(168,85,247,.10),transparent_24%)]" />
      <div className="relative mx-auto grid min-h-screen max-w-[1500px] lg:grid-cols-[1.08fr_.92fr]">
        <section className="hidden min-h-screen flex-col justify-between overflow-hidden border-r border-white/[0.06] px-12 py-10 lg:flex xl:px-16">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-indigo-400/20 bg-gradient-to-br from-indigo-500 to-violet-600 shadow-[0_8px_30px_rgba(99,102,241,.25)]">
              <Blocks size={21} strokeWidth={2.2} />
            </div>
            <span className="text-xl font-bold tracking-tight">WebCraft <span className="text-indigo-300">Pro</span></span>
          </div>

          <div className="relative my-auto py-10">
            <div className="absolute -left-16 top-2 h-72 w-72 rounded-full bg-indigo-600/10 blur-3xl" />
            <div className="relative max-w-[590px]">
              <p className="mb-5 text-xs font-semibold uppercase tracking-[0.24em] text-indigo-300">Enterprise SaaS Platform</p>
              <h1 className="text-5xl font-bold leading-[1.05] tracking-[-0.035em] xl:text-[64px]">
                Build &amp; manage.<br />
                <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">Isolated workspaces.</span>
              </h1>
              <p className="mt-7 max-w-[540px] text-base leading-7 text-slate-400 xl:text-lg">
                Sign in with your Super Admin or provisioned Admin credentials to manage websites, policies, and workspaces.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500"><Check size={14} className="text-emerald-400" /> Protected by role-based policy enforcement</div>
        </section>

        <section className="flex min-h-screen items-center justify-center px-5 py-8 sm:px-10 lg:px-12 xl:px-16">
          <div className="w-full max-w-[470px]">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600"><Blocks size={19} /></div>
              <span className="text-lg font-bold">WebCraft <span className="text-indigo-300">Pro</span></span>
            </div>

            <div className="rounded-[22px] border border-slate-700/60 bg-[#111827]/95 p-6 shadow-[0_24px_80px_rgba(0,0,0,.38)] backdrop-blur-xl sm:p-8">
              {isSignupRoute ? (
                <div>
                  <div className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-amber-500/10 text-amber-300">
                    <ShieldAlert size={22} />
                  </div>
                  <h2 className="text-2xl font-bold">Public registration disabled</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-400">
                    Admin accounts are provisioned exclusively by the platform Super Admin. Please sign in using the credentials assigned to you.
                  </p>
                  <button type="button" onClick={() => navigate("/login")} className="btn btn-primary mt-6 h-11 w-full">
                    Go to Sign In
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-7">
                    <h2 className="text-[28px] font-bold tracking-tight">Welcome back</h2>
                    <p className="mt-2 text-sm text-slate-400">Sign in to your Super Admin or Admin workspace.</p>
                  </div>

                  <form onSubmit={submit} noValidate>
                    <div className="mb-4">
                      <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-300">Email Address</label>
                      <div className="relative">
                        <Mail size={17} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500" />
                        <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={inputClass("email")} />
                      </div>
                      {errors.email && <p className="mt-1.5 text-xs text-rose-400">{errors.email}</p>}
                    </div>

                    <div className="mb-5">
                      <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-300">Password</label>
                      <div className="relative">
                        <LockKeyhole size={17} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-500" />
                        <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" className={inputClass("password")} />
                        <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-slate-700/50 hover:text-slate-300" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                      </div>
                      {errors.password && <p className="mt-1.5 text-xs text-rose-400">{errors.password}</p>}
                    </div>

                    {message && <div role="alert" className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-300">{message.text}</div>}

                    <button type="submit" disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-white shadow-[0_10px_30px_rgba(99,102,241,.22)] transition hover:-translate-y-0.5 hover:from-indigo-400 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-60">
                      {busy && <LoaderCircle size={17} className="animate-spin" />}
                      {busy ? "Signing in…" : "Sign in"}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
