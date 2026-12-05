import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN_CFG',
  'CONSULTOR_ESTADAL',
  'CONSULTOR_MUNICIPAL',
  'CONSULTOR_COMUNAL',
  'COORDINADOR_MUNICIPAL',
  'RESPONSABLE_SALA',
  'SISTEMATIZADOR',
] as const;

export type Rol = (typeof ROLES)[number];

export const ROLES_CONSULTOR: Rol[] = [
  'CONSULTOR_ESTADAL',
  'CONSULTOR_MUNICIPAL',
  'CONSULTOR_COMUNAL',
];

@Entity({ name: 'usuario' })
export class Usuario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  email: string;

  @Column({ name: 'correo_recuperacion', type: 'varchar', nullable: true })
  correoRecuperacion: string | null;

  @Column({ name: 'correo_recuperacion_verificado_en', type: 'timestamptz', nullable: true })
  correoRecuperacionVerificadoEn: Date | null;

  @Column({ name: 'password_hash' })
  passwordHash: string;

  @Column({ type: 'enum', enum: ROLES })
  rol: Rol;

  @Column({ name: 'persona_id', type: 'uuid', nullable: true })
  personaId: string | null;

  @Column({ name: 'municipio_id', type: 'smallint', nullable: true })
  municipioId: number | null;

  @Column({ default: true })
  activo: boolean;

  @Column({ name: 'ultimo_acceso', type: 'timestamptz', nullable: true })
  ultimoAcceso: Date | null;
}
