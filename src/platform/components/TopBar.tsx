import { useRef } from 'react';
import {
  Brain,
  Cpu,
  Download,
  FileCode2,
  Home,
  Lock,
  Moon,
  Sparkles,
  Sun,
  Unlock,
  Upload,
  CircuitBoard,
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
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <header className="cw-topbar">
      <button
        type="button"
        className="cw-brand"
        onClick={() => onSelectView('home')}
        aria-label="返回 CS Workshop 首页"
      >
        <span className="cw-brand-mark">CS</span>
        <span>CS Workshop</span>
        <span className="cw-badge cw-mono">
          {completedCount}/{totalLessonCount}
        </span>
      </button>

      <nav className="cw-nav" aria-label="主线与阶段导航">
        <button
          type="button"
          className="cw-nav-tab"
          data-active={activeView === 'home'}
          data-track="home"
          onClick={() => onSelectView('home')}
        >
          <Home size={15} />
          <span>总览</span>
        </button>
        <button
          type="button"
          className="cw-nav-tab"
          data-active={activeView === 'logic'}
          data-track="computing"
          onClick={() => onSelectView('logic')}
        >
          <CircuitBoard size={15} />
          <span>门级电路</span>
        </button>
        <button
          type="button"
          className="cw-nav-tab"
          data-active={activeView === 'risc'}
          data-track="computing"
          onClick={() => onSelectView('risc')}
        >
          <Cpu size={15} />
          <span>CS-RISC-16</span>
        </button>
        <button
          type="button"
          className="cw-nav-tab"
          data-active={activeView === 'compiler'}
          data-track="computing"
          onClick={() => onSelectView('compiler')}
        >
          <FileCode2 size={15} />
          <span>Mini-C 编译</span>
        </button>
        <button
          type="button"
          className="cw-nav-tab"
          data-active={activeView === 'neural'}
          data-track="neural"
          onClick={() => onSelectView('neural')}
        >
          <Brain size={15} />
          <span>智能计算</span>
        </button>
      </nav>

      <div className="cw-actions">
        <button
          type="button"
          className={`cw-btn ${unlockMode === 'demo' ? 'cw-btn-demo' : ''}`}
          onClick={onToggleUnlockMode}
          aria-pressed={unlockMode === 'demo'}
          title={
            unlockMode === 'demo'
              ? '当前为演示与复习全解锁模式，点击切回渐进闯关模式'
              : '当前为渐进闯关模式，点击切换至全解锁演示模式'
          }
        >
          {unlockMode === 'demo' ? <Unlock size={15} /> : <Lock size={15} />}
          <span>{unlockMode === 'demo' ? '演示全解锁' : '闯关模式'}</span>
          {unlockMode === 'demo' ? <Sparkles size={13} /> : null}
        </button>

        <button
          type="button"
          className="cw-btn"
          onClick={onExportJson}
          title="导出当前统一存档 JSON"
          aria-label="导出存档"
        >
          <Download size={15} />
          <span>导出</span>
        </button>

        <button
          type="button"
          className="cw-btn"
          onClick={() => fileInputRef.current?.click()}
          title="导入统一存档 JSON（导入前执行严格校验）"
          aria-label="导入存档"
        >
          <Upload size={15} />
          <span>导入</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          style={{ display: 'none' }}
          aria-hidden="true"
        />

        <button
          type="button"
          className="cw-btn"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? '切换到深色暗室主题' : '切换到学术白昼主题'}
          title={theme === 'light' ? '切换到工程深色暗室风' : '切换到学术白昼纸墨风'}
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          <span>{theme === 'light' ? '暗室' : '白昼'}</span>
        </button>
      </div>
    </header>
  );
}
