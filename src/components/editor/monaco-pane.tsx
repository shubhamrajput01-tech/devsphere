"use client";

import dynamic from "next/dynamic";
import { loader, type OnMount } from "@monaco-editor/react";
import type { BeforeMount } from "@monaco-editor/react";
import { monacoLanguageId } from "@/lib/utils";

const EDITOR_THEME = "devsphere-dark";

loader.config({ paths: { vs: "/monaco/vs" } });

const Monaco = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-xs text-fg-subtle">Loading editor…</div>,
});

export type SelectionInfo = { text: string; startLine: number; endLine: number };
export type CursorInfo = { line: number; column: number };
export type EditorMarker = { severity: number; message: string; startLineNumber: number; startColumn: number };

function defineThemes(monaco: Parameters<BeforeMount>[0]) {
  monaco.editor.defineTheme(EDITOR_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "7f8ba0", fontStyle: "italic" },
      { token: "keyword", foreground: "c2caff" },
      { token: "string", foreground: "8acdd2" },
      { token: "number", foreground: "9aa6f2" },
      { token: "type", foreground: "aab4c4" },
    ],
    colors: {
      "editor.background": "#0e131a",
      "editor.foreground": "#e5eaf1",
      "editor.lineHighlightBackground": "#1c2330",
      "editorLineNumber.foreground": "#7f8ba0",
      "editorLineNumber.activeForeground": "#aab4c4",
      "editorGutter.background": "#0e131a",
      "editor.selectionBackground": "#5f68c855",
      "editor.inactiveSelectionBackground": "#5f68c822",
      "editorCursor.foreground": "#c2caff",
      "editorIndentGuide.background1": "#1c2330",
      "editorBracketMatch.background": "#3f7d8733",
      "editorBracketMatch.border": "#8acdd2",
      "editorWidget.background": "#1c2330",
      "editorSuggestWidget.background": "#1c2330",
      "editorSuggestWidget.selectedBackground": "#252e3b",
      "editorHoverWidget.background": "#1c2330",
      "minimap.background": "#0e131a",
      "scrollbarSlider.background": "#5f68c830",
      "scrollbarSlider.hoverBackground": "#5f68c850",
    },
  });
}

export function MonacoPane({
  value,
  language,
  onChange,
  onMount,
  height = "100%",
  minimap = false,
  wordWrap = false,
  fontSize = 13,
  readOnly = false,
  onSelectionChange,
  onCursorChange,
  onMarkersChange,
}: {
  value: string;
  language: string;
  onChange?: (value: string) => void;
  onMount?: OnMount;
  height?: string | number;
  minimap?: boolean;
  wordWrap?: boolean;
  fontSize?: number;
  readOnly?: boolean;
  onSelectionChange?: (selection: SelectionInfo) => void;
  onCursorChange?: (cursor: CursorInfo) => void;
  onMarkersChange?: (markers: EditorMarker[]) => void;
}) {
  return (
    <Monaco
      height={height}
      language={monacoLanguageId(language)}
      value={value}
      theme={EDITOR_THEME}
      onChange={(next) => onChange?.(next ?? "")}
      beforeMount={defineThemes}
      onValidate={(markers) => onMarkersChange?.(markers.map((marker) => ({
        severity: marker.severity,
        message: marker.message,
        startLineNumber: marker.startLineNumber,
        startColumn: marker.startColumn,
      })))}
      onMount={(editor, monaco) => {
        monaco.editor.setTheme(EDITOR_THEME);
        const publishSelection = () => {
          const model = editor.getModel();
          const selection = editor.getSelection();
          if (!model || !selection || selection.isEmpty()) {
            onSelectionChange?.({ text: "", startLine: 0, endLine: 0 });
            return;
          }
          onSelectionChange?.({
            text: model.getValueInRange(selection),
            startLine: selection.startLineNumber,
            endLine: selection.endLineNumber,
          });
        };
        const publishCursor = () => {
          const position = editor.getPosition();
          if (position) onCursorChange?.({ line: position.lineNumber, column: position.column });
        };
        editor.onDidChangeCursorSelection(publishSelection);
        editor.onDidChangeCursorPosition(publishCursor);
        publishSelection();
        publishCursor();
        onMount?.(editor, monaco);
      }}
      options={{
        automaticLayout: true,
        fontSize,
        fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
        fontLigatures: true,
        lineHeight: Math.round(fontSize * 1.6),
        minimap: { enabled: minimap },
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        cursorBlinking: "smooth",
        cursorSmoothCaretAnimation: "on",
        tabSize: 2,
        insertSpaces: true,
        wordWrap: wordWrap ? "on" : "off",
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: true, indentation: true },
        folding: true,
        glyphMargin: false,
        renderLineHighlight: "all",
        renderWhitespace: "selection",
        stickyScroll: { enabled: true },
        formatOnPaste: true,
        formatOnType: true,
        quickSuggestions: true,
        suggestOnTriggerCharacters: true,
        fixedOverflowWidgets: true,
        padding: { top: 12, bottom: 12 },
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
        readOnly,
        find: { addExtraSpaceOnTop: false },
      }}
    />
  );
}
