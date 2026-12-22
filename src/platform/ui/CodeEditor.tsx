import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language';
import { EditorState, RangeSet, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type DecorationSet,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useEffect, useRef } from 'react';

export type CodeLanguage = 'asm' | 'minic' | 'v8' | 'barebones' | 'plain';

/* ---------------- languages (tiny stream tokenizers) ---------------- */

const ASM_MNEMONIC = /^(nop|hlt|movi|mov|ld|st|ldr|str|add|sub|mul|div|and|or|xor|not|shl|shr|sar|ror|cmp|jmp|jz|jnz|jl|jge|push|pop|call|ret|out|load|store|addi|halt|jnc)\b/i;

const asmParser: StreamParser<unknown> = {
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(';') || stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^\.[a-z]+/i)) return 'meta';
    if (stream.match(/^[A-Za-z_][\w]*:/)) return 'labelName';
    if (stream.match(/^(R[0-7]|SP|FP|PC)\b/i)) return 'variableName.special';
    if (stream.match(ASM_MNEMONIC)) return 'keyword';
    if (stream.match(/^(0x[0-9a-f]+|-?\d+)/i)) return 'number';
    if (stream.match(/^[[\],+#]/)) return 'punctuation';
    stream.next();
    return 'variableName';
  },
};

const MINIC_KW = /^(int|ref|if|else|while|return|void)\b/;
const MINIC_BUILTIN = /^(out|outc|in|pixel)\b/;

const minicParser: StreamParser<{ inBlock: boolean }> = {
  startState: () => ({ inBlock: false }),
  token(stream, state) {
    if (state.inBlock) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inBlock = false;
      } else stream.skipToEnd();
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.inBlock = true;
      return 'comment';
    }
    if (stream.match(MINIC_KW)) return 'keyword';
    if (stream.match(MINIC_BUILTIN)) return 'variableName.function';
    if (stream.match(/^(0x[0-9a-f]+|\d+)/i)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*(?=\s*\()/)) return 'variableName.definition.function';
    if (stream.match(/^[A-Za-z_]\w*/)) return 'variableName';
    if (stream.match(/^(==|!=|<=|>=|&&|\|\||[-+*/%<>=!&])/)) return 'operator';
    stream.next();
    return 'punctuation';
  },
};

const v8Parser: StreamParser<unknown> = {
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(';') || stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^[0-9A-F]{4}\b/i)) return 'number';
    if (stream.match(/^[0-9A-F]{2}\b/i)) return 'number';
    stream.next();
    return null;
  },
};

const barebonesParser: StreamParser<unknown> = {
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match('//') || stream.match('#')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^(clear|incr|decr|while|not|do|end)\b/)) return 'keyword';
    if (stream.match(/^\d+/)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) return 'variableName';
    stream.next();
    return 'punctuation';
  },
};

const highlight = HighlightStyle.define([
  { tag: t.comment, color: '#8086b6', fontStyle: 'italic' },
  { tag: t.keyword, color: '#a285ff', fontWeight: '600' },
  { tag: t.number, color: '#f5c451' },
  { tag: t.labelName, color: '#57e3f0', fontWeight: '600' },
  { tag: t.meta, color: '#ff9a4d' },
  { tag: t.special(t.variableName), color: '#6ef0a6' },
  { tag: t.function(t.variableName), color: '#ff9a4d' },
  { tag: t.function(t.definition(t.variableName)), color: '#57e3f0' },
  { tag: t.operator, color: '#eaedff' },
  { tag: t.punctuation, color: '#a8aedb' },
  { tag: t.variableName, color: '#eaedff' },
]);

function languageExtension(lang: CodeLanguage): Extension[] {
  const parser =
    lang === 'asm' ? asmParser : lang === 'minic' ? minicParser : lang === 'v8' ? v8Parser : lang === 'barebones' ? barebonesParser : null;
  return parser ? [StreamLanguage.define(parser as StreamParser<unknown>), syntaxHighlighting(highlight)] : [];
}

/* ---------------- line decorations & breakpoints ---------------- */

export interface LineMarks {
  readonly reveal?: number | null;
  /** 1-based line currently executing. */
  readonly exec?: number | null;
  readonly linked?: readonly number[];
  readonly errors?: readonly number[];
}

const setMarks = StateEffect.define<LineMarks>();
const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (e.is(setMarks)) {
        const doc = tr.state.doc;
        const ranges: { from: number; deco: Decoration }[] = [];
        const add = (line: number, cls: string) => {
          if (line >= 1 && line <= doc.lines) ranges.push({ from: doc.line(line).from, deco: Decoration.line({ class: cls }) });
        };
        e.value.linked?.forEach((l) => add(l, 'cm-line-linked'));
        e.value.errors?.forEach((l) => add(l, 'cm-line-error'));
        if (e.value.exec) add(e.value.exec, 'cm-line-exec');
        ranges.sort((a, b) => a.from - b.from);
        return Decoration.set(ranges.map((r) => r.deco.range(r.from)), true);
      }
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

class BreakpointMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bp';
    return el;
  }
}
const bpMarker = new BreakpointMarker();
const setBreakpoints = StateEffect.define<readonly number[]>();
const bpField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    for (const e of tr.effects) {
      if (e.is(setBreakpoints)) {
        const doc = tr.state.doc;
        const lines = [...e.value].filter((l) => l >= 1 && l <= doc.lines).sort((a, b) => a - b);
        return RangeSet.of(lines.map((l) => bpMarker.range(doc.line(l).from)));
      }
    }
    return set.map(tr.changes);
  },
});

/* ---------------- component ---------------- */

export interface CodeEditorProps {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly language?: CodeLanguage;
  readonly readOnly?: boolean;
  readonly marks?: LineMarks;
  readonly breakpoints?: readonly number[];
  readonly onToggleBreakpoint?: (line: number) => void;
  readonly onCursorLine?: (line: number) => void;
  readonly ariaLabel: string;
  readonly testId?: string;
}

export function CodeEditor({
  value,
  onChange,
  language = 'plain',
  readOnly,
  marks,
  breakpoints,
  onToggleBreakpoint,
  onCursorLine,
  ariaLabel,
  testId,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cbs = useRef({ onChange, onToggleBreakpoint, onCursorLine });
  cbs.current = { onChange, onToggleBreakpoint, onCursorLine };

  useEffect(() => {
    if (!host.current) return;
    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.lineWrapping,
      marksField,
      bpField,
      ...languageExtension(language),
      // explicit tab stop: keeps read-only code (not contenteditable) keyboard-scrollable too
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel, tabindex: '0' }),
      EditorState.readOnly.of(Boolean(readOnly)),
      EditorView.editable.of(!readOnly),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) cbs.current.onChange?.(u.state.doc.toString());
        if (u.selectionSet || u.docChanged) {
          cbs.current.onCursorLine?.(u.state.doc.lineAt(u.state.selection.main.head).number);
        }
      }),
    ];
    if (onToggleBreakpoint) {
      extensions.unshift(
        gutter({
          class: 'cm-bp-gutter',
          markers: (v) => v.state.field(bpField),
          initialSpacer: () => bpMarker,
          domEventHandlers: {
            mousedown(v, line) {
              cbs.current.onToggleBreakpoint?.(v.state.doc.lineAt(line.from).number);
              return true;
            },
          },
        })
      );
    }
    const v = new EditorView({ parent: host.current, state: EditorState.create({ doc: value, extensions }) });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // Editor is rebuilt only when structural options change; value syncs below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, readOnly, ariaLabel, Boolean(onToggleBreakpoint)]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const cur = v.state.doc.toString();
    if (cur !== value) v.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of(marks ?? {}) });
    const exec = marks?.reveal ?? marks?.exec;
    const v = view.current;
    if (v && exec && exec <= v.state.doc.lines) {
      v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(exec).from, { y: 'nearest' }) });
    }
  }, [marks?.reveal, marks?.exec, marks?.linked?.join(','), marks?.errors?.join(',')]);

  useEffect(() => {
    view.current?.dispatch({ effects: setBreakpoints.of(breakpoints ?? []) });
  }, [breakpoints?.join(',')]);

  return <div ref={host} className="code" data-testid={testId} />;
}
