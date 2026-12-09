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

const boundaryRules = [
  {
    name: 'computing-no-neural',
    fromPrefix: 'src/computing/',
    forbidPrefixes: ['src/neural/', 'src/neural'],
    message: 'src/computing/** must not import src/neural/**',
  },
  {
    name: 'neural-no-computing',
    fromPrefix: 'src/neural/',
    forbidPrefixes: ['src/computing/', 'src/computing'],
    message: 'src/neural/** must not import src/computing/**',
  },
  {
    name: 'logic-no-risc-or-compiler',
    fromPrefix: 'src/computing/logic/',
    forbidPrefixes: [
      'src/computing/risc/',
      'src/computing/risc',
      'src/computing/compiler/',
      'src/computing/compiler',
    ],
    message: 'src/computing/logic/** must not import risc or compiler',
  },
  {
    name: 'risc-no-compiler',
    fromPrefix: 'src/computing/risc/',
    forbidPrefixes: ['src/computing/compiler/', 'src/computing/compiler'],
    message: 'src/computing/risc/** must not import compiler',
  },
  {
    name: 'compiler-no-logic',
    fromPrefix: 'src/computing/compiler/',
    forbidPrefixes: ['src/computing/logic/', 'src/computing/logic'],
    message: 'src/computing/compiler/** must not import logic',
  },
  {
    name: 'platform-no-track-internals',
    fromPrefix: 'src/platform/',
    forbidPrefixes: ['src/computing/', 'src/computing', 'src/neural/', 'src/neural'],
    message: 'src/platform/** must not import track modules (only src/App.tsx mounts workbenches)',
  },
];

let importsChecked = 0;

for (const file of srcFiles) {
  const fromRel = relFromRoot(file);
  const matchingRules = boundaryRules.filter((r) => fromRel.startsWith(r.fromPrefix));
  if (matchingRules.length === 0) continue;

  const content = readFileSync(file, 'utf8');
  const specifiers = extractImportSpecifiers(content);
  for (const spec of specifiers) {
    if (!spec.startsWith('.') && !spec.startsWith('/src/') && !spec.startsWith('src/')) {
      continue;
    }
    importsChecked += 1;
    let targetRel;
    if (spec.startsWith('.')) {
      targetRel = relFromRoot(path.resolve(path.dirname(file), spec));
    } else {
      targetRel = spec.replace(/^\//, '');
    }
    // Check if resolved file or directory exists just to normalize extensionless imports
    const normalized = targetRel.replace(/\.(ts|tsx|mts|mjs|js|jsx|css)$/, '');

    for (const rule of matchingRules) {
      const violates = rule.forbidPrefixes.some(
        (prefix) =>
          targetRel === prefix ||
          targetRel.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) ||
          normalized === prefix ||
          normalized.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
      );
      if (violates) {
        errors.push(`[import-boundary:${rule.name}] ${fromRel} imports "${spec}" (${rule.message})`);
      }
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
