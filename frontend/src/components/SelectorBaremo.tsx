import { ClipboardCheck } from 'lucide-react';
import { CAMPOS_BAREMO, type BaremoValores, type CampoBaremo, type ValorBaremo } from '../lib/baremo';

const COLOR_TEXTO: Partial<Record<ValorBaremo, string>> = {
  '10%': '#15803d',
  '5%': '#15803d',
  '0%': '#b91c1c',
  'No aplica': '#a16207',
};

const COLOR_FONDO: Partial<Record<ValorBaremo, string>> = {
  '10%': '#f0fdf4',
  '5%': '#f0fdf4',
  '0%': '#fef2f2',
  'No aplica': '#fefce8',
};

interface Props {
  valores: BaremoValores;
  onChange: (valores: BaremoValores) => void;
  titulo?: string;
  destacado?: boolean;
  deshabilitado?: boolean;
}

export function SelectorBaremo({ valores, onChange, titulo, destacado = false, deshabilitado = false }: Props) {
  const seleccionados = Object.values(valores).filter(Boolean).length;
  const secciones = [
    { clave: 'FINANCIAMIENTO', titulo: 'REQUISITOS PARA EL FINANCIAMIENTO' },
    { clave: 'RENDICION', titulo: 'REQUISITOS PARA LA RENDICIÓN DE CUENTAS' },
  ] as const;

  function cambiar(campo: CampoBaremo, valor: string) {
    if (valor && !campo.opciones.includes(valor as ValorBaremo)) {
      return;
    }
    const siguiente: BaremoValores = { ...valores };
    if (valor) {
      siguiente[campo.key] = valor as ValorBaremo;
    } else {
      delete siguiente[campo.key];
    }
    onChange(siguiente);
  }

  return (
    <details
      open
      className={`rounded-xl p-4 ${destacado ? 'border-2 border-cfg-300 bg-cfg-50/60' : 'border border-slate-200 bg-white'}`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-cfg-900">
        <ClipboardCheck size={16} className="shrink-0 text-cfg-700" />
        {titulo ?? 'Baremo de control de expediente de rendición'}
        <span className="ml-auto rounded-full bg-cfg-50 px-2 py-0.5 text-[10px] font-bold text-cfg-800">
          {seleccionados}/{CAMPOS_BAREMO.length} seleccionados
        </span>
      </summary>
      <p className="mt-3 text-[11px] text-slate-500">
        Según “Baremo de Control de Expediente de Rendición”. 5% y 10% cuentan como cumplidos;
        0%, Control, Opcional y No aplica no suman puntos.
      </p>
      <div className="mt-4 space-y-5">
        {secciones.map((seccion) => {
          const campos = CAMPOS_BAREMO.filter((campo) => campo.seccion === seccion.clave);
          const marcados = campos.filter((campo) => Boolean(valores[campo.key])).length;
          return (
            <section key={seccion.clave} className="min-w-0">
              <header className="mb-2 flex flex-wrap items-center gap-2 border-b border-cfg-200 pb-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-cfg-900">{seccion.titulo}</h4>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-cfg-800">
                  {marcados}/{campos.length}
                </span>
              </header>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {campos.map((campo) => {
                  const valorActual = valores[campo.key];
                  const colorTexto = valorActual ? COLOR_TEXTO[valorActual] : undefined;
                  const colorFondo = valorActual ? COLOR_FONDO[valorActual] : undefined;
                  return (
                    <label key={campo.key} className="block min-w-0">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        {campo.numero}. {campo.etiqueta}
                        <span className="ml-1 font-normal normal-case text-slate-400">
                          ({campo.peso ? `${campo.peso}%` : 'sin puntaje'})
                        </span>
                      </span>
                      <select
                        value={valorActual ?? ''}
                        onChange={(event) => cambiar(campo, event.target.value)}
                        disabled={deshabilitado}
                        style={
                          colorTexto || colorFondo ? { color: colorTexto, backgroundColor: colorFondo } : undefined
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
                      >
                        <option value="">Sin seleccionar</option>
                        {campo.opciones.map((valor) => (
                          <option
                            key={valor}
                            value={valor}
                            style={COLOR_TEXTO[valor] ? { color: COLOR_TEXTO[valor] } : undefined}
                          >
                            {valor}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </details>
  );
}
