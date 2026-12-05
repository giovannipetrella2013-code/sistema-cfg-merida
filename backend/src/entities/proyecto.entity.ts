import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const ESTATUS_PROYECTO = [
  'REGISTRADO',
  'EN_EJECUCION',
  'SUSPENDIDO',
  'CULMINADO',
  'LIQUIDADO',
] as const;

export const ESTATUS_RENDICION = [
  'PENDIENTE',
  'ENTREGADA',
  'APROBADA',
  'OBSERVADA',
] as const;

export const ESTATUS_INCIDENCIA = [
  'NINGUNA',
  'ABIERTA',
  'EN_PROCESO',
  'CERRADA',
] as const;

export type EstatusProyecto = (typeof ESTATUS_PROYECTO)[number];
export type EstatusRendicion = (typeof ESTATUS_RENDICION)[number];
export type EstatusIncidencia = (typeof ESTATUS_INCIDENCIA)[number];

@Entity({ name: 'proyecto' })
export class Proyecto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  codigo: string;

  @Column()
  nombre: string;

  @Column({ type: 'text', nullable: true })
  consulta: string | null;

  @Column({ type: 'text', nullable: true })
  organizacion: string | null;

  @Column({ type: 'boolean', nullable: true })
  culminado: boolean | null;

  @Column({ type: 'boolean', nullable: true })
  digitalizado: boolean | null;

  @Column({ name: 'datos_formato', type: 'jsonb', default: {} })
  datosFormato: Record<string, unknown>;

  @Column({ type: 'smallint' })
  anio: number;

  @Column({ name: 'municipio_id', type: 'smallint' })
  municipioId: number;

  @Column({ name: 'parroquia_id', type: 'int', nullable: true })
  parroquiaId: number | null;

  @Column({ name: 'comuna_id', type: 'uuid', nullable: true })
  comunaId: string | null;

  @Column({ name: 'consejo_comunal_id', type: 'uuid', nullable: true })
  consejoComunalId: string | null;

  @Column({ name: 'sala_id', type: 'uuid', nullable: true })
  salaId: string | null;

  @Column({ name: 'sector_inversion' })
  sectorInversion: string;

  @Column()
  categoria: string;

  @Column({ type: 'text', nullable: true })
  subcategoria: string | null;

  @Column({ name: 'unidad_responsabilidad', type: 'text', nullable: true })
  unidadResponsabilidad: string | null;

  @Column({ name: 'carga_excepcional', default: false })
  cargaExcepcional: boolean;

  @Column({ type: 'enum', enum: ESTATUS_PROYECTO, default: 'REGISTRADO' })
  estatus: EstatusProyecto;

  @Column({ name: 'responsable_id', type: 'uuid', nullable: true })
  responsableId: string | null;

  @Column({ name: 'sistematizador_id', type: 'uuid', nullable: true })
  sistematizadorId: string | null;

  @Column({ name: 'geom_fuente', default: 'ESTIMADO' })
  geomFuente: string;

  @Column({ default: 1 })
  version: number;

  @Column({ name: 'creado_por', type: 'uuid', nullable: true })
  creadoPor: string | null;
}
