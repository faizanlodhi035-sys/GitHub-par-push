import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft, Check, ChevronRight, Columns3, Copy, Eye, GripVertical, Grid3X3,
  Heading1, Image as ImageIcon, Laptop, Layers3, LayoutPanelTop, Monitor,
  MousePointerClick, Package, PanelTop, Redo2, Save, Smartphone, Tablet,
  Trash2, Undo2, Video, Palette as PaletteIcon, Type, Minus, Square,
  Contact, Menu, Quote, DollarSign,
} from "lucide-react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { getWebsite, updateWebsite } from "../lib/websites";
import type { EditorDevice, EditorElement, EditorElementType, ElementStyles, SeoSettings } from "../types/editor";

const defaultStyles: ElementStyles = {
  fontFamily: "Inter, sans-serif", fontSize: 16, fontWeight: 400,
  color: "#0f172a", backgroundColor: "transparent", width: "100%", height: "auto",
  padding: "0px", margin: "0px", borderWidth: 0, borderColor: "#cbd5e1",
  borderRadius: 0, textAlign: "left", display: "block",
};

const elementLabels: Record<EditorElementType, string> = {
  heading: "Heading", paragraph: "Paragraph", text: "Text", button: "Button", image: "Image", video: "Video",
  divider: "Divider", spacer: "Spacer", icon: "Icon", container: "Container", section: "Section", columns: "Columns",
  grid: "Grid", flex: "Flexbox", navbar: "Navbar", hero: "Hero section", features: "Features", testimonials: "Testimonials",
  pricing: "Pricing", contact: "Contact form", footer: "Footer",
};

const palette: { label: string; items: EditorElementType[] }[] = [
  { label: "Basic", items: ["heading", "paragraph", "text", "button", "image", "video", "divider", "spacer", "icon"] },
  { label: "Layout", items: ["container", "section", "columns", "grid", "flex"] },
  { label: "Advanced", items: ["navbar", "hero", "features", "testimonials", "pricing", "contact", "footer"] },
];

function makeElement(type: EditorElementType): EditorElement {
  const contentByType: Partial<Record<EditorElementType, string>> = {
    heading: "New heading", paragraph: "Write a clear and engaging paragraph here.", text: "Editable text", button: "Get started",
    image: "", video: "", divider: "", spacer: "", icon: "✦", container: "", section: "",
    columns: "", grid: "", flex: "", navbar: "Brand  ·  Home  ·  About  ·  Contact", hero: "Build something remarkable.",
    features: "Fast setup · Flexible design · Team ready", testimonials: "“This changed the way we build.”", pricing: "$29 / month",
    contact: "Email us at hello@example.com", footer: "© 2026 Your Company",
  };
  const layout = ["container", "section", "columns", "grid", "flex"].includes(type);
  return {
    id: crypto.randomUUID(), type, name: elementLabels[type], content: contentByType[type] || "",
    styles: { desktop: {}, tablet: {}, mobile: {} }, properties: {},
    children: layout && type !== "flex" ? [{ ...makeElement("heading"), id: crypto.randomUUID(), content: type === "section" ? "Section heading" : "Column content" }] : [],
  };
}

function normalizeElement(raw: any): EditorElement {
  if (!raw || typeof raw !== "object") return makeElement("text");
  const type = raw.type && elementLabels[raw.type as EditorElementType] ? raw.type as EditorElementType : "text";
  return {
    id: String(raw.id || crypto.randomUUID()), type, name: elementLabels[type],
    content: String(raw.content || ""), styles: { desktop: raw.styles?.desktop || {}, tablet: raw.styles?.tablet || {}, mobile: raw.styles?.mobile || {} },
    properties: raw.properties || {}, children: Array.isArray(raw.children) ? raw.children.map(normalizeElement) : [],
  };
}

function resolveStyles(element: EditorElement, device: EditorDevice) {
  return { ...defaultStyles, ...element.styles.desktop, ...(device !== "desktop" ? element.styles[device] : {}) };
}

function SortableElement({ element, selected, device, onSelect, onDelete, onDuplicate }: { element: EditorElement; selected: boolean; device: EditorDevice; onSelect: (id: string) => void; onDelete: (id: string) => void; onDuplicate: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: element.id });
  const styleTransform = { transform: CSS.Transform.toString(transform), transition };
  const style = resolveStyles(element, device);
  const hidden = style.display === "none";
  const css: React.CSSProperties = {
    fontFamily: style.fontFamily, fontSize: `${style.fontSize}px`, fontWeight: style.fontWeight, color: style.color,
    backgroundColor: style.backgroundColor, width: style.width, height: style.height, padding: style.padding, margin: style.margin,
    borderWidth: style.borderWidth, borderColor: style.borderColor, borderStyle: style.borderWidth ? "solid" : "none",
    borderRadius: style.borderRadius, textAlign: style.textAlign, display: hidden ? "none" : undefined,
  };
  const iconMap: Partial<Record<EditorElementType, React.ComponentType<{ size?: number }>>> = { heading: Heading1, button: MousePointerClick, image: ImageIcon, video: Video, container: Square, section: PanelTop, columns: Columns3, grid: Grid3X3, navbar: Menu, pricing: DollarSign, contact: Contact, testimonials: Quote };
  const Icon = iconMap[element.type];
  return <div ref={setNodeRef} style={styleTransform} className="relative group/editor" onClick={(e) => { e.stopPropagation(); onSelect(element.id) }}>
    <div className={`absolute -left-10 top-1 z-20 hidden items-center gap-1 rounded-lg border border-slate-700 bg-[#111827] p-1 group-hover/editor:flex ${selected ? "!flex" : ""}`}><button type="button" {...attributes} {...listeners} className="grid h-7 w-7 cursor-grab place-items-center text-slate-400" title="Drag to reorder"><GripVertical size={15} /></button><button type="button" onClick={(e) => { e.stopPropagation(); onDuplicate(element.id) }} className="grid h-7 w-7 place-items-center text-slate-400 hover:text-indigo-300" title="Duplicate"><Copy size={14} /></button><button type="button" onClick={(e) => { e.stopPropagation(); onDelete(element.id) }} className="grid h-7 w-7 place-items-center text-slate-400 hover:text-rose-300" title="Delete"><Trash2 size={14} /></button></div>
    <div className={`relative ${selected ? "outline-2 outline-offset-2 outline-indigo-500" : "hover:outline hover:outline-1 hover:outline-indigo-300/60"}`}>
      {element.type === "heading" ? <h2 style={css} className="text-4xl">{element.content}</h2> : element.type === "paragraph" || element.type === "text" ? <p style={css}>{element.content}</p> : element.type === "button" ? <button style={css} className="inline-flex items-center justify-center rounded-lg px-5 py-3 font-semibold">{element.content}</button> : element.type === "image" ? <div style={{ ...css, minHeight: "180px" }} className="grid place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-100 text-slate-400">{element.content ? <img src={element.content} alt="Website element" className="h-full max-h-96 w-full object-cover rounded-xl" /> : <><ImageIcon size={28} /><span className="ml-2 text-sm">Add image URL in properties</span></>}</div> : element.type === "video" ? <div style={{ ...css, minHeight: "220px" }} className="grid place-items-center rounded-xl bg-slate-900 text-slate-300"><Video size={32} /></div> : element.type === "divider" ? <hr style={{ ...css, borderTopWidth: Math.max(1, style.borderWidth) }} /> : element.type === "spacer" ? <div style={{ ...css, height: "48px", background: "transparent" }} /> : ["container", "section", "columns", "grid", "flex"].includes(element.type) ? <div style={{ ...css, minHeight: "100px", borderWidth: css.borderWidth, display: element.type === "grid" ? "grid" : "flex", flexDirection: element.type === "columns" ? "row" : "column", gap: "12px" }}>{element.children.length ? element.children.map(child => <div key={child.id} className="rounded border border-dashed border-slate-300 p-3 text-slate-600 text-sm">{child.content || elementLabels[child.type]}</div>) : <div className="grid w-full min-h-20 place-items-center rounded border border-dashed border-slate-300 text-xs text-slate-400">Drop or add elements here</div>}</div> : <div style={css} className="rounded-xl border border-slate-200 p-5">{Icon && <Icon size={18} />}<div className="mt-2">{element.content}</div></div>}
    </div>
  </div>;
}

function stripScripts(html: string) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

function extractScripts(html: string) {
  return (html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).filter(
    s => !s.includes('data-webcraft-stats-anim'),
  );
}

function rgbToHex(color: string) {
  if (!color) return "#0f172a";
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return "#0f172a";
  return "#" + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, "0")).join("");
}

type StatItem = { value: string; label: string };
type StatsConfig = {
  badge: string;
  heading: string;
  subheading: string;
  bgColor: string;
  accentColor: string;
  items: StatItem[];
};

const defaultStatsConfig: StatsConfig = {
  badge: "Our Impact in Numbers",
  heading: "Transforming Lives Through Education",
  subheading: "Join thousands who have already started their journey to success",
  bgColor: "#212529",
  accentColor: "#2fb89a",
  items: [
    { value: "75,000+", label: "Students Trained" },
    { value: "50+", label: "Active Facilities" },
    { value: "06", label: "Incubation Centres" },
    { value: "29", label: "High Tech Courses" },
    { value: "100K+", label: "Registered Tech Employee" },
  ],
};

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderStatsSectionHtml(cfg: StatsConfig) {
  const cards = cfg.items
    .map(
      (item) => `
      <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:14px;padding:24px 20px;text-align:left;min-width:160px;">
        <div data-wc-stat-val="${escapeHtml(item.value)}" style="font-size:34px;font-weight:800;line-height:1.1;color:${escapeHtml(cfg.accentColor)};margin-bottom:8px;">${escapeHtml(item.value)}</div>
        <div style="font-size:13px;font-weight:500;color:rgba(255,255,255,0.85);line-height:1.4;">${escapeHtml(item.label)}</div>
      </div>`,
    )
    .join("");

  return `
    <div style="max-width:1200px;margin:0 auto;text-align:center;font-family:Inter,system-ui,-apple-system,sans-serif;">
      ${cfg.badge ? `<span style="display:inline-block;padding:6px 16px;border-radius:999px;background:rgba(47,184,154,0.14);border:1px solid rgba(47,184,154,0.35);color:${escapeHtml(cfg.accentColor)};font-size:12px;font-weight:600;margin-bottom:16px;">${escapeHtml(cfg.badge)}</span>` : ""}
      <h2 style="margin:0 0 10px;font-size:34px;font-weight:800;line-height:1.2;color:#ffffff;">${escapeHtml(cfg.heading)}</h2>
      ${cfg.subheading ? `<p style="margin:0 auto 36px;max-width:640px;font-size:15px;color:rgba(255,255,255,0.72);line-height:1.6;">${escapeHtml(cfg.subheading)}</p>` : ""}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin-top:24px;">
        ${cards}
      </div>
    </div>
  `;
}

const statsAnimationScript = `<script data-webcraft-stats-anim="true">
(function(){
  var els = document.querySelectorAll('[data-wc-stat-val]');
  if (!els.length) return;
  function animateEl(el){
    if (el.dataset.wcAnimated) return;
    el.dataset.wcAnimated = '1';
    var raw = (el.getAttribute('data-wc-stat-val') || el.textContent || '').trim();
    var m = raw.match(/^([^0-9]*)([0-9][0-9,]*(?:\\.[0-9]+)?)(.*)$/);
    if (!m) return;
    var prefix = m[1], numStr = m[2], suffix = m[3];
    var hasComma = numStr.indexOf(',') !== -1;
    var cleanNum = numStr.replace(/,/g, '');
    var target = parseFloat(cleanNum);
    if (isNaN(target)) return;
    var decimals = (cleanNum.split('.')[1] || '').length;
    var padLen = (!hasComma && !decimals && cleanNum.length > 1 && cleanNum[0] === '0') ? cleanNum.length : 0;
    var start = null, dur = 1400;
    function step(ts){
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      var cur = target * eased;
      var formatted = decimals ? cur.toFixed(decimals) : String(Math.round(cur));
      if (padLen) formatted = formatted.padStart(padLen, '0');
      if (hasComma && !decimals) formatted = Number(formatted).toLocaleString();
      el.textContent = prefix + formatted + suffix;
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = raw;
    }
    requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){ if (e.isIntersecting) { animateEl(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.2 });
    els.forEach(function(el){ io.observe(el); });
  } else {
    els.forEach(animateEl);
  }
})();
</script>`;

type DomSelection = {
  tag: string;
  text: string;
  src: string;
  href: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  backgroundColor: string;
  padding: string;
  margin: string;
  borderRadius: number;
  textAlign: string;
};

export default function Builder() {
  const { siteId } = useParams(); const { user, profile, policy } = useAuth(); const navigate = useNavigate(); const [searchParams] = useSearchParams();
  const [name, setName] = useState("My New Website"); const [category, setCategory] = useState("Landing Page");
  const [elements, setElements] = useState<EditorElement[]>([]); const [selectedId, setSelectedId] = useState<string | null>(null);
  const [device, setDevice] = useState<EditorDevice>("desktop"); const [preview, setPreview] = useState(searchParams.get("preview") === "1");
  const [leftTab, setLeftTab] = useState("Elements"); const [rightTab, setRightTab] = useState("Style");
  const [history, setHistory] = useState<EditorElement[][]>([]); const [future, setFuture] = useState<EditorElement[][]>([]);
  const [saveState, setSaveState] = useState<"loading" | "saving" | "saved" | "error">("loading"); const [seo, setSeo] = useState<SeoSettings>({ title: "", description: "", image: "" });
  const [importMeta, setImportMeta] = useState<Record<string, unknown> | null>(null);
  const [siteOwnerId, setSiteOwnerId] = useState("");
  const [siteWorkspaceId, setSiteWorkspaceId] = useState("");
  const [submissions, setSubmissions] = useState<{ id: string; fields: Record<string, string>; submittedAt?: unknown }[]>([]);
  const [previewNotice, setPreviewNotice] = useState("");
  const [snapshotHtml, setSnapshotHtml] = useState("");
  const [editorSrcDoc, setEditorSrcDoc] = useState("");
  const [editorMode, setEditorMode] = useState<"visual" | "blocks">("blocks");
  const [previewMode, setPreviewMode] = useState<"visual" | "blocks">("visual");
  const [domSel, setDomSel] = useState<DomSelection | null>(null);
  const [statsCfg, setStatsCfg] = useState<StatsConfig | null>(null);
  const editorFrameRef = useRef<HTMLIFrameElement | null>(null);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const selectedDomRef = useRef<HTMLElement | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (!user || !siteId) return;
    getWebsite(user.uid, siteId).then(s => {
      if (s.exists()) {
        const d = s.data();
        setName(String(d.name || "My Website"));
        setCategory(String(d.category || "Landing Page"));
        setSiteOwnerId(String(d.ownerId || user.uid));
        setSiteWorkspaceId(String(d.workspaceId || profile?.workspaceId || `ws_${user.uid}`));
        setSeo(d.seo || { title: String(d.name || ""), description: String(d.description || ""), image: "" });
        const meta = d.importMetadata && typeof d.importMetadata === "object" ? (d.importMetadata as Record<string, unknown>) : null;
        setImportMeta(meta);
        const html = typeof meta?.snapshotHtml === "string" ? meta.snapshotHtml : "";
        setSnapshotHtml(html);
        setEditorSrcDoc(stripScripts(html));
        if (html) setEditorMode("visual");
        const page = (d.pages as any[])?.[0];
        const raw = Array.isArray(page?.elements) ? page.elements : Array.isArray(page?.blocks) ? page.blocks : [];
        setElements(raw.length ? raw.map(normalizeElement) : [normalizeElement(makeElement("hero")), normalizeElement(makeElement("paragraph"))]);
      }
      setSaveState("saved");
      loaded.current = true;
    }).catch(() => setSaveState("error"));
  }, [siteId, user]);

  function buildPayload(extra: Record<string, unknown> = {}) {
    const nextMeta = importMeta ? { ...importMeta, snapshotHtml } : (snapshotHtml ? { snapshotHtml } : null);
    return {
      name,
      category,
      pages: [{ id: "home", name: "Home", path: "/", elements, blocks: elements }],
      seo,
      ...(nextMeta ? { importMetadata: nextMeta } : {}),
      ...extra,
    };
  }

  useEffect(() => {
    if (!loaded.current || !user || !siteId || siteId === "new") return;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      updateWebsite(user.uid, siteId, buildPayload()).then(() => setSaveState("saved")).catch(() => setSaveState("error"));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [elements, name, category, seo, snapshotHtml, user, siteId]);

  useEffect(() => {
    if (!user || !siteId || !siteWorkspaceId) return;
    const q = query(
      collection(db, "formSubmissions"),
      where("websiteId", "==", siteId),
      where("ownerId", "==", siteOwnerId || user.uid),
      where("workspaceId", "==", siteWorkspaceId),
    );
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          fields: (d.data().fields || {}) as Record<string, string>,
          submittedAt: d.data().submittedAt,
        }));
        items.sort((a, b) => {
          const as = (a.submittedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bs = (b.submittedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bs - as;
        });
        setSubmissions(items);
      },
      () => undefined,
    );
  }, [user, siteId, siteOwnerId, siteWorkspaceId]);

  function handlePreviewFrameLoad() {
    const doc = previewFrameRef.current?.contentDocument;
    if (!doc) return;
    doc.addEventListener("submit", async (e) => {
      const form = e.target as HTMLFormElement | null;
      if (!form || form.tagName !== "FORM") return;
      e.preventDefault();
      const fields: Record<string, string> = {};
      const controls = form.querySelectorAll("input, select, textarea");
      controls.forEach((ctrl, idx) => {
        const input = ctrl as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
        if (input.type === "submit" || input.type === "button" || input.type === "hidden") return;
        const val = (input.value || "").trim();
        if (!val) return;
        const labelEl = input.id ? doc.querySelector(`label[for="${input.id}"]`) : input.closest("label");
        const key = (
          labelEl?.textContent ||
          input.getAttribute("aria-label") ||
          input.getAttribute("placeholder") ||
          input.name ||
          input.id ||
          `Field ${idx + 1}`
        ).trim().slice(0, 60);
        fields[key] = val;
      });
      if (Object.keys(fields).length === 0) return;
      try {
        await addDoc(collection(db, "formSubmissions"), {
          websiteId: siteId || "",
          websiteName: name,
          ownerId: siteOwnerId || user?.uid || "",
          workspaceId: siteWorkspaceId || profile?.workspaceId || `ws_${user?.uid || ""}`,
          fields,
          submittedAt: serverTimestamp(),
        });
        setPreviewNotice("Form details saved to your Control Panel (Leads tab)!");
        window.setTimeout(() => setPreviewNotice(""), 4000);
        form.reset();
      } catch (err) {
        setPreviewNotice(err instanceof Error ? err.message : "Could not save form submission.");
      }
    }, true);
  }

  function syncDomToSnapshot() {
    const doc = editorFrameRef.current?.contentDocument;
    if (!doc) return;
    const clone = doc.documentElement.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-webcraft-editor-ui]").forEach(el => el.remove());
    clone.querySelectorAll("[data-wc-selected]").forEach(el => el.removeAttribute("data-wc-selected"));
    clone.querySelectorAll("[contenteditable]").forEach(el => el.removeAttribute("contenteditable"));
    const scripts = extractScripts(snapshotHtml);
    if (clone.querySelector("[data-wc-stat-val]")) {
      scripts.push(statsAnimationScript);
    }
    let serialized = "<!DOCTYPE html>\n" + clone.outerHTML;
    if (scripts.length) {
      serialized = serialized.replace(/<\/body>/i, `${scripts.join("\n")}\n</body>`);
    }
    setSnapshotHtml(serialized);
  }

  function readDomSelection(el: HTMLElement): DomSelection {
    const win = editorFrameRef.current?.contentWindow;
    const cs = win ? win.getComputedStyle(el) : getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      text: el.children.length === 0 ? (el.textContent || "") : (el.innerText || ""),
      src: el.getAttribute("src") || "",
      href: el.getAttribute("href") || "",
      fontSize: parseInt(cs.fontSize, 10) || 16,
      fontWeight: parseInt(cs.fontWeight, 10) || 400,
      color: rgbToHex(cs.color),
      backgroundColor: rgbToHex(cs.backgroundColor),
      padding: cs.padding || "",
      margin: cs.margin || "",
      borderRadius: parseInt(cs.borderRadius, 10) || 0,
      textAlign: cs.textAlign || "left",
    };
  }

  function handleEditorFrameLoad() {
    const doc = editorFrameRef.current?.contentDocument;
    if (!doc || !doc.body) return;
    if (!doc.head.querySelector("[data-webcraft-editor-ui]")) {
      const style = doc.createElement("style");
      style.setAttribute("data-webcraft-editor-ui", "true");
      style.textContent = `
        body *:hover { outline: 2px dashed rgba(99,102,241,.8) !important; outline-offset: 2px; cursor: pointer; }
        [data-wc-selected="true"] { outline: 2px solid #4f46e5 !important; outline-offset: 2px; }
      `;
      doc.head.appendChild(style);
    }

    doc.body.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.target as HTMLElement | null;
      if (!target || target === doc.body || target === doc.documentElement) return;
      doc.querySelectorAll("[data-wc-selected]").forEach(el => el.removeAttribute("data-wc-selected"));
      const statsRoot = target.closest("[data-wc-stats]") as HTMLElement | null;
      const activeEl = statsRoot || target;
      activeEl.setAttribute("data-wc-selected", "true");
      selectedDomRef.current = activeEl;
      setDomSel(readDomSelection(activeEl));
      const rawStats = activeEl.getAttribute("data-wc-stats");
      if (rawStats) {
        try { setStatsCfg(JSON.parse(rawStats) as StatsConfig); } catch { setStatsCfg(null); }
      } else {
        setStatsCfg(null);
      }
    });

    doc.body.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName === "IMG" || target === doc.body) return;
      target.contentEditable = "true";
      target.focus();
      const onBlur = () => {
        target.removeAttribute("contenteditable");
        target.removeEventListener("blur", onBlur);
        setDomSel(readDomSelection(target));
        syncDomToSnapshot();
      };
      target.addEventListener("blur", onBlur);
    });
  }

  function updateDomProp(patch: Partial<DomSelection>) {
    const el = selectedDomRef.current;
    if (!el || !domSel) return;
    const next = { ...domSel, ...patch };
    if (patch.text !== undefined) {
      if (el.children.length === 0) el.textContent = patch.text;
      else el.innerText = patch.text;
    }
    if (patch.src !== undefined && el.tagName === "IMG") el.setAttribute("src", patch.src);
    if (patch.href !== undefined && el.tagName === "A") el.setAttribute("href", patch.href);
    if (patch.fontSize !== undefined) el.style.fontSize = `${patch.fontSize}px`;
    if (patch.fontWeight !== undefined) el.style.fontWeight = String(patch.fontWeight);
    if (patch.color !== undefined) el.style.color = patch.color;
    if (patch.backgroundColor !== undefined) el.style.backgroundColor = patch.backgroundColor;
    if (patch.padding !== undefined) el.style.padding = patch.padding;
    if (patch.margin !== undefined) el.style.margin = patch.margin;
    if (patch.borderRadius !== undefined) el.style.borderRadius = `${patch.borderRadius}px`;
    if (patch.textAlign !== undefined) el.style.textAlign = patch.textAlign;
    setDomSel(next);
    syncDomToSnapshot();
  }

  function deleteSelectedDom() {
    const el = selectedDomRef.current;
    if (!el) return;
    el.remove();
    selectedDomRef.current = null;
    setDomSel(null);
    setStatsCfg(null);
    syncDomToSnapshot();
  }

  function applyStatsConfig(next: StatsConfig) {
    const el = selectedDomRef.current;
    if (!el) return;
    el.setAttribute("data-wc-stats", JSON.stringify(next));
    el.style.background = next.bgColor;
    el.style.padding = "56px 24px";
    el.style.width = "100%";
    el.style.display = "block";
    el.innerHTML = renderStatsSectionHtml(next);
    setStatsCfg(next);
    setDomSel(readDomSelection(el));
    syncDomToSnapshot();
  }

  function replaceWithStatsSection() {
    const el = selectedDomRef.current;
    if (!el) return;
    const container = (el.closest("section, header, footer, div") as HTMLElement | null) || el;
    container.setAttribute("data-wc-selected", "true");
    selectedDomRef.current = container;
    applyStatsConfig(defaultStatsConfig);
  }

  function commit(next: EditorElement[]) { setHistory(h => [...h.slice(-49), elements]); setFuture([]); setElements(next); }
  function undo() { if (!history.length) return; const previous = history[history.length - 1]; setFuture(f => [elements, ...f]); setHistory(history.slice(0, -1)); setElements(previous); }
  function redo() { if (!future.length) return; const next = future[0]; setHistory(h => [...h, elements]); setFuture(future.slice(1)); setElements(next); }
  function addElement(type: EditorElementType) { const created = makeElement(type); commit([...elements, created]); setSelectedId(created.id); }
  function deleteElement(id: string) { commit(elements.filter(e => e.id !== id)); if (selectedId === id) setSelectedId(null); }
  function duplicateElement(id: string) { const index = elements.findIndex(e => e.id === id); if (index < 0) return; const copy = { ...makeElement(elements[index].type), id: crypto.randomUUID(), content: elements[index].content, styles: JSON.parse(JSON.stringify(elements[index].styles)), properties: JSON.parse(JSON.stringify(elements[index].properties)), children: JSON.parse(JSON.stringify(elements[index].children)) }; const next = [...elements]; next.splice(index + 1, 0, copy); commit(next); setSelectedId(copy.id); }
  function dragEnd(event: DragEndEvent) { const { active, over } = event; if (over && active.id !== over.id) { const oldIndex = elements.findIndex(e => e.id === active.id); const newIndex = elements.findIndex(e => e.id === over.id); if (oldIndex >= 0 && newIndex >= 0) commit(arrayMove(elements, oldIndex, newIndex)); } }
  function handleDrop(event: React.DragEvent) { event.preventDefault(); const type = event.dataTransfer.getData("editor-element") as EditorElementType; if (type && elementLabels[type]) addElement(type); }
  function updateSelected(patch: (element: EditorElement) => EditorElement) { if (!selectedId) return; commit(elements.map(e => e.id === selectedId ? patch(e) : e)); }
  function updateStyle(key: keyof ElementStyles, value: string | number) { updateSelected(e => ({ ...e, styles: { ...e.styles, [device]: { ...e.styles[device], [key]: value } } })); }
  const selected = elements.find(e => e.id === selectedId) || null;

  async function saveNow() { if (!user || !siteId) return; setSaveState("saving"); try { await updateWebsite(user.uid, siteId, buildPayload()); setSaveState("saved"); } catch { setSaveState("error"); } }
  async function publish() { if (!user || !siteId) return; if (policy && !policy.canPublishWebsite) { window.alert("Publishing is disabled by your Admin policy."); return; } setSaveState("saving"); try { await updateWebsite(user.uid, siteId, buildPayload({ status: "published" })); setSaveState("saved"); } catch (err) { setSaveState("error"); if (err instanceof Error) window.alert(err.message); } }

  const canvasWidth = device === "desktop" ? "100%" : device === "tablet" ? "768px" : "390px";
  if (preview) return <div className="fixed inset-0 z-50 overflow-auto bg-slate-100 text-slate-900"><header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4"><button onClick={() => setPreview(false)} className="btn btn-muted text-sm"><ArrowLeft size={16} />Return to editor</button>{previewNotice && <span className="rounded-lg bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">{previewNotice}</span>}<div className="flex items-center gap-2">{snapshotHtml && <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"><button onClick={() => setPreviewMode("visual")} className={`rounded-md px-2.5 py-1 font-medium ${previewMode === "visual" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Visual</button><button onClick={() => setPreviewMode("blocks")} className={`rounded-md px-2.5 py-1 font-medium ${previewMode === "blocks" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Blocks</button></div>}<div className="flex items-center gap-1"><button onClick={() => setDevice("desktop")} className={`grid h-9 w-9 place-items-center rounded-lg ${device === "desktop" ? "bg-indigo-100 text-indigo-600" : "text-slate-500"}`}><Monitor size={17} /></button><button onClick={() => setDevice("tablet")} className={`grid h-9 w-9 place-items-center rounded-lg ${device === "tablet" ? "bg-indigo-100 text-indigo-600" : "text-slate-500"}`}><Tablet size={17} /></button><button onClick={() => setDevice("mobile")} className={`grid h-9 w-9 place-items-center rounded-lg ${device === "mobile" ? "bg-indigo-100 text-indigo-600" : "text-slate-500"}`}><Smartphone size={17} /></button></div></div></header>{snapshotHtml && previewMode === "visual" ? <iframe ref={previewFrameRef} onLoad={handlePreviewFrameLoad} title={name} srcDoc={snapshotHtml} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" className="mx-auto block border-0 bg-white transition-all duration-200" style={{ width: canvasWidth, maxWidth: "100%", height: "calc(100vh - 56px)" }} /> : <main className="mx-auto bg-white transition-all duration-200" style={{ width: canvasWidth, maxWidth: "100%", minHeight: "calc(100vh - 56px)", padding: "24px" }}>{elements.map(element => <div key={element.id} className="mb-5"><PreviewElement element={element} device={device} /></div>)}</main>}</div>;

  return <div className="fixed inset-0 z-40 flex flex-col bg-[#080d1a] text-slate-100"><header className="h-16 shrink-0 border-b border-slate-800 flex items-center gap-3 px-3"><button onClick={() => navigate("/websites")} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-800 text-slate-400" title="Back"><ArrowLeft size={17} /></button><div className="hidden h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 sm:grid"><LayoutPanelTop size={18} /></div><input value={name} onChange={e => setName(e.target.value)} className="min-w-0 max-w-[280px] flex-1 rounded-lg border border-slate-800 bg-[#0d1527] px-3 py-2 text-sm font-semibold outline-none focus:border-indigo-500" aria-label="Website name" /><div className={`hidden items-center gap-1.5 text-xs sm:flex ${saveState === "error" ? "text-rose-400" : saveState === "saving" ? "text-amber-300" : "text-emerald-400"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" /> {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Save error" : "Loading"}</div><div className="ml-auto flex items-center gap-1">{snapshotHtml && <div className="mr-2 hidden items-center rounded-lg border border-slate-800 bg-slate-900/70 p-0.5 text-xs sm:flex"><button onClick={() => { setEditorSrcDoc(stripScripts(snapshotHtml)); setEditorMode("visual"); }} className={`rounded-md px-2.5 py-1 font-medium ${editorMode === "visual" ? "bg-indigo-500 text-white" : "text-slate-400"}`}>Visual</button><button onClick={() => setEditorMode("blocks")} className={`rounded-md px-2.5 py-1 font-medium ${editorMode === "blocks" ? "bg-indigo-500 text-white" : "text-slate-400"}`}>Blocks</button></div>}<button onClick={undo} disabled={!history.length} className="editor-icon" title="Undo"><Undo2 size={17} /></button><button onClick={redo} disabled={!future.length} className="editor-icon" title="Redo"><Redo2 size={17} /></button><div className="mx-1 h-6 w-px bg-slate-800" /><button onClick={() => setDevice("desktop")} className={`editor-icon ${device === "desktop" ? "bg-indigo-500/15 text-indigo-300" : ""}`} title="Desktop"><Monitor size={17} /></button><button onClick={() => setDevice("tablet")} className={`editor-icon ${device === "tablet" ? "bg-indigo-500/15 text-indigo-300" : ""}`} title="Tablet"><Tablet size={17} /></button><button onClick={() => setDevice("mobile")} className={`editor-icon ${device === "mobile" ? "bg-indigo-500/15 text-indigo-300" : ""}`} title="Mobile"><Smartphone size={17} /></button><button onClick={() => setPreview(true)} className="editor-icon hidden sm:grid" title="Preview"><Eye size={17} /></button><button onClick={saveNow} className="btn btn-muted h-9 px-3 text-xs"><Save size={15} /><span className="hidden md:inline">Save</span></button><button onClick={publish} className="btn btn-primary h-9 px-3 text-xs"><Check size={15} /><span className="hidden md:inline">Publish</span></button></div></header>
    <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)_280px] max-xl:grid-cols-[190px_minmax(0,1fr)_250px] max-lg:grid-cols-[170px_minmax(0,1fr)] max-md:grid-cols-1"><aside className="border-r border-slate-800 bg-[#0c1322] overflow-auto max-md:hidden"><div className="grid grid-cols-2 border-b border-slate-800">{["Elements", "Layers"].map(tab => <button key={tab} onClick={() => setLeftTab(tab)} className={`h-11 text-xs font-medium ${leftTab === tab ? "border-b-2 border-indigo-500 text-indigo-300" : "text-slate-500"}`}>{tab}</button>)}</div>{leftTab === "Elements" ? <div className="p-3">{palette.map(group => <div key={group.label} className="mb-5"><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{group.label}</p><div className="grid grid-cols-2 gap-2">{group.items.map(type => { const icon = type === "heading" ? Heading1 : type === "image" ? ImageIcon : type === "video" ? Video : type === "section" ? PanelTop : type === "columns" ? Columns3 : type === "grid" ? Grid3X3 : type === "button" ? MousePointerClick : Package; const Icon = icon; return <button key={type} draggable onDragStart={e => e.dataTransfer.setData("editor-element", type)} onClick={() => addElement(type)} className="flex min-h-16 flex-col items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/30 text-[11px] text-slate-400 transition hover:border-indigo-400/40 hover:text-indigo-200"><Icon size={16} />{elementLabels[type]}</button> })}</div></div>)}</div> : <div className="p-2">{elements.map((element, index) => <button key={element.id} onClick={() => setSelectedId(element.id)} className={`mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ${selectedId === element.id ? "bg-indigo-500/15 text-indigo-200" : "text-slate-400 hover:bg-slate-800/60"}`}><ChevronRight size={12} /><span className="truncate">{element.name}</span><span className="ml-auto text-slate-600">{index + 1}</span></button>)}</div>}</aside>
      <main className="overflow-auto bg-[#151d2d] p-4 sm:p-6" onClick={() => setSelectedId(null)} onDragOver={e => e.preventDefault()} onDrop={handleDrop}>
        {editorMode === "visual" && editorSrcDoc ? (
          <div className="mx-auto flex h-full flex-col bg-white shadow-2xl transition-[width] duration-200" style={{ width: canvasWidth, maxWidth: "100%", minHeight: "calc(100vh - 112px)" }}>
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
              <span>Live Visual Editor — Click any element to edit style, or double-click text to type directly</span>
              {domSel && <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">&lt;{domSel.tag}&gt;</span>}
            </div>
            <iframe ref={editorFrameRef} title={name} srcDoc={editorSrcDoc} onLoad={handleEditorFrameLoad} sandbox="allow-same-origin" className="w-full flex-1 border-0 bg-white" style={{ minHeight: "calc(100vh - 145px)" }} />
          </div>
        ) : (
          <div className="mx-auto bg-white text-slate-900 shadow-2xl transition-[width] duration-200" style={{ width: canvasWidth, maxWidth: "100%", minHeight: "720px", padding: device === "mobile" ? "20px" : "40px" }}><div className="mb-8 border-b border-slate-200 pb-4"><div className="flex items-center justify-between"><b className="text-sm">{name}</b><div className="text-xs text-slate-400">Home · About · Contact</div></div></div><DndContext collisionDetection={closestCenter} onDragEnd={dragEnd}><SortableContext items={elements.map(e => e.id)} strategy={verticalListSortingStrategy}>{elements.map(element => <div key={element.id} className="mb-5"><SortableElement element={element} selected={selectedId === element.id} device={device} onSelect={setSelectedId} onDelete={deleteElement} onDuplicate={duplicateElement} /></div>)}</SortableContext></DndContext>{elements.length === 0 && <div className="grid min-h-64 place-items-center rounded-xl border-2 border-dashed border-slate-300 text-sm text-slate-400">Drag an element onto the canvas</div>}</div>
        )}
      </main>
      <aside className="border-l border-slate-800 bg-[#0c1322] overflow-auto max-lg:hidden"><div className="grid grid-cols-3 border-b border-slate-800">{["Style", "SEO", "Leads"].map(tab => <button key={tab} onClick={() => setRightTab(tab)} className={`h-11 text-xs font-medium ${rightTab === tab ? "border-b-2 border-indigo-500 text-indigo-300" : "text-slate-500"}`}>{tab}{tab === "Leads" && submissions.length > 0 ? ` (${submissions.length})` : ""}</button>)}</div>{rightTab === "Style" ? <div className="p-4">{editorMode === "visual" && editorSrcDoc ? (domSel ? <>
        <div className="mb-4 flex items-center justify-between"><div><p className="text-xs text-slate-500">Selected live element</p><p className="mt-1 font-mono text-sm font-semibold text-indigo-300">&lt;{domSel.tag}&gt;</p></div><button onClick={deleteSelectedDom} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300" title="Delete element"><Trash2 size={15} /></button></div>
        {!statsCfg && (
          <button type="button" onClick={replaceWithStatsSection} className="btn btn-primary mb-4 w-full text-xs">
            Replace with Impact Numbers Section
          </button>
        )}
        {statsCfg ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Impact Numbers Control Panel</p>
            <PropertyText label="Badge Text" value={statsCfg.badge} onChange={v => applyStatsConfig({ ...statsCfg, badge: v })} />
            <PropertyText label="Heading" value={statsCfg.heading} onChange={v => applyStatsConfig({ ...statsCfg, heading: v })} />
            <PropertyText label="Subheading" value={statsCfg.subheading} onChange={v => applyStatsConfig({ ...statsCfg, subheading: v })} />
            <PropertyColor label="Section Background" value={statsCfg.bgColor} onChange={v => applyStatsConfig({ ...statsCfg, bgColor: v })} />
            <PropertyColor label="Number Accent Color" value={statsCfg.accentColor} onChange={v => applyStatsConfig({ ...statsCfg, accentColor: v })} />
            <div className="border-t border-slate-800 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Number Cards ({statsCfg.items.length})</span>
                <button type="button" onClick={() => applyStatsConfig({ ...statsCfg, items: [...statsCfg.items, { value: "100+", label: "New Metric" }] })} className="rounded-md bg-indigo-500/20 px-2 py-1 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/30">+ Add</button>
              </div>
              <div className="space-y-2.5">
                {statsCfg.items.map((item, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase text-slate-500">Card {idx + 1}</span>
                      <button type="button" onClick={() => applyStatsConfig({ ...statsCfg, items: statsCfg.items.filter((_, i) => i !== idx) })} className="text-rose-400 hover:text-rose-300 text-[11px]">Remove</button>
                    </div>
                    <input value={item.value} onChange={e => applyStatsConfig({ ...statsCfg, items: statsCfg.items.map((x, i) => i === idx ? { ...x, value: e.target.value } : x) })} placeholder="75,000+" className="field h-8 text-xs font-bold" />
                    <input value={item.label} onChange={e => applyStatsConfig({ ...statsCfg, items: statsCfg.items.map((x, i) => i === idx ? { ...x, label: e.target.value } : x) })} placeholder="Students Trained" className="field h-8 text-xs" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {domSel.tag !== "img" && <label className="mb-4 block text-xs text-slate-400">Text Content<textarea value={domSel.text} onChange={e => updateDomProp({ text: e.target.value })} rows={3} className="field mt-2 resize-none" /></label>}
            {domSel.tag === "img" && <label className="mb-4 block text-xs text-slate-400">Image URL<input value={domSel.src} onChange={e => updateDomProp({ src: e.target.value })} className="field mt-2" placeholder="https://…" /></label>}
            {domSel.tag === "a" && <label className="mb-4 block text-xs text-slate-400">Link URL<input value={domSel.href} onChange={e => updateDomProp({ href: e.target.value })} className="field mt-2" placeholder="https://…" /></label>}
            <PropertyNumber label="Font size (px)" value={domSel.fontSize} onChange={v => updateDomProp({ fontSize: v })} />
            <PropertyNumber label="Font weight" value={domSel.fontWeight} onChange={v => updateDomProp({ fontWeight: v })} />
            <PropertyColor label="Text color" value={domSel.color} onChange={v => updateDomProp({ color: v })} />
            <PropertyColor label="Background" value={domSel.backgroundColor} onChange={v => updateDomProp({ backgroundColor: v })} />
            <PropertyText label="Padding" value={domSel.padding} onChange={v => updateDomProp({ padding: v })} />
            <PropertyText label="Margin" value={domSel.margin} onChange={v => updateDomProp({ margin: v })} />
            <PropertyNumber label="Border radius (px)" value={domSel.borderRadius} onChange={v => updateDomProp({ borderRadius: v })} />
            <PropertySelect label="Text align" value={domSel.textAlign} options={["left", "center", "right"]} onChange={v => updateDomProp({ textAlign: v })} />
          </>
        )}
      </> : <div className="py-16 text-center"><MousePointerClick size={22} className="mx-auto text-slate-600" /><p className="mt-3 text-xs text-slate-500">Click any element in the live website to edit it</p></div>) : (selected ? <><div className="mb-4 flex items-center justify-between"><div><p className="text-xs text-slate-500">Selected element</p><p className="mt-1 text-sm font-semibold">{selected.name}</p></div><button onClick={() => deleteElement(selected.id)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={15} /></button></div><label className="mb-4 block text-xs text-slate-400">Content<textarea value={selected.content} onChange={e => updateSelected(x => ({ ...x, content: e.target.value }))} rows={3} className="field mt-2 resize-none" /></label>{["image", "video"].includes(selected.type) && <label className="mb-4 block text-xs text-slate-400">{selected.type === "image" ? "Image URL" : "Video URL"}<input value={selected.content} onChange={e => updateSelected(x => ({ ...x, content: e.target.value }))} className="field mt-2" placeholder="https://…" /></label>}<PropertySelect label="Font family" value={resolveStyles(selected, device).fontFamily} options={["Inter, sans-serif", "Georgia, serif", "Arial, sans-serif", "monospace"]} onChange={v => updateStyle("fontFamily", v)} /><PropertyNumber label="Font size" value={resolveStyles(selected, device).fontSize} onChange={v => updateStyle("fontSize", v)} /><PropertyNumber label="Font weight" value={resolveStyles(selected, device).fontWeight} onChange={v => updateStyle("fontWeight", v)} /><PropertyColor label="Text color" value={resolveStyles(selected, device).color} onChange={v => updateStyle("color", v)} /><PropertyColor label="Background" value={resolveStyles(selected, device).backgroundColor} onChange={v => updateStyle("backgroundColor", v)} /><PropertyText label="Width" value={resolveStyles(selected, device).width} onChange={v => updateStyle("width", v)} /><PropertyText label="Height" value={resolveStyles(selected, device).height} onChange={v => updateStyle("height", v)} /><PropertyText label="Padding" value={resolveStyles(selected, device).padding} onChange={v => updateStyle("padding", v)} /><PropertyText label="Margin" value={resolveStyles(selected, device).margin} onChange={v => updateStyle("margin", v)} /><PropertyNumber label="Border" value={resolveStyles(selected, device).borderWidth} onChange={v => updateStyle("borderWidth", v)} /><PropertyNumber label="Border radius" value={resolveStyles(selected, device).borderRadius} onChange={v => updateStyle("borderRadius", v)} /><PropertySelect label="Text align" value={resolveStyles(selected, device).textAlign} options={["left", "center", "right"]} onChange={v => updateStyle("textAlign", v as ElementStyles["textAlign"])} /><PropertySelect label="Visibility" value={resolveStyles(selected, device).display} options={["block", "flex", "grid", "none"]} onChange={v => updateStyle("display", v)} /></> : <div className="py-16 text-center"><MousePointerClick size={22} className="mx-auto text-slate-600" /><p className="mt-3 text-xs text-slate-500">Select an element to edit properties</p></div>)}</div> : rightTab === "SEO" ? <div className="p-4"><label className="mb-4 block text-xs text-slate-400">Page title<input value={seo.title} onChange={e => setSeo({ ...seo, title: e.target.value })} className="field mt-2" /></label><label className="mb-4 block text-xs text-slate-400">Meta description<textarea value={seo.description} onChange={e => setSeo({ ...seo, description: e.target.value })} rows={4} className="field mt-2 resize-none" /></label><label className="block text-xs text-slate-400">Social image URL<input value={seo.image} onChange={e => setSeo({ ...seo, image: e.target.value })} className="field mt-2" /></label></div> : <div className="p-4 space-y-3"><div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Form Submissions</p><span className="text-xs text-slate-500">{submissions.length} total</span></div>{submissions.length === 0 ? <p className="py-10 text-center text-xs text-slate-500">No form submissions yet. Submit a form in Preview to save it here.</p> : submissions.map(sub => <div key={sub.id} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs space-y-1.5"><div className="flex items-center justify-between border-b border-slate-800 pb-1.5"><span className="text-[10px] text-slate-500">{(sub.submittedAt as { toDate?: () => Date } | undefined)?.toDate ? (sub.submittedAt as { toDate: () => Date }).toDate().toLocaleString() : "Just now"}</span><button type="button" onClick={() => deleteDoc(doc(db, "formSubmissions", sub.id))} className="text-rose-400 hover:text-rose-300" title="Delete"><Trash2 size={13} /></button></div>{Object.entries(sub.fields).map(([k, v]) => <div key={k}><span className="text-slate-500">{k}: </span><span className="text-slate-200 break-words">{v}</span></div>)}</div>)}</div>}</aside></div></div>;
}

function PreviewElement({ element, device }: { element: EditorElement; device: EditorDevice }) { const style = resolveStyles(element, device); const css: React.CSSProperties = { fontFamily: style.fontFamily, fontSize: style.fontSize, color: style.color, backgroundColor: style.backgroundColor, width: style.width, height: style.height, padding: style.padding, margin: style.margin, borderWidth: style.borderWidth, borderStyle: style.borderWidth ? "solid" : "none", borderColor: style.borderColor, borderRadius: style.borderRadius, textAlign: style.textAlign, display: style.display === "none" ? "none" : undefined }; if (element.type === "heading") return <h2 style={css} className="text-4xl">{element.content}</h2>; if (element.type === "paragraph" || element.type === "text") return <p style={css}>{element.content}</p>; if (element.type === "button") return <button style={css} className="rounded-lg px-5 py-3">{element.content}</button>; if (element.type === "image") return element.content ? <img style={css} src={element.content} alt="" className="rounded-xl object-cover" /> : <div style={css} className="grid h-44 place-items-center rounded-xl bg-slate-100 text-slate-400">Image</div>; if (element.type === "video") return <div style={css} className="grid h-52 place-items-center rounded-xl bg-slate-900 text-white">Video</div>; if (element.type === "divider") return <hr style={css} />; if (element.type === "spacer") return <div style={{ ...css, height: "48px" }} />; return <div style={css} className="mb-4 rounded-xl border border-slate-200 p-5"><b>{element.name}</b><p className="mt-2">{element.content}</p>{element.children.map(child => <div key={child.id} className="mt-2">{child.content}</div>)}</div> }

function PropertyText({ label, value, onChange }: { label: string; value: string | number; onChange: (value: string) => void }) { return <label className="mb-3 block text-xs text-slate-400">{label}<input value={String(value)} onChange={e => onChange(e.target.value)} className="field mt-1 h-9 text-xs" /></label> }
function PropertyNumber({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) { return <label className="mb-3 block text-xs text-slate-400">{label}<input type="number" value={value} onChange={e => onChange(Number(e.target.value) || 0)} className="field mt-1 h-9 text-xs" /></label> }
function PropertyColor({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="mb-3 flex items-center justify-between text-xs text-slate-400">{label}<input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#0f172a"} onChange={e => onChange(e.target.value)} className="h-8 w-12 rounded border-0 bg-transparent" /></label> }
function PropertySelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) { return <label className="mb-3 block text-xs text-slate-400">{label}<select value={value} onChange={e => onChange(e.target.value)} className="field mt-1 h-9 text-xs">{options.map(option => <option key={option} value={option}>{option}</option>)}</select></label> }