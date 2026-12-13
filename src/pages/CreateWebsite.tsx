import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, Check, Eye,
  GraduationCap, Globe2, Image as ImageIcon, Layers3, LayoutTemplate,
  LoaderCircle, Palette, ShoppingBag, Utensils, X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { createWebsite } from "../lib/websites";
import type { WebsitePage } from "../types";

const categories = [
  { name: "Business", icon: BriefcaseBusiness },
  { name: "Portfolio", icon: ImageIcon },
  { name: "Ecommerce", icon: ShoppingBag },
  { name: "Blog", icon: Layers3 },
  { name: "Restaurant", icon: Utensils },
  { name: "Agency", icon: Building2 },
  { name: "Education", icon: GraduationCap },
  { name: "Landing Page", icon: Globe2 },
];

const templates = [
  { id: "modern-business", name: "Northstar Business", category: "Business", accent: "#6366f1", description: "A confident corporate presence for modern businesses." },
  { id: "creative-portfolio", name: "Creative Folio", category: "Portfolio", accent: "#a855f7", description: "A bold visual portfolio for designers and creators." },
  { id: "premium-store", name: "Premium Store", category: "Ecommerce", accent: "#10b981", description: "A polished storefront built to showcase products." },
  { id: "editorial-blog", name: "Editorial Journal", category: "Blog", accent: "#0ea5e9", description: "A clean editorial layout for stories and publications." },
  { id: "table-restaurants", name: "Table & Taste", category: "Restaurant", accent: "#ef4444", description: "A refined dining experience for restaurants and cafés." },
  { id: "bold-agency", name: "Bold Agency", category: "Agency", accent: "#f97316", description: "A high-impact agency design for teams and studios." },
  { id: "learning-hub", name: "Learning Hub", category: "Education", accent: "#14b8a6", description: "A friendly learning platform for courses and institutions." },
  { id: "launch-page", name: "Product Launch", category: "Landing Page", accent: "#8b5cf6", description: "A conversion-focused page for products and campaigns." },
];

function makePages(templateId: string, name: string, description: string): WebsitePage[] {
  const template = templates.find((item) => item.id === templateId);
  return [{
    id: "home",
    name: "Home",
    path: "/",
    blocks: [
      { id: crypto.randomUUID(), type: "heading", content: template ? template.name : name },
      { id: crypto.randomUUID(), type: "text", content: description || (template ? template.description : "Your next great idea deserves a beautiful website.") },
      { id: crypto.randomUUID(), type: "button", content: "Get started" },
    ],
  }];
}

export default function CreateWebsite() {
  const { user, policy } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Business");
  const [startMode, setStartMode] = useState<"blank" | "template">("blank");
  const [templateId, setTemplateId] = useState(templates[0].id);
  const [previewTemplate, setPreviewTemplate] = useState<(typeof templates)[number] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const selectedTemplate = useMemo(() => templates.find((item) => item.id === templateId), [templateId]);
  const totalSteps = startMode === "template" ? 5 : 4;

  function validateNext() {
    setError("");
    if (step === 1) {
      if (!name.trim()) return setError("Website name is required."), false;
      if (name.trim().length < 2) return setError("Website name must be at least 2 characters."), false;
    }
    if (step === 2 && !category) return setError("Please select a website category."), false;
    if (step === 3 && startMode === "template" && !templateId) return setError("Please select a template."), false;
    return true;
  }

  function nextStep() {
    if (!validateNext()) return;
    setStep((current) => current === 3 && startMode === "blank" ? 4 : current + 1);
  }

  async function createWebsiteNow() {
    if (!user) {
      setError("You must be signed in to create a website.");
      return;
    }
    if (!name.trim()) {
      setError("Website name is required.");
      setStep(1);
      return;
    }

    setBusy(true);
    setError("");
    try {
      const finalTemplateId = startMode === "template" ? templateId : "blank";
      await createWebsite(user.uid, {
        name: name.trim(),
        description: description.trim(),
        category,
        templateId: finalTemplateId,
        thumbnail: selectedTemplate && startMode === "template" ? selectedTemplate.accent : "",
        pages: makePages(finalTemplateId, name.trim(), description.trim()),
      });
      navigate("/websites", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the website. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const visibleTemplates = templates.filter((item) => item.category === category);
  const galleryTemplates = visibleTemplates.length ? visibleTemplates : templates;

  return <div className="mx-auto max-w-6xl">
    <button type="button" onClick={() => navigate("/websites")} className="mb-6 flex items-center gap-2 text-sm text-slate-400 transition hover:text-slate-200"><ArrowLeft size={16} />Back to websites</button>

    <div className="overflow-hidden rounded-[22px] border border-slate-800/80 bg-[#111827]/95 shadow-2xl shadow-black/20">
      <div className="border-b border-slate-800/80 px-5 py-5 sm:px-8">
        <div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Website creation</p><h1 className="mt-1 text-2xl font-bold">Create a new website</h1></div><span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">Step {step > totalSteps ? totalSteps : step} of {totalSteps}</span></div>
        <div className="mt-5 grid gap-2" style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}>{Array.from({ length: totalSteps }, (_, index) => <div key={index} className={`h-1.5 rounded-full ${index + 1 <= step ? "bg-gradient-to-r from-indigo-500 to-violet-500" : "bg-slate-800"}`} />)}</div>
      </div>

      <div className="p-5 sm:p-8">
        {error && <div role="alert" className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}

        {step === 1 && <div>
          <h2 className="text-xl font-semibold">Website information</h2><p className="mt-1 text-sm text-slate-400">Add the basic details for your new project.</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2"><div><label htmlFor="website-name" className="mb-2 block text-sm font-medium text-slate-300">Website name <span className="text-rose-400">*</span></label><input id="website-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="e.g. Northstar Studio" className="field h-12" /><p className="mt-1.5 text-xs text-slate-500">{name.length}/80 characters</p></div><div><label htmlFor="website-description" className="mb-2 block text-sm font-medium text-slate-300">Website description</label><textarea id="website-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={220} rows={4} placeholder="Describe what this website is about" className="field min-h-12 resize-none" /><p className="mt-1.5 text-xs text-slate-500">{description.length}/220 characters</p></div></div>
        </div>}

        {step === 2 && <div>
          <h2 className="text-xl font-semibold">Select category</h2><p className="mt-1 text-sm text-slate-400">This helps organize your website and refine template recommendations.</p>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">{categories.map(({ name: categoryName, icon: Icon }) => <button type="button" key={categoryName} onClick={() => setCategory(categoryName)} className={`relative flex min-h-28 flex-col items-start justify-between rounded-xl border p-4 text-left transition ${category === categoryName ? "border-indigo-400/70 bg-indigo-500/10 shadow-lg shadow-indigo-950/20" : "border-slate-800 bg-slate-900/30 hover:border-slate-700"}`}><Icon size={21} className={category === categoryName ? "text-indigo-300" : "text-slate-500"} /><span className="mt-5 text-sm font-semibold">{categoryName}</span>{category === categoryName && <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-indigo-500"><Check size={12} /></span>}</button>)}</div>
        </div>}

        {step === 3 && <div>
          <h2 className="text-xl font-semibold">Choose starting method</h2><p className="mt-1 text-sm text-slate-400">Start with a blank canvas or use a professionally designed layout.</p>
          <div className="mt-6 grid gap-4 md:grid-cols-2"><button type="button" onClick={() => setStartMode("blank")} className={`relative rounded-2xl border p-6 text-left transition ${startMode === "blank" ? "border-indigo-400/70 bg-indigo-500/10" : "border-slate-800 bg-slate-900/20 hover:border-slate-700"}`}><div className="grid h-12 w-12 place-items-center rounded-xl bg-slate-800 text-slate-300"><Palette size={22} /></div><h3 className="mt-5 text-lg font-semibold">Start from Blank</h3><p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">Create a completely custom website using the visual block editor.</p>{startMode === "blank" && <Check size={17} className="absolute right-5 top-5 text-indigo-300" />}</button>{policy?.templateAccess !== "none" && <button type="button" onClick={() => setStartMode("template")} className={`relative rounded-2xl border p-6 text-left transition ${startMode === "template" ? "border-violet-400/70 bg-violet-500/10" : "border-slate-800 bg-slate-900/20 hover:border-slate-700"}`}><div className="grid h-12 w-12 place-items-center rounded-xl bg-violet-500/15 text-violet-300"><LayoutTemplate size={22} /></div><h3 className="mt-5 text-lg font-semibold">Choose a Template</h3><p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">Start faster with an editable, professionally structured design.</p>{startMode === "template" && <Check size={17} className="absolute right-5 top-5 text-violet-300" />}</button>}</div>
        </div>}

        {step === 4 && startMode === "template" && <div>
          <div className="flex items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Choose a template</h2><p className="mt-1 text-sm text-slate-400">Recommended for {category}, with every layout fully editable.</p></div><span className="hidden text-xs text-slate-500 sm:block">{galleryTemplates.length} templates</span></div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{galleryTemplates.map((template) => <article key={template.id} className={`overflow-hidden rounded-2xl border transition ${templateId === template.id ? "border-indigo-400/70 shadow-xl shadow-indigo-950/20" : "border-slate-800 hover:border-slate-700"}`}><div className="relative h-48 overflow-hidden p-5" style={{ background: `linear-gradient(145deg, ${template.accent}55, #172033 75%)` }}><div className="h-2 w-20 rounded-full bg-white/75" /><div className="mt-5 h-8 w-36 rounded-lg bg-white/90" /><div className="mt-3 h-2 w-44 max-w-full rounded-full bg-white/45" /><div className="absolute bottom-5 right-5 h-20 w-28 rounded-xl border border-white/10 bg-white/10 backdrop-blur-sm" /><div className="absolute bottom-5 left-5 h-8 w-24 rounded-lg" style={{ backgroundColor: template.accent }} /></div><div className="bg-[#111827] p-4"><div className="flex items-start justify-between"><div><h3 className="font-semibold">{template.name}</h3><p className="mt-1 text-xs text-slate-500">{template.category}</p></div>{templateId === template.id && <span className="grid h-6 w-6 place-items-center rounded-full bg-indigo-500"><Check size={13} /></span>}</div><div className="mt-4 grid grid-cols-2 gap-2"><button type="button" onClick={() => setPreviewTemplate(template)} className="btn btn-muted h-9 text-xs"><Eye size={14} />Preview</button><button type="button" onClick={() => setTemplateId(template.id)} className="btn h-9 bg-indigo-500 text-xs text-white hover:bg-indigo-400"><LayoutTemplate size={14} />Use template</button></div></div></article>)}</div>
        </div>}

        {((step === 4 && startMode === "blank") || (step === 5 && startMode === "template")) && <div className="grid gap-6 md:grid-cols-[1fr_300px]">
          <div><h2 className="text-xl font-semibold">Review and create</h2><p className="mt-1 text-sm text-slate-400">Confirm your project details before creating the website.</p><div className="mt-6 grid gap-3"><div className="rounded-xl border border-slate-800 p-4"><p className="text-xs text-slate-500">Website name</p><p className="mt-1 font-semibold">{name}</p></div><div className="rounded-xl border border-slate-800 p-4"><p className="text-xs text-slate-500">Description</p><p className="mt-1 text-sm text-slate-300">{description || "No description added"}</p></div><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-800 p-4"><p className="text-xs text-slate-500">Category</p><p className="mt-1 font-semibold">{category}</p></div><div className="rounded-xl border border-slate-800 p-4"><p className="text-xs text-slate-500">Starting point</p><p className="mt-1 font-semibold">{startMode === "blank" ? "Blank canvas" : selectedTemplate?.name}</p></div></div></div></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4"><p className="text-xs text-slate-500">Website preview</p><div className="mt-3 h-52 rounded-xl p-5" style={{ background: `linear-gradient(145deg, ${(selectedTemplate?.accent || "#6366f1")}55, #172033)` }}><div className="h-2 w-20 rounded-full bg-white/75" /><div className="mt-5 h-8 w-36 rounded-lg bg-white/90" /><div className="mt-3 h-2 w-44 max-w-full rounded-full bg-white/45" /><div className="mt-7 h-8 w-24 rounded-lg" style={{ backgroundColor: selectedTemplate?.accent || "#6366f1" }} /></div></div>
        </div>}

        <div className="mt-8 flex items-center justify-between border-t border-slate-800/70 pt-5"><button type="button" disabled={step === 1} onClick={() => setStep((current) => current - 1)} className="btn btn-muted disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft size={16} />Previous</button>{((startMode === "blank" && step < 4) || (startMode === "template" && step < 5)) ? <button type="button" onClick={nextStep} className="btn btn-primary">Continue <ArrowRight size={16} /></button> : <button type="button" onClick={createWebsiteNow} disabled={busy} className="btn btn-primary min-w-40">{busy && <LoaderCircle size={16} className="animate-spin" />}{busy ? "Creating website…" : "Create Website"}</button>}</div>
      </div>
    </div>

    {previewTemplate && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"><div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><p className="font-semibold">{previewTemplate.name}</p><p className="text-xs text-slate-500">{previewTemplate.category}</p></div><button type="button" onClick={() => setPreviewTemplate(null)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-800" aria-label="Close preview"><X size={18} /></button></div><div className="p-5"><div className="h-72 overflow-hidden rounded-xl p-8" style={{ background: `linear-gradient(145deg, ${previewTemplate.accent}55, #172033)` }}><div className="h-3 w-28 rounded-full bg-white/75" /><div className="mt-8 h-10 w-64 max-w-full rounded-lg bg-white/90" /><div className="mt-4 h-3 w-80 max-w-full rounded-full bg-white/45" /><p className="mt-5 max-w-md text-sm text-slate-200/80">{previewTemplate.description}</p><div className="mt-8 h-10 w-28 rounded-lg" style={{ backgroundColor: previewTemplate.accent }} /></div><div className="mt-4 flex justify-end"><button type="button" onClick={() => { setTemplateId(previewTemplate.id); setPreviewTemplate(null); }} className="btn btn-primary">Use this template <ArrowRight size={16} /></button></div></div></div></div>}
  </div>;
}
