import { AlertTriangle, CheckCircle2, Clock, FileText, XCircle } from 'lucide-react';
import type { AttendanceStatus } from '../types/attendance';

interface StatusIndicatorProps {
  status: AttendanceStatus;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  switch (status) {
    case 'Hadir':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          Hadir
        </span>
      );
    case 'Terlambat':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          Terlambat
        </span>
      );
    case 'Izin':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
          <FileText className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          Izin
        </span>
      );
    case 'Sakit':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700 border border-orange-200/80 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
          Sakit
        </span>
      );
    case 'Alpa':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          Alpa
        </span>
      );
  }
}
