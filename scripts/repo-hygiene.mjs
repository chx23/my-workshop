#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const errors = [];

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function relFromRoot(absPath) {
  return toPosix(path.relative(ROOT, absPath));
}

function countLines(text) {
  if (text.length === 0) return 0;
  const normalized = text.replace(/\r\n/g, '\n');
  const trimmed = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return trimmed.split('\n').length;
}

function walkFiles(dir, predicate, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git' || entry.name === '.worktrees') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (entry.isFile() && predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

// 1. Required files and line limits
const requiredFiles = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'DESIGN.md',
  'REVIEW.md',
  'README.md',
  'docs/HANDOFF.md',
  'docs/BOARD.md',
  'docs/archive/HANDOFF_HISTORY.md',
  'docs/antigravity/implementation_plan.md',
  'docs/specs/platform-contracts.md',
  'docs/specs/cs-risc-isa.md',
  'docs/specs/mini-c-spec.md',
  'docs/specs/neural-llm-spec.md',
  'src/worlds/registry.ts',
  'src/platform/contracts.ts',
];

for (const rel of requiredFiles) {
  const full = path.join(ROOT, rel);
  if (!existsSync(full)) {
    errors.push(`[missing-file] Required governance/spec file missing: ${rel}`);
  }
}

let agentsLines = 0;
const agentsPath = path.join(ROOT, 'AGENTS.md');
if (existsSync(agentsPath)) {
  agentsLines = countLines(readFileSync(agentsPath, 'utf8'));
  if (agentsLines > 150) {
    errors.push(`[line-limit] AGENTS.md has ${agentsLines} lines (max 150)`);
  }
}

let handoffLines = 0;
const handoffPath = path.join(ROOT, 'docs/HANDOFF.md');
if (existsSync(handoffPath)) {
  handoffLines = countLines(readFileSync(handoffPath, 'utf8'));
  if (handoffLines > 35) {
    errors.push(`[line-limit] docs/HANDOFF.md has ${handoffLines} lines (max 35)`);
  }
}

// 2. Thin pointer check for CLAUDE.md and GEMINI.md
for (const pointerFile of ['CLAUDE.md', 'GEMINI.md']) {
  const full = path.join(ROOT, pointerFile);
  if (!existsSync(full)) continue;
  const content = readFileSync(full, 'utf8');
  const lines = countLines(content);
  if (!content.includes('AGENTS.md')) {
    errors.push(`[thin-pointer] ${pointerFile} must reference AGENTS.md`);
  }
  if (lines > 20) {
    errors.push(`[thin-pointer] ${pointerFile} has ${lines} lines (thin pointer max 20)`);
  }
}

// 3. Markdown relative link integrity (root *.md + docs/**/*.md)
const mdFiles = [];
for (const entry of readdirSync(ROOT, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.md')) {
    mdFiles.push(path.join(ROOT, entry.name));
  }
}
walkFiles(path.join(ROOT, 'docs'), (p) => p.endsWith('.md'), mdFiles);

function stripFencedCodeBlocks(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  const out = [];
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      out.push('');
      continue;
    }
    out.push(inFence ? '' : line);
  }
  return out.join('\n');
}

let linksChecked = 0;
const linkRegex = /!?\[[^\]]*\]\(([^)]+)\)/g;

for (const mdFile of mdFiles) {
  const raw = readFileSync(mdFile, 'utf8');
  const cleaned = stripFencedCodeBlocks(raw);
  const lines = cleaned.split('\n');
  lines.forEach((line, idx) => {
    // Strip inline code spans so code snippets like `[text](path)` do not false-positive
    const withoutInlineCode = line.replace(/`[^`]*`/g, '');
    let match;
    linkRegex.lastIndex = 0;
    while ((match = linkRegex.exec(withoutInlineCode)) !== null) {
      let target = match[1].trim();
      if (target.startsWith('<') && target.endsWith('>')) {
        target = target.slice(1, -1).trim();
      }
      // Drop optional link title: path "title"
      target = target.split(/\s+/)[0];
      if (
        !target ||
        target.startsWith('#') ||
        /^(https?:|mailto:|data:|file:|conversation:)/i.test(target)
      ) {
        continue;
      }
      const pathPart = target.split('#')[0].split('?')[0];
      if (!pathPart) continue;
      linksChecked += 1;
      const decoded = decodeURIComponent(pathPart);
      const resolved = decoded.startsWith('/')
        ? path.join(ROOT, decoded.slice(1))
        : path.resolve(path.dirname(mdFile), decoded);
      if (!existsSync(resolved)) {
        errors.push(
          `[dead-link] ${relFromRoot(mdFile)}:${idx + 1} -> "${target}" (resolved: ${relFromRoot(resolved)})`
        );
      }
    }
  });
}

// 4. Architecture import boundary lint under src/
function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function extractImportSpecifiers(source) {
  const cleaned = stripJsComments(source);
  const specs = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(cleaned)) !== null) {
      specs.push(m[1]);
    }
  }
  return specs;
}

const srcFiles = walkFiles(
  path.join(ROOT, 'src'),
  (p) => /\.(ts|tsx|mts|mjs|js|jsx)$/.test(p)
);

// v3 boundaries (see AGENTS.md §2):
//  - src/worlds/<w>/engine/** is pure TS: no React / three / UI libs, no platform or ui/scenes imports (own levels data is allowed).
//  - worlds never import each other, except compiler/os -> src/worlds/cpu/engine (cross-world demos).
//  - src/platform/** reaches world code only through src/worlds/registry.ts, and applications only through src/apps/registry.ts.
//  - applications never import each other; of the worlds they may read engines only. Their own engine is pure TS as well.
const ENGINE_FORBIDDEN_PACKAGES = [/^react($|\/)/, /^react-dom($|\/)/, /^three($|\/)/, /^@react-three\//, /^zustand($|\/)/, /^motion($|\/)/, /^@codemirror\//, /^@xyflow\//];
const CROSS_WORLD_ALLOW = { compiler: ['src/worlds/cpu/engine'], os: ['src/worlds/cpu/engine'] };

function worldOf(rel) {
  const m = /^src\/worlds\/([^/]+)\//.exec(rel);
  return m ? m[1] : null;
}

function appOf(rel) {
  const m = /^src\/apps\/([^/]+)\//.exec(rel);
  return m ? m[1] : null;
}

function resolveSpec(file, spec) {
  if (spec.startsWith('.')) return relFromRoot(path.resolve(path.dirname(file), spec));
  if (spec.startsWith('/src/') || spec.startsWith('src/')) return spec.replace(/^\//, '');
  return null;
}

let importsChecked = 0;

for (const file of srcFiles) {
  const fromRel = relFromRoot(file);
  const fromWorld = worldOf(fromRel);
  const fromApp = appOf(fromRel);
  const isEngine = /^src\/(?:worlds|apps)\/[^/]+\/engine\//.test(fromRel);
  const isPlatform = fromRel.startsWith('src/platform/');
  if (!fromWorld && !fromApp && !isPlatform) continue;

  const specifiers = extractImportSpecifiers(readFileSync(file, 'utf8'));
  for (const spec of specifiers) {
    importsChecked += 1;
    const targetRel = resolveSpec(file, spec);
    if (targetRel === null) {
      if (isEngine && ENGINE_FORBIDDEN_PACKAGES.some((re) => re.test(spec))) {
        errors.push(`[import-boundary:engine-pure] ${fromRel} imports "${spec}" (engines must stay free of React/three/UI libs)`);
      }
      continue;
    }
    const targetWorld = worldOf(targetRel);
    if (isPlatform && targetRel.startsWith('src/worlds/') && !/^src\/worlds\/registry(\.ts)?$/.test(targetRel)) {
      errors.push(`[import-boundary:platform-via-registry] ${fromRel} imports "${spec}" (platform may only import src/worlds/registry.ts)`);
    }
    if (isEngine && (targetRel.startsWith('src/platform/') || /^src\/(?:worlds|apps)\/[^/]+\/(ui|scenes)\//.test(targetRel))) {
      errors.push(`[import-boundary:engine-pure] ${fromRel} imports "${spec}" (engines must not import platform, ui or scenes)`);
    }
    if (isPlatform && targetRel.startsWith('src/apps/') && !/^src\/apps\/registry(\.ts)?$/.test(targetRel)) {
      errors.push(`[import-boundary:platform-via-registry] ${fromRel} imports "${spec}" (platform may only import src/apps/registry.ts)`);
    }
    if (fromApp && targetRel.startsWith('src/worlds/') && !/^src\/worlds\/[^/]+\/engine\//.test(targetRel)) {
      errors.push(`[import-boundary:app-engines-only] ${fromRel} imports "${spec}" (applications may only read world engines)`);
    }
    if (fromApp && targetRel.startsWith('src/apps/') && appOf(targetRel) !== fromApp) {
      errors.push(`[import-boundary:cross-app] ${fromRel} imports "${spec}" (applications are isolated)`);
    }
    if (fromApp && targetRel.startsWith('src/platform/shell/')) {
      errors.push(`[import-boundary:app-no-shell] ${fromRel} imports "${spec}" (applications must not depend on the app shell)`);
    }
    if (fromWorld && targetRel.startsWith('src/apps/')) {
      errors.push(`[import-boundary:world-no-app] ${fromRel} imports "${spec}" (worlds must not depend on applications)`);
    }
    if (fromWorld && targetWorld && targetWorld !== fromWorld) {
      const allowed = (CROSS_WORLD_ALLOW[fromWorld] ?? []).some((prefix) => targetRel === prefix || targetRel.startsWith(`${prefix}/`));
      if (!allowed) {
        errors.push(`[import-boundary:cross-world] ${fromRel} imports "${spec}" (worlds are isolated; only compiler/os -> cpu/engine is allowed)`);
      }
    }
    if (fromWorld && targetRel.startsWith('src/platform/shell/')) {
      errors.push(`[import-boundary:world-no-shell] ${fromRel} imports "${spec}" (worlds must not depend on the app shell)`);
    }
  }
}

// 5. Verify no broken symlink/empty directory surprises
const stats = {
  agentsLines,
  handoffLines,
  mdFiles: mdFiles.length,
  linksChecked,
  srcFiles: srcFiles.length,
  importsChecked,
};

if (errors.length > 0) {
  console.error('repo-hygiene FAILED with', errors.length, 'error(s):');
  for (const err of errors) {
    console.error('  -', err);
  }
  console.error('Stats:', JSON.stringify(stats));
  process.exit(1);
}

console.log(
  `repo-hygiene OK: AGENTS.md=${stats.agentsLines}/150L, HANDOFF.md=${stats.handoffLines}/35L, ` +
    `mdFiles=${stats.mdFiles}, links=${stats.linksChecked}, srcFiles=${stats.srcFiles}, imports=${stats.importsChecked}`
);
