import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CircuitBoard,
  Cpu,
  Download,
  FileCode2,
  Home,
  Lock,
  Moon,
  RotateCcw,
  Sun,
  Unlock,
  Upload,
} from 'lucide-react';
import type { ActiveView, ThemeMode, UnlockMode } from '../contracts.ts';

export interface TopBarProps {
  readonly activeView: ActiveView;
  readonly theme: ThemeMode;
  readonly unlockMode: UnlockMode;
  readonly completedCount: number;
  readonly totalLessonCount: number;
  readonly onSelectView: (view: ActiveView) => void;
  readonly onToggleTheme: () => void;
  readonly onToggleUnlockMode: () => void;
  readonly onExportJson: () => void;
  readonly onImportJsonText: (jsonText: string) => void;
  readonly onResetProgress: () => void;
}

export function TopBar({
  activeView,
  theme,
  unlockMode,
  completedCount,
  totalLessonCount,
  onSelectView,
  onToggleTheme,
  onToggleUnlockMode,
  onExportJson,
  onImportJsonText,
  onResetProgress,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  useEffect(() => {
    if (!resetModalOpen) return;
    cancelBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setResetModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [resetModalOpen]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleConfirmReset = () => {
    setResetModalOpen(false);
    onResetProgress();
  };

  return (
    <>
      <header className="cw-topbar">
        <button
          type="button"
          className="cw-brand"
          onClick={() => onSelectView('home')}
          aria-label="返回 CS Workshop 首页"
        >
          <span className="cw-brand-mark" aria-hidden="true">
            CS
          </span>
          <span className="cw-brand-name">CS Workshop</span>
          <span
            className="cw-badge cw-mono cw-topbar-progress"
            data-testid="topbar-progress-badge"
            title={`总完成进度 ${completedCount}/${totalLessonCount}`}
          >
            {completedCount}/{totalLessonCount}
          </span>
        </button>

        <nav className="cw-nav cw-nav-rail" aria-label="主线与阶段导航">
          <button
            type="button"
            className="cw-nav-tab"
            data-active={activeView === 'home'}
            data-track="home"
            aria-current={activeView === 'home' ? 'page' : undefined}
            onClick={() => onSelectView('home')}
          >
            <Home size={14} aria-hidden="true" />
            <span>总览</span>
          </button>
          <button
            type="button"
            className="cw-nav-tab"
            data-active={activeView === 'logic'}
            data-track="computing"
            aria-current={activeView === 'logic' ? 'page' : undefined}
            onClick={() => onSelectView('logic')}
          >
            <CircuitBoard size={14} aria-hidden="true" />
            <span>门级电路</span>
          </button>
          <button
            type="button"
            className="cw-nav-tab"
            data-active={activeView === 'risc'}
            data-track="computing"
            aria-current={activeView === 'risc' ? 'page' : undefined}
            onClick={() => onSelectView('risc')}
          >
            <Cpu size={14} aria-hidden="true" />
            <span>CS-RISC-16</span>
          </button>
          <button
            type="button"
            className="cw-nav-tab"
            data-active={activeView === 'compiler'}
            data-track="computing"
            aria-current={activeView === 'compiler' ? 'page' : undefined}
            onClick={() => onSelectView('compiler')}
          >
            <FileCode2 size={14} aria-hidden="true" />
            <span>Mini-C 编译</span>
          </button>
          <button
            type="button"
            className="cw-nav-tab"
            data-active={activeView === 'neural'}
            data-track="neural"
            aria-current={activeView === 'neural' ? 'page' : undefined}
            onClick={() => onSelectView('neural')}
          >
            <Brain size={14} aria-hidden="true" />
            <span>智能计算</span>
          </button>
        </nav>

        <div className="cw-actions">
          <button
            type="button"
            className={`cw-btn cw-mode-btn ${unlockMode === 'demo' ? 'cw-btn-demo' : ''}`}
            data-testid="unlock-mode-toggle"
            data-mode={unlockMode}
            onClick={onToggleUnlockMode}
            aria-pressed={unlockMode === 'demo'}
            title={
              unlockMode === 'demo'
                ? '当前为演示与复习全解锁模式，点击切回渐进闯关模式'
                : '当前为渐进闯关模式，点击切换至全解锁演示模式'
            }
          >
            {unlockMode === 'demo' ? (
              <Unlock size={14} aria-hidden="true" />
            ) : (
              <Lock size={14} aria-hidden="true" />
            )}
            <span>{unlockMode === 'demo' ? '演示全解锁' : '闯关模式'}</span>
          </button>

          <div className="cw-utility-group" role="group" aria-label="存档工具">
            <button
              type="button"
              className="cw-utility-btn"
              data-testid="export-json-btn"
              onClick={onExportJson}
              title="导出当前统一存档 JSON"
              aria-label="导出存档"
            >
              <Download size={14} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="cw-utility-btn"
              data-testid="import-json-btn"
              onClick={() => fileInputRef.current?.click()}
              title="导入统一存档 JSON（导入前执行严格校验）"
              aria-label="导入存档"
            >
              <Upload size={14} aria-hidden="true" />
            </button>
            <input
              ref={fileInputRef}
              data-testid="import-json-input"
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              style={{ display: 'none' }}
              aria-hidden="true"
            />

            <button
              type="button"
              className="cw-utility-btn cw-utility-btn-danger"
              data-testid="reset-progress-btn"
              onClick={() => setResetModalOpen(true)}
              title="重置所有关卡完成记录与草稿（保留主题偏好）"
              aria-label="重置进度"
            >
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="cw-btn cw-theme-btn"
            data-testid="theme-toggle-btn"
            onClick={onToggleTheme}
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'light' ? '切换到深色暗室主题' : '切换到白昼蓝图主题'}
            title={theme === 'light' ? '切换到示波器暗室主题' : '切换到白昼蓝图纸墨主题'}
          >
            {theme === 'light' ? (
              <Moon size={14} aria-hidden="true" />
            ) : (
              <Sun size={14} aria-hidden="true" />
            )}
            <span className="cw-action-label">{theme === 'light' ? '暗室' : '白昼'}</span>
          </button>
        </div>
      </header>

      {resetModalOpen ? (
        <div
          className="cw-modal-backdrop"
          data-testid="reset-confirm-backdrop"
          onClick={() => setResetModalOpen(false)}
        >
          <div
            className="cw-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cw-reset-modal-title"
            data-testid="reset-confirm-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cw-modal-header">
              <span className="cw-modal-icon" aria-hidden="true">
                <AlertTriangle size={18} />
              </span>
              <div>
                <h2 id="cw-reset-modal-title" className="cw-card-title">
                  确认重置所有学习进度？
                </h2>
                <p className="cw-card-desc">此操作无法直接撤销，建议先导出存档备份。</p>
              </div>
            </div>

            <ul className="cw-modal-list">
              <li>
                <strong>将会清空：</strong>全部{' '}
                <span className="cw-mono">{completedCount}</span>{' '}
                项关卡完成记录、全部电路/汇编/代码/神经网络草稿与自定义组件库，并将各阶段复位至起始关。
              </li>
              <li>
                <strong>将会保留：</strong>当前界面主题偏好（
                {theme === 'dark' ? '示波器暗室' : '白昼蓝图纸墨'}）。
              </li>
            </ul>

            <div className="cw-modal-actions">
              <button
                ref={cancelBtnRef}
                type="button"
                className="cw-btn"
                data-testid="cancel-reset-btn"
                onClick={() => setResetModalOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-danger"
                data-testid="confirm-reset-btn"
                onClick={handleConfirmReset}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>确认重置</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
