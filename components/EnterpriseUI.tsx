import React, { useEffect } from 'react';

export interface KpiItem {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo';
  onClick?: () => void;
}

const TONE_DOT: Record<NonNullable<KpiItem['tone']>, string> = {
  neutral: 'bg-slate-400',
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  indigo: 'bg-indigo-600',
};

export const KpiStrip: React.FC<{ items: KpiItem[]; className?: string }> = ({ items, className = '' }) => {
  const colsClass =
    items.length <= 3 ? 'sm:grid-cols-3' :
    items.length === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' :
    items.length === 6 ? 'sm:grid-cols-3 xl:grid-cols-6' :
    'sm:grid-cols-2 lg:grid-cols-5';

  return (
    <div className={`kpi-strip ${colsClass} no-print ${className}`}>
      {items.map(item => (
        <div
          key={item.label}
          onClick={item.onClick}
          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white ${
            item.onClick ? 'cursor-pointer hover:bg-slate-50 transition-colors' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${TONE_DOT[item.tone || 'neutral']}`} />
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
                {item.label}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-lg font-bold text-slate-900 tabular-nums leading-none">{item.value}</span>
              {item.sub && <span className="text-[11px] text-slate-500 truncate">{item.sub}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export const StatusBadge: React.FC<{
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'gray' | 'indigo';
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'gray', dot = false, children, className = '' }) => {
  const map = {
    blue: 'badge-blue',
    green: 'badge-green',
    amber: 'badge-amber',
    red: 'badge-red',
    gray: 'badge-gray',
    indigo: 'badge-indigo',
  };
  const dotMap = {
    blue: 'bg-blue-600',
    green: 'bg-emerald-600',
    amber: 'bg-amber-600',
    red: 'bg-rose-600',
    gray: 'bg-slate-500',
    indigo: 'bg-indigo-600',
  };
  return (
    <span className={`${map[tone]} ${className}`}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dotMap[tone]}`} />}
      {children}
    </span>
  );
};

interface EnterpriseModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl' | '2xl' | 'full';
  footer?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const EnterpriseModal: React.FC<EnterpriseModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  footer,
  headerActions,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const maxWidth =
    size === 'md' ? 'max-w-lg' :
    size === 'lg' ? 'max-w-2xl' :
    size === 'xl' ? 'max-w-4xl' :
    size === '2xl' ? 'max-w-6xl' :
    'max-w-[96vw]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-[2px] no-print animate-in fade-in">
      <div className={`bg-white border border-slate-200 rounded-lg shadow-2xl w-full ${maxWidth} max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95`}>
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              aria-label="Close modal"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {children}
        </div>
        {footer && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
