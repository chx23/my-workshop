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
const VALID_ORIGINS = new Set<CompletionOrigin>(['user', 'demo']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

  if (typeof input.updatedAt !== 'string' || input.updatedAt.trim().length === 0) {
    return { ok: false, error: 'updatedAt 必须为非空 ISO 时间字符串。' };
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

  const activeLessons = {} as Record<WorkbenchKind, string>;
  for (const stage of VALID_STAGES) {
    const lessonId = input.activeLessons[stage];
    if (typeof lessonId !== 'string') {
      return { ok: false, error: `activeLessons.${stage} 必须为字符串。` };
    }
    const meta = LESSON_BY_ID[lessonId];
    if (!meta || meta.stage !== stage) {
      return { ok: false, error: `activeLessons.${stage} 包含非法或跨阶段关卡 ID：${lessonId}。` };
    }
    activeLessons[stage] = lessonId;
  }

  if (!isPlainObject(input.completions)) {
    return { ok: false, error: 'completions 必须为对象映射。' };
  }

  const completions: Record<string, CompletionRecord> = {};
  for (const [key, rawRecord] of Object.entries(input.completions)) {
    const meta = LESSON_BY_ID[key];
    if (!meta) {
      return { ok: false, error: `completions 包含未知关卡 ID：${key}。` };
    }
    if (!isPlainObject(rawRecord)) {
      return { ok: false, error: `completions["${key}"] 必须是对象。` };
    }
    if (rawRecord.lessonId !== key) {
      return { ok: false, error: `completions["${key}"].lessonId 与键名不一致。` };
    }
    if (typeof rawRecord.completedAt !== 'string' || rawRecord.completedAt.trim().length === 0) {
      return { ok: false, error: `completions["${key}"].completedAt 必须为非空字符串。` };
    }
    if (typeof rawRecord.origin !== 'string' || !VALID_ORIGINS.has(rawRecord.origin as CompletionOrigin)) {
      return { ok: false, error: `completions["${key}"].origin 必须为 "user" 或 "demo"。` };
    }
    if (
      typeof rawRecord.hintsUsed !== 'number' ||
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

  if (!isPlainObject(input.drafts)) {
    return { ok: false, error: 'drafts 必须为普通 JSON 对象。' };
  }

  if (!isPlainObject(input.customLibraries)) {
    return { ok: false, error: 'customLibraries 必须为普通 JSON 对象。' };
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
      drafts: { ...input.drafts },
      customLibraries: { ...input.customLibraries },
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
