export type EditorDevice = "desktop" | "tablet" | "mobile";

export type EditorElementType =
  | "heading" | "paragraph" | "text" | "button" | "image" | "video"
  | "divider" | "spacer" | "icon" | "container" | "section" | "columns"
  | "grid" | "flex" | "navbar" | "hero" | "features" | "testimonials"
  | "pricing" | "contact" | "footer";

export type ElementStyles = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  backgroundColor: string;
  width: string;
  height: string;
  padding: string;
  margin: string;
  borderWidth: number;
  borderColor: string;
  borderRadius: number;
  textAlign: "left" | "center" | "right";
  display: "block" | "flex" | "grid" | "none";
};

export type EditorElement = {
  id: string;
  type: EditorElementType;
  name: string;
  content: string;
  styles: Record<EditorDevice, Partial<ElementStyles>>;
  properties: Record<string, unknown>;
  children: EditorElement[];
};

export type SeoSettings = {
  title: string;
  description: string;
  image: string;
};
