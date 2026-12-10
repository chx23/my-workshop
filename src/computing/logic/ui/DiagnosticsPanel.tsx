import { AlertTriangle, Crosshair, Trash2, Unplug } from 'lucide-react';
import type { CircuitDiagnostics } from '../../../worlds/logic/engine/contracts.ts';

export interface DiagnosticsPanelProps {
  readonly diagnostics: CircuitDiagnostics;
  readonly onFocusNode: (nodeId: string) => void;
  readonly onClearRejections: () => void;
  /** When mounted inside the tabbed right cockpit inspector, summary counts live in the pinned top strip. */
  readonly embedded?: boolean;
}

/**
 * P1 Persistent Diagnostics Panel:
 * - Lists every unconnected input port on the active circuit with click-to-focus.
 * - Persists rejected bit-width mismatch attempts (sourceBits vs targetBits) until cleared.
 */
export function DiagnosticsPanel({
  diagnostics,
  onFocusNode,
  onClearRejections,
  embedded = false,
}: DiagnosticsPanelProps) {
  const { unconnectedInputs, rejectedConnections, validationErrors } = diagnostics;

  return (
    <section
      className={embedded ? 'lw-diag-card lw-diag-card-embedded' : 'lw-diag-card'}
      aria-label="持久化电路诊断面板"
      data-testid="diagnostics-panel"
    >
      {!embedded ? (
        <div className="cw-card-header" style={{ alignItems: 'center' }}>
          <h3 className="cw-card-title" style={{ fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} />
            电路持续诊断
          </h3>
          <div style={{ display: 'flex', gap: 4 }}>
            <span
              className={`cw-badge ${unconnectedInputs.length > 0 ? 'cw-badge-warning' : 'cw-badge-success'}`}
              data-testid="diag-unconnected-count"
            >
              悬空 {unconnectedInputs.length}
            </span>
            <span
              className={`cw-badge ${rejectedConnections.length > 0 ? 'cw-badge-warning' : ''}`}
              data-testid="diag-mismatch-count"
            >
              位宽拒绝 {rejectedConnections.length}
            </span>
          </div>
        </div>
      ) : null}

      {validationErrors.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="lw-section-title" style={{ color: 'var(--status-danger)' }}>
            结构校验错误
          </div>
          {validationErrors.map((err, idx) => (
            <div key={idx} className="lw-diag-item" data-kind="mismatch" role="alert">
              <span>{err}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div className="lw-section-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Unplug size={12} /> 未连接输入端口（悬空会产生 X）
          </span>
        </div>
        {unconnectedInputs.length === 0 ? (
          <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
            当前所有元件的输入端口均已连接。
          </p>
        ) : (
          <div className="lw-diag-list">
            {unconnectedInputs.map((item) => (
              <button
                key={`${item.nodeId}:${item.portId}`}
                type="button"
                className="lw-diag-item"
                onClick={() => onFocusNode(item.nodeId)}
                title="点击定位并高亮该节点"
              >
                <span className="cw-mono">
                  <strong>{item.nodeLabel}</strong>.{item.portLabel} ({item.bits}b)
                </span>
                <Crosshair size={13} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div className="lw-section-title">
          <span>位宽不匹配拒绝日志</span>
          {rejectedConnections.length > 0 ? (
            <button
              type="button"
              className="lw-icon-btn"
              onClick={onClearRejections}
              title="清空位宽拒绝记录"
            >
              <Trash2 size={11} /> 清空
            </button>
          ) : null}
        </div>
        {rejectedConnections.length === 0 ? (
          <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
            尚无被拒绝的位宽不匹配连线。尝试连接不同位宽端口时将在此持久记录。
          </p>
        ) : (
          <div className="lw-diag-list">
            {rejectedConnections.map((rej) => (
              <button
                key={rej.id}
                type="button"
                className="lw-diag-item"
                data-kind="mismatch"
                onClick={() => onFocusNode(rej.targetNodeId)}
                title="点击聚焦目标节点"
              >
                <span className="cw-mono" style={{ textAlign: 'left' }}>
                  {rej.sourceLabel}.{rej.sourceHandle} ({rej.sourceBits}b) ✕ {rej.targetLabel}.
                  {rej.targetHandle} ({rej.targetBits}b)
                </span>
                <Crosshair size={13} />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
