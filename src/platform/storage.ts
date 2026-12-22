import { LESSON_BY_ID, isWorldId } from './catalog.ts';
import type {
  CompletionOrigin,
  CompletionRecord,
  QualityMode,
  UnifiedWorkspace,
  UnlockMode,
  WorldId,
} from './contracts.ts';

export const STORAGE_KEY = 'cs-workshop:workspace:v2';
export const LEGACY_STORAGE_KEY = 'cs-workshop:workspace:v1';

const VALID_UNLOCK_MODES = new Set<UnlockMode>(['guided', 'demo']);
const VALID_QUALITY = new Set<QualityMode>(['auto', 'high', 'low']);
const VALID_ORIGINS = new Set<CompletionOrigin>(['user', 'auto', 'demo']);
const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const MAX_JSON_DEPTH = 32;
/** v1 stage keys → v3 world ids (lesson ids are unchanged). */
const LEGACY_STAGE_TO_WORLD: Readonly<Record<string, WorldId>> = {
  logic: 'logic',
  risc: 'cpu',
  compiler: 'compiler',
  neural: 'ai',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  return !Number.isNaN(Date.parse(trimmed));
}

function cloneJsonValue(
  value: unknown,
  path: string,
  depth: number,
  seen: WeakSet<object>
): ValidationResult<unknown> {
  if (depth > MAX_JSON_DEPTH) {
    return { ok: false, error: `${path} 嵌套层级过深（超过 ${MAX_JSON_DEPTH} 层）。` };
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { ok: false, error: `${path} 包含非法非有限数值（NaN/Infinity）。` };
    }
    return { ok: true, value };
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return { ok: false, error: `${path} 包含循环引用。` };
    }
    seen.add(value);
    const cloned: unknown[] = [];
    for (let i = 0; i < value.length; i += 1) {
      const item = value[i];
      if (item === undefined) {
        cloned.push(null);
        continue;
      }
      const res = cloneJsonValue(item, `${path}[${i}]`, depth + 1, seen);
      if (!res.ok) {
        seen.delete(value);
        return res;
      }
      cloned.push(res.value);
    }
    seen.delete(value);
    return { ok: true, value: cloned };
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) {
      return { ok: false, error: `${path} 包含循环引用。` };
    }
    seen.add(value);
    const cloned: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        seen.delete(value);
        return { ok: false, error: `${path} 包含非法保留键名：${key}。` };
      }
      const prop = value[key];
      if (prop === undefined) {
        continue;
      }
      const res = cloneJsonValue(prop, `${path}.${key}`, depth + 1, seen);
      if (!res.ok) {
        seen.delete(value);
        return res;
      }
      cloned[key] = res.value;
    }
    seen.delete(value);
    return { ok: true, value: cloned };
  }
  return { ok: false, error: `${path} 包含无法序列化的非法类型（${typeof value}）。` };
}

function validateJsonRecord(
  input: unknown,
  fieldName: string
): ValidationResult<Record<string, unknown>> {
  if (!isPlainObject(input)) {
    return { ok: false, error: `${fieldName} 必须为普通 JSON 对象。` };
  }
  const seen = new WeakSet<object>();
  seen.add(input);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { ok: false, error: `${fieldName} 包含非法保留键名：${key}。` };
    }
    const raw = input[key];
    if (raw === undefined) {
      continue;
    }
    const cloned = cloneJsonValue(raw, `${fieldName}["${key}"]`, 1, seen);
    if (!cloned.ok) {
      return cloned;
    }
    out[key] = cloned.value;
  }
  return { ok: true, value: out };
}

export function createDefaultWorkspace(nowIso = new Date().toISOString()): UnifiedWorkspace {
  return {
    version: 2,
    updatedAt: nowIso,
    unlockMode: 'guided',
    quality: 'auto',
    introsSeen: {},
    activeLessons: {},
    completions: {},
    drafts: {},
  };
}

/** Clears learning progress; keeps unlock mode and quality preferences. */
export function resetWorkspaceProgress(
  current: UnifiedWorkspace,
  nowIso = new Date().toISOString()
): UnifiedWorkspace {
  return { ...createDefaultWorkspace(nowIso), unlockMode: current.unlockMode, quality: current.quality };
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

function validateCompletions(input: unknown): ValidationResult<Record<string, CompletionRecord>> {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'completions 必须是对象。' };
  }
  const completions: Record<string, CompletionRecord> = {};
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { ok: false, error: `completions 含有保留键名 ${key}。` };
    }
    if (!hasOwn(LESSON_BY_ID, key)) {
      return { ok: false, error: `completions 含有未知关卡 ${key}。` };
    }
    const raw = input[key];
    if (!isPlainObject(raw)) {
      return { ok: false, error: `completions["${key}"] 必须是对象。` };
    }
    if (raw.lessonId !== key) {
      return { ok: false, error: `completions["${key}"].lessonId 与键名不一致。` };
    }
    if (!isValidIsoTimestamp(raw.completedAt)) {
      return { ok: false, error: `completions["${key}"].completedAt 不是合法时间。` };
    }
    if (typeof raw.origin !== 'string' || !VALID_ORIGINS.has(raw.origin as CompletionOrigin)) {
      return { ok: false, error: `completions["${key}"].origin 只能是 user、auto 或 demo。` };
    }
    if (typeof raw.hintsUsed !== 'number' || !Number.isInteger(raw.hintsUsed) || raw.hintsUsed < 0) {
      return { ok: false, error: `completions["${key}"].hintsUsed 必须是非负整数。` };
    }
    if (raw.stars !== undefined && (typeof raw.stars !== 'number' || !Number.isInteger(raw.stars) || raw.stars < 0 || raw.stars > 3)) {
      return { ok: false, error: `completions["${key}"].stars 必须是 0–3 的整数。` };
    }
    for (const opt of ['proofHash', 'summary'] as const) {
      if (raw[opt] !== undefined && typeof raw[opt] !== 'string') {
        return { ok: false, error: `completions["${key}"].${opt} 必须是字符串。` };
      }
    }
    completions[key] = {
      lessonId: key,
      completedAt: raw.completedAt,
      origin: raw.origin as CompletionOrigin,
      hintsUsed: raw.hintsUsed,
      ...(raw.stars !== undefined ? { stars: raw.stars as number } : {}),
      ...(raw.proofHash !== undefined ? { proofHash: raw.proofHash as string } : {}),
      ...(raw.summary !== undefined ? { summary: raw.summary as string } : {}),
    };
  }
  return { ok: true, value: completions };
}

function validateActiveLessons(input: unknown, legacy: boolean): ValidationResult<Partial<Record<WorldId, string>>> {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'activeLessons 必须是对象。' };
  }
  const out: Partial<Record<WorldId, string>> = {};
  for (const key of Object.keys(input)) {
    const world = legacy ? LEGACY_STAGE_TO_WORLD[key] : isWorldId(key) ? key : undefined;
    if (!world) {
      return { ok: false, error: `activeLessons 含有未知世界 ${key}。` };
    }
    const lessonId = input[key];
    if (typeof lessonId !== 'string' || !hasOwn(LESSON_BY_ID, lessonId) || LESSON_BY_ID[lessonId].world !== world) {
      return { ok: false, error: `activeLessons.${key} 不是该世界的关卡：${String(lessonId)}。` };
    }
    out[world] = lessonId;
  }
  return { ok: true, value: out };
}

/**
 * v1 said inside a draft whether a demonstration wrote it; since v2 a key beside it says so. Version 6
 * copied such drafts without the key, so saves of v2 are looked through as well.
 */
function markDemos(drafts: Record<string, unknown>): Record<string, unknown> {
  const out = { ...drafts };
  for (const [key, value] of Object.entries(drafts)) {
    if (!key.startsWith('v3:') || !isPlainObject(value)) continue;
    const { solvedBy, loadedFromDemo } = value;
    if (solvedBy === 'demo' || solvedBy === 'auto' || (solvedBy !== 'user' && loadedFromDemo === true)) out[`auto:${key}`] = true;
  }
  return out;
}

/** Upgrades a v1 (four-workbench) save to v2. Completions and drafts carry over unchanged. */
export function migrateV1Workspace(input: Record<string, unknown>): ValidationResult<UnifiedWorkspace> {
  if (!isValidIsoTimestamp(input.updatedAt)) {
    return { ok: false, error: '旧存档 updatedAt 不是合法时间。' };
  }
  const unlockMode = input.unlockMode;
  if (typeof unlockMode !== 'string' || !VALID_UNLOCK_MODES.has(unlockMode as UnlockMode)) {
    return { ok: false, error: `旧存档解锁模式无效：${String(unlockMode)}。` };
  }
  const active = validateActiveLessons(input.activeLessons ?? {}, true);
  if (!active.ok) return active;
  const completions = validateCompletions(input.completions ?? {});
  if (!completions.ok) return completions;
  const drafts = validateJsonRecord(input.drafts ?? {}, 'drafts');
  if (!drafts.ok) return drafts;
  // v1 keyed drafts by workbench ("risc:R02"); v3 levels read "v3:<lessonId>". Copy them across and
  // let each level's own draft parser decide whether the old payload is still usable.
  const migratedDrafts: Record<string, unknown> = { ...drafts.value };
  for (const [key, value] of Object.entries(drafts.value)) {
    const m = /^(?:logic|risc|compiler|neural):([A-Za-z0-9-]+)$/.exec(key);
    if (!m || !hasOwn(LESSON_BY_ID, m[1]) || `v3:${m[1]}` in migratedDrafts) continue;
    migratedDrafts[`v3:${m[1]}`] = value;
  }
  return {
    ok: true,
    value: {
      version: 2,
      updatedAt: input.updatedAt,
      unlockMode: unlockMode as UnlockMode,
      quality: 'auto',
      introsSeen: {},
      activeLessons: active.value,
      completions: completions.value,
      drafts: markDemos(migratedDrafts),
    },
  };
}

export function validateWorkspace(input: unknown): ValidationResult<UnifiedWorkspace> {
  if (!isPlainObject(input)) {
    return { ok: false, error: '存档必须是 JSON 对象。' };
  }
  if (input.version === 1) {
    return migrateV1Workspace(input);
  }
  if (input.version !== 2) {
    return { ok: false, error: `不支持的存档版本 ${String(input.version)}。` };
  }
  if (!isValidIsoTimestamp(input.updatedAt)) {
    return { ok: false, error: 'updatedAt 不是合法时间。' };
  }
  if (typeof input.unlockMode !== 'string' || !VALID_UNLOCK_MODES.has(input.unlockMode as UnlockMode)) {
    return { ok: false, error: `解锁模式无效：${String(input.unlockMode)}。` };
  }
  if (typeof input.quality !== 'string' || !VALID_QUALITY.has(input.quality as QualityMode)) {
    return { ok: false, error: `画质设置无效：${String(input.quality)}。` };
  }
  if (!isPlainObject(input.introsSeen)) {
    return { ok: false, error: 'introsSeen 必须是对象。' };
  }
  const introsSeen: Record<string, true> = {};
  for (const key of Object.keys(input.introsSeen)) {
    if (!hasOwn(LESSON_BY_ID, key) || input.introsSeen[key] !== true) {
      return { ok: false, error: `introsSeen 含有无效条目 ${key}。` };
    }
    introsSeen[key] = true;
  }
  const active = validateActiveLessons(input.activeLessons, false);
  if (!active.ok) return active;
  const completions = validateCompletions(input.completions);
  if (!completions.ok) return completions;
  const drafts = validateJsonRecord(input.drafts, 'drafts');
  if (!drafts.ok) return drafts;
  return {
    ok: true,
    value: {
      version: 2,
      updatedAt: input.updatedAt,
      unlockMode: input.unlockMode as UnlockMode,
      quality: input.quality as QualityMode,
      introsSeen,
      activeLessons: active.value,
      completions: completions.value,
      drafts: markDemos(drafts.value),
    },
  };
}

export function exportWorkspaceJson(workspace: UnifiedWorkspace): string {
  return JSON.stringify(workspace, null, 2);
}

export function importWorkspaceJson(jsonText: string): ValidationResult<UnifiedWorkspace> {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    return { ok: false, error: '导入内容为空。' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `JSON 语法解析失败：${msg}` };
  }
  return validateWorkspace(parsed);
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadWorkspace(storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()): UnifiedWorkspace {
  if (!storage) {
    return createDefaultWorkspace();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) {
      return createDefaultWorkspace();
    }
    const result = importWorkspaceJson(raw);
    return result.ok ? result.value : createDefaultWorkspace();
  } catch {
    return createDefaultWorkspace();
  }
}

export function saveWorkspace(
  workspace: UnifiedWorkspace,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage()
): boolean {
  if (!storage) {
    return false;
  }
  const checked = validateWorkspace(workspace);
  if (!checked.ok) {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, exportWorkspaceJson(checked.value));
    return true;
  } catch {
    return false;
  }
}
