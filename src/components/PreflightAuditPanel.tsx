import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  ShieldAlert,
  ShieldCheck,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  applyPreflightAutoFixes,
  runProjectPreflight,
  type PreflightCheck,
} from '../utils/projectPreflight';

interface PreflightAuditPanelProps {
  onJumpToTime: (timeSec: number) => void;
}

export const PreflightAuditPanel: React.FC<PreflightAuditPanelProps> = ({ onJumpToTime }) => {
  const project = useEditorStore((s) => s.project);
  const commitProject = useEditorStore((s) => s.commitProject);

  const report = useMemo(() => runProjectPreflight(project), [project]);
  const [expanded, setExpanded] = useState<boolean>(
    () => report.errorCount > 0 || report.warnCount > 0,
  );
  const [fixNotice, setFixNotice] = useState<string | null>(null);

  const handleAutoFix = () => {
    const res = applyPreflightAutoFixes(project);
    if (res.fixedCount > 0) {
      commitProject(res.project);
      setFixNotice(
        `Resolved ${res.fixedCount} sequence issue${res.fixedCount === 1 ? '' : 's'}: ${res.summary[0]}${res.summary.length > 1 ? ` (+${res.summary.length - 1} more)` : ''}.`,
      );
    }
  };

  const renderCheckIcon = (severity: PreflightCheck['severity']) => {
    if (severity === 'pass') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />;
    }
    if (severity === 'warn') {
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />;
    }
    return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />;
  };

  const badgeClass =
    report.grade === 'Ready'
      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
      : report.grade === 'Review'
        ? 'bg-amber-500/15 border-amber-500/35 text-amber-500'
        : 'bg-rose-500/15 border-rose-500/35 text-rose-500';

  return (
    <div
      data-testid="preflight-audit-panel"
      className="p-3 rounded-lg glass-well border studio-border space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="preflight-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left group min-w-0"
        >
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 studio-text-muted shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 studio-text-muted shrink-0" />
          )}
          {report.grade === 'Ready' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <ShieldAlert
              className={`w-4 h-4 shrink-0 ${
                report.grade === 'Blocked' ? 'text-rose-500' : 'text-amber-500'
              }`}
            />
          )}
          <span className="text-xs font-semibold studio-text">Sequence Pre-Flight Audit</span>
          <span
            data-testid="preflight-score-badge"
            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold tabular-nums whitespace-nowrap ${badgeClass}`}
          >
            {report.score}% · {report.grade}
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-[10.5px] font-mono tabular-nums studio-text-muted flex items-center gap-2">
            <span>{report.passCount} pass</span>
            {report.warnCount > 0 && (
              <span className="text-amber-500 font-semibold">{report.warnCount} warn</span>
            )}
            {report.errorCount > 0 && (
              <span className="text-rose-500 font-semibold">{report.errorCount} err</span>
            )}
          </div>

          {report.fixableCount > 0 && (
            <button
              type="button"
              data-testid="preflight-autofix-btn"
              onClick={handleAutoFix}
              className="h-6 px-2 rounded-md btn-luminous text-[10.5px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Wand2 className="w-3 h-3" />
              <span>Auto-Fix ({report.fixableCount})</span>
            </button>
          )}
        </div>
      </div>

      {fixNotice && (
        <div
          data-testid="preflight-fix-notice"
          className="px-2.5 py-1.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-[11px] studio-text flex items-center gap-2"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="truncate">{fixNotice}</span>
        </div>
      )}

      {expanded && (
        <div
          data-testid="preflight-checks-list"
          className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t studio-border"
        >
          {report.checks.map((check, idx) => {
            const spanFull = report.checks.length % 2 === 1 && idx === report.checks.length - 1;
            return (
              <div
                key={check.id}
                data-testid={`preflight-check-${check.id}`}
                className={`px-2.5 py-2 rounded-md border flex items-start justify-between gap-2 ${
                  spanFull ? 'sm:col-span-2' : ''
                } ${
                  check.severity === 'error'
                    ? 'border-rose-500/35 bg-rose-500/[0.06]'
                    : check.severity === 'warn'
                      ? 'border-amber-500/35 bg-amber-500/[0.06]'
                      : 'studio-border bg-black/[0.02] dark:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {renderCheckIcon(check.severity)}
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold studio-text leading-tight">
                      {check.title}
                    </div>
                    <div className="text-[10px] studio-text-muted leading-snug mt-0.5">
                      {check.detail}
                    </div>
                  </div>
                </div>

                {typeof check.seekTimeSec === 'number' && (
                  <button
                    type="button"
                    onClick={() => onJumpToTime(check.seekTimeSec!)}
                    title={`Jump playhead to ${check.seekTimeSec.toFixed(2)}s`}
                    className="h-6 px-1.5 rounded studio-btn text-[10px] font-mono flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <Crosshair className="w-3 h-3 studio-accent-text" />
                    <span>{check.seekTimeSec.toFixed(1)}s</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
