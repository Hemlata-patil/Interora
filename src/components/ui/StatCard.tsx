import React from 'react';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

export interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon?: LucideIcon;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  description,
  icon: Icon,
  trend,
  className,
}) => {
  return (
    <div className={cn('p-3.5 sm:p-5 bg-white border border-slate-200 rounded-xl shadow-sm flex items-start justify-between gap-2 h-full', className)}>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">{title}</p>
        <h4 className="text-lg sm:text-2xl font-bold text-slate-900 mt-1 break-words leading-tight">{value}</h4>
        {description && <p className="text-[11px] sm:text-xs text-slate-500 mt-1 truncate">{description}</p>}
        {trend && (
          <p className={cn('text-[11px] sm:text-xs font-medium mt-1.5 sm:mt-2 truncate', trend.isPositive ? 'text-emerald-600' : 'text-rose-600')}>
            {trend.value}
          </p>
        )}
      </div>
      {Icon && (
        <div className="p-2 sm:p-2.5 bg-indigo-50 text-indigo-600 rounded-lg shrink-0">
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      )}
    </div>
  );
};
