/** Every way a board leaves the companion, by name. */
import { findFormat, frameKind } from "../formats.ts";
import { layoutBoard } from "../layout/index.ts";
import { sceneToSvg } from "../render/svg.ts";
import type { Board } from "../workspace.ts";
import { toExcalidraw } from "./excalidraw.ts";
import { toHtml } from "./html.ts";
import { type ExportMeta, toMarkdown } from "./markdown.ts";
import { toMermaid } from "./mermaid.ts";
import { toModel } from "./model.ts";
import { diagramFrame, diagramTitle } from "./notation.ts";

export const EXPORT_FORMATS = ["md", "html", "svg", "mermaid", "json", "excalidraw"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXTENSION: Record<ExportFormat, string> = {
  md: "md",
  html: "html",
  svg: "svg",
  mermaid: "mmd",
  json: "model.json",
  excalidraw: "excalidraw",
};

export function exportBoard(board: Board, format: ExportFormat, meta: ExportMeta): string {
  switch (format) {
    case "md":
      return toMarkdown(board, meta);
    case "html":
      return toHtml(board, meta);
    case "svg":
      return `${sceneToSvg(layoutBoard(board, meta.locale, { colours: meta.colours }), diagramTitle(board, meta.locale), diagramFrame(board, meta.locale, true))}\n`;
    case "mermaid":
      return `${toMermaid(board, meta.locale)}\n`;
    case "json":
      return `${JSON.stringify(toModel(board, meta.originLabel), null, 2)}\n`;
    case "excalidraw":
      return toExcalidraw(
        layoutBoard(board, meta.locale, { colours: meta.colours }),
        frameKind(findFormat(board.format)),
      );
  }
}

export type { ExportMeta } from "./markdown.ts";
