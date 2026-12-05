import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, ShieldAlert, Waypoints } from 'lucide-react';
import { api, apiError } from '../lib/api';
import { valoresBaremoVisibles, type BaremoValores } from '../lib/baremo';
import {
  ESTATUS_INCIDENCIA,
  ESTATUS_PROYECTO,
  ESTATUS_PROYECTO_LABEL,
  ESTATUS_RENDICION,
  ESTATUS_RENDICION_LABEL,
} from '../lib/format';
import type { Proyecto } from '../types';
import { Modal } from './Modal';
import { SelectorBaremo } from './SelectorBaremo';

interface Props {
  proyecto: Proyecto | null;
  onClose: () => void;
  onUpdated: () => void;
}

const TRANSICIONES: Record<string, string[]> = {
  REGISTRADO: ['REGISTRADO', 'EN_EJECUCION', 'SUSPENDIDO'],
  EN_EJECUCION: ['EN_EJECUCION', 'CULMINADO', 'SUSPENDIDO'],
  SUSPENDIDO: ['SUSPENDIDO', 'EN_EJECUCION', 'LIQUIDADO'],
  CULMINADO: ['CULMINADO', 'LIQUIDADO'],
  LIQUIDADO: ['LIQUIDADO'],
};

const hoy = () => new Date().toISOString().slice(0, 10);

export function SeguimientoModal({ proyecto, onClose, onUpdated }: Props) {
  const [form, setForm] = useState({
    fecha_corte: hoy(),
    avance_pct: '0',
    estatus: 'REGISTRADO',
    rendicion: '',
    incidencia: 'NINGUNA',
    incidencia_detalle: '',
    observacion: '',
  });
  const [baremoValores, setBaremoValores] = useState<BaremoValores>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (proyecto) {
      setForm({
        fecha_corte: new Date().toISOString().slice(0, 10),
        avance_pct: String(Math.round(Number(proyecto.avance_pct ?? 0))),
        estatus: proyecto.estatus,
        rendicion: proyecto.rendicion ?? '',
        incidencia: proyecto.incidencia ?? 'NINGUNA',
        incidencia_detalle: '',
        observacion: '',
      });
      setBaremoValores(valoresBaremoVisibles(proyecto.datos_formato?.baremo_valores));
      setError(null);
    }
  }, [proyecto]);

  if (!proyecto) {
    return null;
  }

  const permitidos = TRANSICIONES[proyecto.estatus] ?? [proyecto.estatus];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proyecto) {
      return;
    }
    setError(null);

    if (form.incidencia !== 'NINGUNA' && !form.incidencia_detalle.trim()) {
      setError('Debe describir el detalle de la incidencia financiera.');
      return;
    }

    const payload: Record<string, unknown> = {
      fecha_corte: form.fecha_corte,
      avance_pct: Number(form.avance_pct),
      estatus: form.estatus,
      incidencia: form.incidencia,
    };
    if (form.rendicion) {
      payload.rendicion = form.rendicion;
    }
    if (form.incidencia !== 'NINGUNA') {
      payload.incidencia_detalle = form.incidencia_detalle.trim();
    }
    if (form.observacion.trim()) {
      payload.observacion = form.observacion.trim();
    }
    if (Object.keys(baremoValores).length > 0) {
      payload.baremo_valores = baremoValores;
    }

    setGuardando(true);
    try {
      await api.patch(`/proyectos/${proyecto.id}/seguimiento`, payload, {
        headers: { 'If-Match': String(proyecto.version) },
      });
      await queryClient.invalidateQueries({ queryKey: ['proyecto-baremo', proyecto.id] });
      onUpdated();
      onClose();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setGuardando(false);
    }
  }

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

  return (
    <Modal
      open
      title="Registrar seguimiento"
      subtitle={`${proyecto.codigo} · ${proyecto.nombre}`}
      onClose={onClose}
    >
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-cfg-50 p-3 text-[11px] sm:grid-cols-4">
        <div>
          <p className="text-slate-500">Estatus actual</p>
          <p className="font-semibold text-cfg-900">
            {ESTATUS_PROYECTO_LABEL[proyecto.estatus] ?? proyecto.estatus}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Avance</p>
          <p className="font-semibold text-cfg-900">{Math.round(Number(proyecto.avance_pct ?? 0))}%</p>
        </div>
        <div>
          <p className="text-slate-500">Municipio</p>
          <p className="truncate font-semibold text-cfg-900">{proyecto.municipio}</p>
        </div>
        <div>
          <p className="text-slate-500">Versión</p>
          <p className="font-semibold text-cfg-900">#{proyecto.version}</p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Fecha de corte *
            </span>
            <input
              type="date"
              required
              value={form.fecha_corte}
              onChange={(event) => setForm({ ...form, fecha_corte: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Avance físico (%) *
            </span>
            <input
              type="number"
              required
              min={0}
              max={100}
              value={form.avance_pct}
              onChange={(event) => setForm({ ...form, avance_pct: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Nuevo estatus *
            </span>
            <select
              value={form.estatus}
              onChange={(event) => setForm({ ...form, estatus: event.target.value })}
              className={inputClass}
            >
              {ESTATUS_PROYECTO.filter(
                (estatus) => permitidos.includes(estatus) || estatus === proyecto.estatus,
              ).map((estatus) => (
                <option key={estatus} value={estatus}>
                  {ESTATUS_PROYECTO_LABEL[estatus]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Rendición
            </span>
            <select
              value={form.rendicion}
              onChange={(event) => setForm({ ...form, rendicion: event.target.value })}
              className={inputClass}
            >
              <option value="">Sin cambio</option>
              {ESTATUS_RENDICION.map((rendicion) => (
                <option key={rendicion} value={rendicion}>
                  {ESTATUS_RENDICION_LABEL[rendicion]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Incidencia
            </span>
            <select
              value={form.incidencia}
              onChange={(event) => setForm({ ...form, incidencia: event.target.value })}
              className={inputClass}
            >
              {ESTATUS_INCIDENCIA.map((incidencia) => (
                <option key={incidencia} value={incidencia}>
                  {incidencia === 'NINGUNA'
                    ? 'Sin incidencia'
                    : incidencia === 'ABIERTA'
                      ? 'Abierta'
                      : incidencia === 'EN_PROCESO'
                        ? 'En proceso'
                        : 'Cerrada'}
                </option>
              ))}
            </select>
          </label>
        </div>

        {form.incidencia !== 'NINGUNA' ? (
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Detalle de la incidencia *
            </span>
            <textarea
              required
              maxLength={500}
              rows={2}
              value={form.incidencia_detalle}
              onChange={(event) => setForm({ ...form, incidencia_detalle: event.target.value })}
              className={inputClass}
              placeholder="Describa el hallazgo financiero o administrativo"
            />
          </label>
        ) : null}

        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            Observación
          </span>
          <textarea
            maxLength={1000}
            rows={2}
            value={form.observacion}
            onChange={(event) => setForm({ ...form, observacion: event.target.value })}
            className={inputClass}
            placeholder="Nota de seguimiento para el historial del proyecto"
          />
        </label>

        <SelectorBaremo valores={baremoValores} onChange={setBaremoValores} />

        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-800 ring-1 ring-amber-100">
          <Waypoints size={14} className="mt-0.5 shrink-0" />
          <span>
            Transiciones permitidas desde <strong>{proyecto.estatus}</strong>:{' '}
            {permitidos.join(', ')}. El control de versión evita sobrescribir cambios de otro
            usuario.
          </span>
        </div>

        {error ? (
          <p className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
            <ShieldAlert size={14} className="mt-0.5 shrink-0" />
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
          >
            {guardando ? <Loader2 size={14} className="animate-spin" /> : null}
            {guardando ? 'Guardando…' : 'Guardar seguimiento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
