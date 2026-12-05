import type { LucideIcon } from 'lucide-react';

interface Props {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: 'azul' | 'verde' | 'rojo' | 'ambar' | 'neutral' | 'dorado';
  progress?: number;
}

const TONOS: Record<
  string,
  { icono: string; barra: string; texto: string; fondo: string; borde: string }
> = {
  azul: {
    icono: 'bg-cfg-100 text-cfg-800 ring-cfg-200',
    barra: 'bg-cfg-700',
    texto: 'text-cfg-900',
    fondo: 'bg-gradient-to-br from-white via-white to-cfg-50/40',
    borde: 'border-slate-200/80 hover:border-cfg-300',
  },
  verde: {
    icono: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
    barra: 'bg-emerald-600',
    texto: 'text-emerald-900',
    fondo: 'bg-gradient-to-br from-white via-white to-emerald-50/30',
    borde: 'border-slate-200/80 hover:border-emerald-300',
  },
  rojo: {
    icono: 'bg-rose-100 text-rose-800 ring-rose-200',
    barra: 'bg-rose-600',
    texto: 'text-rose-900',
    fondo: 'bg-gradient-to-br from-white via-white to-rose-50/30',
    borde: 'border-slate-200/80 hover:border-rose-300',
  },
  ambar: {
    icono: 'bg-amber-100 text-amber-800 ring-amber-200',
    barra: 'bg-amber-500',
    texto: 'text-amber-900',
    fondo: 'bg-gradient-to-br from-white via-white to-amber-50/30',
    borde: 'border-slate-200/80 hover:border-amber-300',
  },
  neutral: {
    icono: 'bg-slate-100 text-slate-700 ring-slate-200',
    barra: 'bg-slate-600',
    texto: 'text-slate-900',
    fondo: 'bg-gradient-to-br from-white via-white to-slate-50/50',
    borde: 'border-slate-200/80 hover:border-slate-300',
  },
  dorado: {
    icono: 'bg-amber-100 text-gold ring-amber-300',
    barra: 'bg-gold',
    texto: 'text-cfg-950',
    fondo: 'bg-gradient-to-br from-white via-white to-amber-50/40',
    borde: 'border-slate-200/80 hover:border-amber-300',
  },
};

export function KpiCard({ label, value, hint, icon: Icon, tone = 'azul', progress }: Props) {
  const tono = TONOS[tone] ?? TONOS.azul;
  return (
    <div
      className={`relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border ${tono.borde} ${tono.fondo} p-4 sm:p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider leading-snug text-slate-500 break-words">
            {label}
          </p>
          <p
            className={`mt-2 text-2xl sm:text-[2rem] font-extrabold tracking-tight leading-none break-words ${tono.texto}`}
          >
            {value}
          </p>
          {hint ? (
            <p className="mt-2 text-[11px] sm:text-xs font-medium leading-snug text-slate-600 break-words">
              {hint}
            </p>
          ) : null}
        </div>
        <span
          className={`shrink-0 rounded-xl p-2.5 shadow-xs ring-1 ${tono.icono}`}
        >
          <Icon size={22} strokeWidth={2.2} />
        </span>
      </div>
      {progress !== undefined ? (
        <div className="mt-auto pt-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
            <span>Progreso</span>
            <span>{Math.round(Math.max(0, Math.min(progress, 100)))}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${tono.barra}`}
              style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
