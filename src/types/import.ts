import type { EditorElement } from "./editor";

export type ImportedAsset = { url: string; alt: string };
export type ImportedSection = { type: string; label: string; text: string };

export type PlaywrightImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export type PlaywrightHeading = {
  tag: "h1" | "h2" | "h3";
  text: string;
};

export type PlaywrightSection = {
  index: number;
  tag: string;
  text: string;
  backgroundColor: string;
};

export type PlaywrightTheme = {
  bodyFont: string;
  bodyBackground: string;
  bodyTextColor: string;
  colors: Array<{ color: string; count: number }>;
};

export type PlaywrightAnalysis = {
  title: string;
  description: string;
  url: string;
  pageText: string;
  headings: PlaywrightHeading[];
  images: PlaywrightImage[];
  sections: PlaywrightSection[];
  theme: PlaywrightTheme;
};

export type PlaywrightImportResponse = {
  success: true;
  analysis: PlaywrightAnalysis;
  snapshotHtml?: string;
  screenshotDataUrl: string;
  notice: string;
};

export type ImportAnalysis = {
  name: string;
  originalUrl: string;
  designTokens: {
    colors: { primary:string; secondary:string; accent:string; background:string; text:string };
    typography: { heading:string; body:string };
    spacing: { section:string; container:string; cardRadius:string };
  };
  sections: ImportedSection[];
  elements: EditorElement[];
  assets: ImportedAsset[];
  warnings: string[];
  unsupported: string[];
  aiUsed?: boolean;
};
