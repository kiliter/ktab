import React, { useEffect } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => void;
}

interface Props {
  dialog: ConfirmDialogState | null;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<Props> = ({ dialog, onCancel }) => {
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, onCancel]);

  if (!dialog) return null;

  const isWarning = dialog.tone === 'warning';

  return (
    <div
      className="fixed inset-0 z-[150] bg-[#14110E]/38 flex items-center justify-center p-4"
      onClick={onCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ktab-confirm-title"
        aria-describedby="ktab-confirm-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] glass-modal rounded-3xl p-5 animate-card-enter"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              isWarning
                ? 'bg-[#D4AF37]/18 text-[#8C6620] ring-1 ring-[#C89E42]/40'
                : 'bg-rose-500/12 text-rose-700 ring-1 ring-rose-500/25'
            }`}
          >
            {isWarning ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <Trash2 className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <h3
              id="ktab-confirm-title"
              className="font-display font-bold text-[15px] text-slate-900 leading-snug"
            >
              {dialog.title}
            </h3>
            <p
              id="ktab-confirm-desc"
              className="mt-1.5 text-xs text-slate-600 leading-relaxed"
            >
              {dialog.description}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            {dialog.cancelText || '取消'}
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = dialog.onConfirm;
              onCancel();
              fn();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm transition-all cursor-pointer ${
              isWarning
                ? 'codex-fast-btn'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {dialog.confirmText || '确认删除'}
          </button>
        </div>
      </div>
    </div>
  );
};
