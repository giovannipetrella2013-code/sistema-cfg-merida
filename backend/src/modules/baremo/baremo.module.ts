import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { Injectable, Module, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { Alcance, AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';
import { ScopeService } from '../../common/scope.service';
import {
  normalizarVariablesSheet,
  type VariableSheetValorada,
} from './variables-catalog';

export const VALORES_BAREMO = ['0%', '5%', '10%', 'Control', 'Opcional', 'No aplica'] as const;

export type ValorBaremo = (typeof VALORES_BAREMO)[number];

export class BaremoValoresDto {
  @IsOptional() @IsIn(VALORES_BAREMO) convenio_financiamiento?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_comision_contrataciones?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_asamblea_postulacion?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) rif_obpp?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_constitutiva_estructuras?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) certificado_situr?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) cedulas_voceros?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) referencia_bancaria?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_totalizacion_cne?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_conformidad_cfg?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) ficha_descriptiva?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) informe_contraloria?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) informe_rendicion_obpp?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_asamblea_rendicion?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_rendicion_circuito?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) registro_control_gastos?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) facturas_comprobantes?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) estado_cuenta_final?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) registro_fotografico_admin?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) registro_fotografico_ejecucion?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) acta_control_perceptivo?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) lista_beneficiarios?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) documento_notariado_vehiculos?: ValorBaremo;
  @IsOptional() @IsIn(VALORES_BAREMO) documento_registrado_inmueble?: ValorBaremo;
}

export function esValorBaremo(valor: unknown): valor is ValorBaremo {
  return typeof valor === 'string' && VALORES_BAREMO.includes(valor as ValorBaremo);
}

export function valoresBaremoValidos(valores: object | undefined | null) {
  return Object.fromEntries(
    Object.entries(valores ?? {}).filter(([clave, valor]) =>
      BAREMO_ITEMS.some((item) => item.key === clave) && esValorBaremo(valor),
    ),
  ) as Record<string, ValorBaremo>;
}

export function aplicarValoresBaremo<T extends { key: string; cumple: boolean }>(
  items: T[],
  valores: object | undefined | null,
): Array<T & { valor: ValorBaremo | null }> {
  const validos = valoresBaremoValidos(valores);
  return items.map((item) => {
    const valor = validos[item.key] ?? null;
    if (!valor) {
      return { ...item, valor: null };
    }
    return { ...item, valor, cumple: valor === '5%' || valor === '10%' };
  });
}

export interface BaremoItemDef {
  key: string;
  numero: string;
  nombre: string;
  fuente: string;
  seccion: 'FINANCIAMIENTO' | 'RENDICION';
  peso: number;
  tipo: 'PONDERADO' | 'CONTROL' | 'OPCIONAL';
  variables: string[];
}

export const BAREMO_ITEMS: BaremoItemDef[] = [
  { key: 'convenio_financiamiento', numero: '1', nombre: 'Convenio de financiamiento firmado por voceros(as) entre el CFG – Fondo de Compensación Interterritorial y la OBPP', fuente: 'Documento CFG', seccion: 'FINANCIAMIENTO', peso: 10, tipo: 'PONDERADO', variables: ['convenio_financiamiento', 'convenio'] },
  { key: 'acta_comision_contrataciones', numero: '1b', nombre: 'Acta de Conformación de la Comisión de Contrataciones (Compras)', fuente: 'Formato CFG', seccion: 'FINANCIAMIENTO', peso: 0, tipo: 'CONTROL', variables: ['acta_comision_contrataciones'] },
  { key: 'acta_asamblea_postulacion', numero: '2', nombre: 'Acta de Asamblea de Ciudadanas y Ciudadanos para postulación de proyectos por comuna o circuitos comunales', fuente: 'Formato Comunas', seccion: 'FINANCIAMIENTO', peso: 10, tipo: 'PONDERADO', variables: ['acta_asamblea_postulacion'] },
  { key: 'rif_obpp', numero: '3', nombre: 'Registro de Información Fiscal (RIF) de la OBPP', fuente: 'Documento Comuna', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['rif_obpp', 'rif_obpp_identificacion'] },
  { key: 'acta_constitutiva_estructuras', numero: '4', nombre: 'Acta Constitutiva de las Estructuras de Auto Gobierno de la Comuna', fuente: 'Documento Comunas', seccion: 'FINANCIAMIENTO', peso: 0, tipo: 'CONTROL', variables: ['acta_constitutiva_estructuras', 'acta_constitutiva_cc'] },
  { key: 'certificado_situr', numero: '5', nombre: 'Certificado de Registro de la OBPP ejecutora (Código SITUR)', fuente: 'Documento Comunas', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['certificado_situr', 'codigo_situr'] },
  { key: 'cedulas_voceros', numero: '6', nombre: 'Copia de cédula de los voceros responsables de la ejecución del proyecto', fuente: 'Documento Voceros', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['cedulas_voceros', 'cedulas_voceros_identificacion'] },
  { key: 'referencia_bancaria', numero: '7', nombre: 'Referencia bancaria de la OBPP', fuente: 'Documento Comuna', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['referencia_bancaria', 'certificacion_bancaria'] },
  { key: 'acta_totalizacion_cne', numero: '8', nombre: 'Acta de totalización Consulta Popular Nacional emitida por el CNE', fuente: 'Documento CNE', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['acta_totalizacion_cne'] },
  { key: 'acta_conformidad_cfg', numero: '9', nombre: 'Acta de Conformidad del CFG firmada por los Cinco Voceros Responsables', fuente: 'Formato CFG', seccion: 'FINANCIAMIENTO', peso: 0, tipo: 'CONTROL', variables: ['acta_conformidad_cfg'] },
  { key: 'ficha_descriptiva', numero: '10', nombre: 'Ficha descriptiva del proyecto', fuente: 'Formato CFG', seccion: 'FINANCIAMIENTO', peso: 5, tipo: 'PONDERADO', variables: ['ficha_descriptiva'] },
  { key: 'informe_contraloria', numero: '11', nombre: 'Informe de Contraloría por parte de la OBPP', fuente: 'Documento de Sistema CFG', seccion: 'RENDICION', peso: 5, tipo: 'PONDERADO', variables: ['informe_contraloria_obpp', 'informe_contraloria_legado'] },
  { key: 'informe_rendicion_obpp', numero: '12', nombre: 'Informe de Rendición por parte de la OBPP', fuente: 'Documento de Sistema CFG', seccion: 'RENDICION', peso: 5, tipo: 'PONDERADO', variables: ['informe_rendicion_obpp', 'rendicion'] },
  { key: 'acta_asamblea_rendicion', numero: '13', nombre: 'Acta de Asamblea de Ciudadanas y Ciudadanos relativa a la rendición de cuentas de la OBPP ante la comunidad', fuente: 'Formato CFG', seccion: 'RENDICION', peso: 10, tipo: 'PONDERADO', variables: ['acta_asamblea_rendicion', 'rendicion_consejo_comunal'] },
  { key: 'acta_rendicion_circuito', numero: '13b', nombre: 'Acta de Rendición ante el Circuito Comunal (solo si no existe Comuna)', fuente: 'Opcional', seccion: 'RENDICION', peso: 0, tipo: 'OPCIONAL', variables: ['acta_rendicion_circuito', 'rendicion_circuito_comunal_legado'] },
  { key: 'registro_control_gastos', numero: '14', nombre: 'Registro de Control de Gastos realizados por la OBPP para la ejecución del proyecto', fuente: 'Formato Contraloría', seccion: 'RENDICION', peso: 5, tipo: 'PONDERADO', variables: ['registro_control_gastos'] },
  { key: 'facturas_comprobantes', numero: '15', nombre: 'Facturas fiscales, estados de cuenta y/o comprobantes de pagos realizados', fuente: 'Documentos de la Comuna', seccion: 'RENDICION', peso: 10, tipo: 'PONDERADO', variables: ['facturas_comprobantes', 'copias_facturas'] },
  { key: 'estado_cuenta_final', numero: '15b', nombre: 'Estado de Cuenta Final del Financiamiento', fuente: 'Control', seccion: 'RENDICION', peso: 0, tipo: 'CONTROL', variables: ['estado_cuenta_final', 'estado_cuenta_final_legado'] },
  { key: 'registro_fotografico_admin', numero: '16', nombre: 'Registro Fotográfico Administrativo (Firma de Convenio, Cartel de Invitación y Asamblea de Rendición de Cuentas)', fuente: 'Documentos de la Comuna', seccion: 'RENDICION', peso: 0, tipo: 'CONTROL', variables: ['registro_fotografico_admin'] },
  { key: 'registro_fotografico_ejecucion', numero: '17', nombre: 'Registro fotográfico de la ejecución del proyecto (antes, durante y después)', fuente: 'Documentos de la Comuna', seccion: 'RENDICION', peso: 5, tipo: 'PONDERADO', variables: ['registro_fotografico_ejecucion'] },
  { key: 'acta_control_perceptivo', numero: '18', nombre: 'Acta de Control Perceptivo', fuente: 'Formato Contraloría', seccion: 'RENDICION', peso: 10, tipo: 'PONDERADO', variables: ['acta_control_perceptivo'] },
  { key: 'lista_beneficiarios', numero: '19', nombre: 'Lista de Beneficiarios con cédula y teléfono (cuando aplique)', fuente: 'Opcional', seccion: 'RENDICION', peso: 0, tipo: 'OPCIONAL', variables: ['lista_beneficiarios', 'lista_beneficiarios_legado'] },
  { key: 'documento_notariado_vehiculos', numero: '19b', nombre: 'Documento notariado de compraventa de vehículos (cuando aplique)', fuente: 'Opcional', seccion: 'RENDICION', peso: 0, tipo: 'OPCIONAL', variables: ['documento_notariado_vehiculos'] },
  { key: 'documento_registrado_inmueble', numero: '19c', nombre: 'Documento registrado de compra de inmueble (cuando aplique)', fuente: 'Opcional', seccion: 'RENDICION', peso: 0, tipo: 'OPCIONAL', variables: ['documento_registrado_inmueble'] },
];

export function clasificarBaremo(porcentaje: number): { estatus: string; etiqueta: string; color: string; accion: string } {
  if (porcentaje >= 100) return { estatus: 'COMPLETO', etiqueta: 'Expediente Completo', color: 'emerald', accion: 'Cierre formal del proyecto.' };
  if (porcentaje >= 80) return { estatus: 'APROBADO', etiqueta: 'Aprobado', color: 'green', accion: 'Se puede proceder al cierre del proyecto siempre que se verifique el cumplimiento de la documentación de mayor relevancia.' };
  if (porcentaje >= 50) return { estatus: 'EN_PROCESO', etiqueta: 'En proceso de regularización', color: 'amber', accion: 'Se otorga una prórroga para consignar los documentos faltantes.' };
  return { estatus: 'ALERTA', etiqueta: 'Alerta / Rechazado', color: 'red', accion: 'Insuficiencia grave de soportes o retraso severo en la documentación. Requiere revisión inmediata.' };
}

@Injectable()
export class BaremoService {
  constructor(private readonly dataSource: DataSource, private readonly scope: ScopeService) {}

  private assertAlcance(alcance: Alcance, municipioId: number, salaId: string | null): void {
    if (alcance.bloqueado) throw new ForbiddenException('Su usuario no tiene alcance territorial configurado');
    if (alcance.municipioId !== null && alcance.municipioId !== municipioId) throw new ForbiddenException('El proyecto está fuera de su municipio');
    if (alcance.salaIds.length > 0 && (!salaId || !alcance.salaIds.includes(salaId))) throw new ForbiddenException('El proyecto no está asignado a su Sala de Gobierno');
  }

  async obtener(user: AuthUser, proyectoId: string) {
    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT id, codigo, nombre, municipio_id, sala_id, datos_formato FROM sigmpp.proyecto WHERE id = $1`,
      [proyectoId],
    );
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);

    const filas: Array<{ item_key: string; cumple: boolean; observacion: string | null; actualizado_en: string }> =
      await this.dataSource.query(
        `SELECT item_key, cumple, observacion, actualizado_en FROM sigmpp.proyecto_baremo_item WHERE proyecto_id = $1`,
        [proyectoId],
      );
    const map = new Map(filas.map((f) => [f.item_key, f]));

    const items = aplicarValoresBaremo(
      BAREMO_ITEMS.map((def) => {
        const row = map.get(def.key);
        return { ...def, cumple: row?.cumple ?? false, observacion: row?.observacion ?? null, actualizado_en: row?.actualizado_en ?? null };
      }),
      proyecto.datos_formato?.baremo_valores,
    );

    return {
      proyecto: { id: proyecto.id, codigo: proyecto.codigo, nombre: proyecto.nombre },
      items,
      resumen: resumenBaremo(items),
      valores: valoresBaremoValidos(proyecto.datos_formato?.baremo_valores),
    };
  }

  async guardar(
    user: AuthUser,
    proyectoId: string,
    items: Array<{ key: string; cumple?: boolean; observacion?: string | null }>,
    valores?: object,
  ) {
    if (user.rol !== 'ADMIN_CFG' && user.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('No tiene permisos para editar el baremo');
    }

    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT id, municipio_id, sala_id FROM sigmpp.proyecto WHERE id = $1`,
      [proyectoId],
    );
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);

    const validKeys = new Set(BAREMO_ITEMS.map((i) => i.key));
    const filtrados = (items || []).filter((i) => i && validKeys.has(i.key));
    const valoresValidos = valoresBaremoValidos(valores);

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      if (Object.keys(valoresValidos).length > 0) {
        await manager.query(
          `UPDATE sigmpp.proyecto
              SET datos_formato = jsonb_set(
                    COALESCE(datos_formato, '{}'::jsonb),
                    '{baremo_valores}',
                    COALESCE(datos_formato->'baremo_valores', '{}'::jsonb) || $2::jsonb,
                    true)
            WHERE id = $1`,
          [proyectoId, JSON.stringify(valoresValidos)],
        );
      }
      for (const item of filtrados) {
        await manager.query(
          `INSERT INTO sigmpp.proyecto_baremo_item (proyecto_id, item_key, cumple, observacion, actualizado_por, actualizado_en)
           VALUES ($1, $2, $3, $4, $5, now())
           ON CONFLICT (proyecto_id, item_key) DO UPDATE
             SET cumple = EXCLUDED.cumple,
                 observacion = EXCLUDED.observacion,
                 actualizado_por = EXCLUDED.actualizado_por,
                 actualizado_en = now()`,
          [proyectoId, item.key, Boolean(item.cumple), item.observacion?.trim() || null, user.sub],
        );
      }
    });

    return this.obtener(user, proyectoId);
  }
}

export class GuardarBaremoItemDto {
  @IsString()
  @IsIn(BAREMO_ITEMS.map((item) => item.key))
  key!: string;

  @IsOptional()
  @IsBoolean()
  cumple?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observacion?: string | null;
}

export class GuardarBaremoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GuardarBaremoItemDto)
  items!: GuardarBaremoItemDto[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => BaremoValoresDto)
  baremo_valores?: BaremoValoresDto;
}

@Controller('proyectos')
class BaremoController {
  constructor(private readonly service: BaremoService) {}

  @Get(':id/baremo')
  obtener(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.obtener(user, id);
  }

  @Put(':id/baremo')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  @AuditActivity({ module: 'baremo', action: 'BAREMO_ACTUALIZADO', detail: 'Actualización del baremo de un proyecto' })
  guardar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GuardarBaremoDto,
  ) {
    return this.service.guardar(user, id, body.items || [], body.baremo_valores);
  }
}

@Module({
  controllers: [BaremoController],
  providers: [BaremoService],
})
export class BaremoModule {}
export type BaremoCampo = { campo: string; valor: string };

export function resumenBaremo(items: Array<{ tipo: BaremoItemDef['tipo']; peso: number; cumple: boolean }>) {
  const ponderados = items.filter((i) => i.tipo === 'PONDERADO');
  const pesoTotal = ponderados.reduce((a, b) => a + b.peso, 0);
  const pesoCumplido = ponderados.filter((i) => i.cumple).reduce((a, b) => a + b.peso, 0);
  const porcentaje = pesoTotal ? Math.round((pesoCumplido / pesoTotal) * 1000) / 10 : 0;
  const clasificacion = clasificarBaremo(porcentaje);
  const controles = items.filter((i) => i.tipo === 'CONTROL');
  return {
    peso_total: pesoTotal,
    peso_cumplido: pesoCumplido,
    porcentaje,
    ...clasificacion,
    controles_total: controles.length,
    controles_cumplidos: controles.filter((i) => i.cumple).length,
    items_cumplidos: items.filter((i) => i.cumple).length,
    items_total: items.length,
  };
}

function inferirCumplimientoBaremo(
  def: BaremoItemDef,
  variables: VariableSheetValorada[],
  ctx: { convenio?: string; rendicion?: string },
): boolean {
  const marcados = new Set(variables.filter((v) => v.marcado).map((v) => v.key));
  if (def.variables.some((key) => marcados.has(key))) return true;
  if (def.key === 'convenio_financiamiento' && ['SI', 'SÍ', 'X', 'TRUE', '1'].includes((ctx.convenio || '').trim().toUpperCase())) return true;
  if (def.key === 'informe_rendicion_obpp' && ['SI', 'SÍ', 'X', 'TRUE', '1'].includes((ctx.rendicion || '').trim().toUpperCase())) return true;
  return false;
}

export function calcularBaremoDesdeCampos(
  campos: BaremoCampo[] = [],
  ctx: { convenio?: string; rendicion?: string } = {},
) {
  const variables = normalizarVariablesSheet(campos);
  const items = BAREMO_ITEMS.map((def) => ({
    ...def,
    cumple: inferirCumplimientoBaremo(def, variables, ctx),
    observacion: null as string | null,
    actualizado_en: null as string | null,
  }));
  return { items, resumen: resumenBaremo(items) };
}
