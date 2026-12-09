import { DEFAULT_ACTIVE_LESSONS, LESSON_BY_ID } from './catalog.ts';
import type {
  ActiveView,
  CompletionOrigin,
  CompletionRecord,
  ThemeMode,
  UnifiedWorkspace,
  UnlockMode,
  WorkbenchKind,
} from './contracts.ts';

export const STORAGE_KEY = 'cs-workshop:workspace:v1';

const VALID_THEMES = new Set<ThemeMode>(['light', 'dark']);
const VALID_UNLOCK_MODES = new Set<UnlockMode>(['guided', 'demo']);
const VALID_VIEWS = new Set<ActiveView>(['home', 'logic', 'risc', 'compiler', 'neural']);
const VALID_STAGES: readonly WorkbenchKind[] = ['logic', 'risc', 'compiler', 'neural'];
const VALID_STAGE_SET = new Set<string>(VALID_STAGES);
const VALID_ORIGINS = new Set<CompletionOrigin>(['user', 'auto', 'demo']);
const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const MAX_JSON_DEPTH = 32;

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
    version: 1,
    updatedAt: nowIso,
    theme: 'light',
    unlockMode: 'guided',
    activeView: 'home',
    activeLessons: { ...DEFAULT_ACTIVE_LESSONS },
    completions: {},
    drafts: {},
    customLibraries: {},
  };
}

/**
 * Resets all learning progress (completions, drafts, customLibraries, activeLessons)
 * while preserving the user's theme preference, unlock mode, and active view.
 */
export function resetWorkspaceProgress(
  current: UnifiedWorkspace,
  nowIso = new Date().toISOString()
): UnifiedWorkspace {
  return {
    version: 1,
    updatedAt: nowIso,
    theme: current.theme,
    unlockMode: current.unlockMode,
    activeView: current.activeView,
    activeLessons: { ...DEFAULT_ACTIVE_LESSONS },
    completions: {},
    drafts: {},
    customLibraries: {},
  };
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export function validateWorkspace(input: unknown): ValidationResult<UnifiedWorkspace> {
  if (!isPlainObject(input)) {
    return { ok: false, error: '存档根节点必须是 JSON 对象。' };
  }

  if (input.version !== 1) {
    return { ok: false, error: `不支持的存档版本：${String(input.version)}（仅支持 version: 1）。` };
  }

  if (!isValidIsoTimestamp(input.updatedAt)) {
    return { ok: false, error: 'updatedAt 必须为合法的非空 ISO 时间字符串。' };
  }

  if (typeof input.theme !== 'string' || !VALID_THEMES.has(input.theme as ThemeMode)) {
    return { ok: false, error: `无效的主题配置：${String(input.theme)}。` };
  }

  if (typeof input.unlockMode !== 'string' || !VALID_UNLOCK_MODES.has(input.unlockMode as UnlockMode)) {
    return { ok: false, error: `无效的解锁模式：${String(input.unlockMode)}。` };
  }

  if (typeof input.activeView !== 'string' || !VALID_VIEWS.has(input.activeView as ActiveView)) {
    return { ok: false, error: `无效的当前视图：${String(input.activeView)}。` };
  }

  if (!isPlainObject(input.activeLessons)) {
    return { ok: false, error: 'activeLessons 必须是包含四个阶段 ID 的对象。' };
  }

  for (const key of Object.keys(input.activeLessons)) {
    if (!VALID_STAGE_SET.has(key)) {
      return { ok: false, error: `activeLessons 包含未知阶段键名：${key}。` };
    }
  }

  const activeLessons = {} as Record<WorkbenchKind, string>;
  for (const stage of VALID_STAGES) {
    const lessonId = input.activeLessons[stage];
    if (typeof lessonId !== 'string') {
      return { ok: false, error: `activeLessons.${stage} 必须为字符串。` };
    }
    const meta = hasOwn(LESSON_BY_ID, lessonId) ? LESSON_BY_ID[lessonId] : undefined;
    if (!meta || meta.stage !== stage) {
      return { ok: false, error: `activeLessons.${stage} 包含非法或跨阶段关卡 ID：${lessonId}。` };
    }
    activeLessons[stage] = lessonId;
  }

  if (!isPlainObject(input.completions)) {
    return { ok: false, error: 'completions 必须为对象映射。' };
  }

  const completions: Record<string, CompletionRecord> = {};
  for (const key of Object.keys(input.completions)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { ok: false, error: `completions 包含非法保留键名：${key}。` };
    }
    const meta = hasOwn(LESSON_BY_ID, key) ? LESSON_BY_ID[key] : undefined;
    if (!meta) {
      return { ok: false, error: `completions 包含未知关卡 ID：${key}。` };
    }
    const rawRecord = input.completions[key];
    if (!isPlainObject(rawRecord)) {
      return { ok: false, error: `completions["${key}"] 必须是对象。` };
    }
    if (rawRecord.lessonId !== key) {
      return { ok: false, error: `completions["${key}"].lessonId 与键名不一致。` };
    }
    if (!isValidIsoTimestamp(rawRecord.completedAt)) {
      return { ok: false, error: `completions["${key}"].completedAt 必须为合法非空时间字符串。` };
    }
    if (typeof rawRecord.origin !== 'string' || !VALID_ORIGINS.has(rawRecord.origin as CompletionOrigin)) {
      return { ok: false, error: `completions["${key}"].origin 必须为 "user"、"auto" 或 "demo"。` };
    }
    if (
      typeof rawRecord.hintsUsed !== 'number' ||
      !Number.isFinite(rawRecord.hintsUsed) ||
      !Number.isInteger(rawRecord.hintsUsed) ||
      rawRecord.hintsUsed < 0
    ) {
      return { ok: false, error: `completions["${key}"].hintsUsed 必须为非负整数。` };
    }
    if (rawRecord.proofHash !== undefined && typeof rawRecord.proofHash !== 'string') {
      return { ok: false, error: `completions["${key}"].proofHash 必须为字符串。` };
    }
    if (rawRecord.summary !== undefined && typeof rawRecord.summary !== 'string') {
      return { ok: false, error: `completions["${key}"].summary 必须为字符串。` };
    }

    completions[key] = {
      lessonId: key,
      completedAt: rawRecord.completedAt,
      origin: rawRecord.origin as CompletionOrigin,
      hintsUsed: rawRecord.hintsUsed,
      ...(rawRecord.proofHash !== undefined ? { proofHash: rawRecord.proofHash } : {}),
      ...(rawRecord.summary !== undefined ? { summary: rawRecord.summary } : {}),
    };
  }

  const draftsResult = validateJsonRecord(input.drafts, 'drafts');
  if (!draftsResult.ok) {
    return draftsResult;
  }

  const librariesResult = validateJsonRecord(input.customLibraries, 'customLibraries');
  if (!librariesResult.ok) {
    return librariesResult;
  }

  return {
    ok: true,
    value: {
      version: 1,
      updatedAt: input.updatedAt,
      theme: input.theme as ThemeMode,
      unlockMode: input.unlockMode as UnlockMode,
      activeView: input.activeView as ActiveView,
      activeLessons,
      completions,
      drafts: draftsResult.value,
      customLibraries: librariesResult.value,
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
    const raw = storage.getItem(STORAGE_KEY);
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
