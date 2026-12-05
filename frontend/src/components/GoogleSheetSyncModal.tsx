import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { api, apiError } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  onSynced?: () => void;
}

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  try {
    var body = e.postData.contents;
    var data = JSON.parse(body);
    var props = PropertiesService.getScriptProperties();
    var secreto = props.getProperty('SECRETO_WEBHOOK') || '';
    var marca = cabecera(e, 'X-Timestamp');
    var nonce = cabecera(e, 'X-Nonce');
    var firma = cabecera(e, 'X-Firma');
    var idempotencia = cabecera(e, 'X-Idempotencia');
    if (!secreto || !marca || !nonce || !firma || !idempotencia) {
      return respuesta(401, { status: 'sin_firma' });
    }
    var esperada = aHex(Utilities.computeHmacSha256Signature(marca + '.' + nonce + '.' + body, secreto));
    if (!iguales(esperada, firma)) return respuesta(401, { status: 'firma_invalida' });
    var claveIdem = 'idem_' + idempotencia;
    var visto = props.getProperty(claveIdem);
    if (visto && Date.now() - Number(visto) < 600000) {
      return respuesta(200, { status: 'idempotente' });
    }
    props.setProperty(claveIdem, String(Date.now()));

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var valores = sheet.getDataRange().getValues();
    var headers = valores[0];
    var colCodigo = -1;
    for (var h = 0; h < headers.length; h++) {
      if (normaliza(headers[h]) === 'CODIGO') { colCodigo = h; break; }
    }
    var registros = data.registros || (data.CAMPOS ? [data] : []);
    var actualizados = 0;
    var agregados = 0;
    for (var r = 0; r < registros.length; r++) {
      var registro = registros[r];
      var porCabecera = mapaCampos(registro.CAMPOS || []);
      var codigo = normaliza(registro.CODIGO || porCabecera['CODIGO'] || '');
      var fila = -1;
      for (var i = 1; i < valores.length; i++) {
        if (normaliza(valores[i][colCodigo]) === codigo) { fila = i; break; }
      }
      if (fila === -1) {
        sheet.appendRow(headers.map(function (cabecera) { return porCabecera[normaliza(cabecera)] || ''; }));
        agregados += 1;
      } else {
        for (var c = 0; c < headers.length; c++) {
          var valor = porCabecera[normaliza(headers[c])];
          if (valor !== undefined) sheet.getRange(fila + 1, c + 1).setValue(valor);
        }
        actualizados += 1;
      }
    }
    return respuesta(200, { status: 'ok', actualizados: actualizados, agregados: agregados });
  } catch (err) {
    return respuesta(500, { status: 'error' });
  }
}

function cabecera(e, nombre) {
  return e.headers[nombre] || e.headers[nombre.toLowerCase()] || '';
}

function mapaCampos(campos) {
  var mapa = {};
  for (var i = 0; i < campos.length; i++) mapa[normaliza(campos[i].campo)] = campos[i].valor;
  return mapa;
}

function normaliza(texto) {
  return String(texto || '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function aHex(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function iguales(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function respuesta(codigo, cuerpo) {
  return ContentService.createTextOutput(JSON.stringify(cuerpo)).setMimeType(ContentService.MimeType.JSON);
}`;

export function GoogleSheetSyncModal({ open, onClose, onSynced }: Props) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [sheetUrl, setSheetUrl] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      api
        .get<{ webhook_url: string; sheet_url: string }>('/google-sheet/config')
        .then((res) => {
          setWebhookUrl(res.data.webhook_url || '');
          setSheetUrl(res.data.sheet_url || '');
        })
        .catch(() => {});
    }
  }, [open]);

  if (!open) return null;

  async function guardarWebhook(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    setMensaje(null);
    try {
      await api.post('/google-sheet/config', { url: webhookUrl });
      setMensaje('URL de webhook guardada con éxito.');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setGuardando(false);
    }
  }

  async function forzarSincronizacion() {
    setSincronizando(true);
    setError(null);
    setMensaje(null);
    try {
      const res = await api.post<{ total: number; overrides_enviados: number; webhook_estado: string; mensaje: string }>('/google-sheet/sincronizar');
      setMensaje(`¡Sincronización exitosa! ${res.data.total} expedientes leídos y ${res.data.overrides_enviados} cambios enviados a la hoja (${res.data.webhook_estado}).`);
      if (onSynced) onSynced();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSincronizando(false);
    }
  }

  function copiarCodigo() {
    navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cfg-800 text-gold">
              <FileSpreadsheet size={18} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-cfg-900">Sincronización y Edición con Google Sheet</h3>
              <p className="text-[11px] text-slate-500">Configuración de lectura y escritura bidireccional</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </header>

        <div className="scrollbar-thin flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {mensaje && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800 font-medium">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>{mensaje}</span>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700 font-medium">
              {error}
            </div>
          )}

          {/* Estado de Lectura */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-cfg-900">1. Lectura en Tiempo Real del Google Sheet Oficial</p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  El sistema consulta los 1.831 expedientes publicados en formato CSV desde la hoja de cálculo oficial de
                  la Sala del CFG.
                </p>
                {sheetUrl && (
                  <a
                    href={sheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-cfg-700 underline hover:text-cfg-900"
                  >
                    <span>Ver hoja de cálculo publicada en Google Sheets</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={forzarSincronizacion}
                disabled={sincronizando}
                className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
              >
                <RefreshCw size={12} className={sincronizando ? 'animate-spin' : ''} />
                <span>{sincronizando ? 'Sincronizando...' : 'Recargar datos ahora'}</span>
              </button>
            </div>
          </div>

          {/* Escritura Bidireccional Webhook */}
          <form onSubmit={guardarWebhook} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
            <div>
              <p className="font-bold text-cfg-900">2. Escritura Bidireccional (Google Apps Script Web App)</p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Al editar un expediente, los cambios se envían primero al Google Sheet a través de esta URL; la base de
                datos conserva solo una copia. La hoja es la fuente de verdad.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-800 focus:border-cfg-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={guardando}
                className="flex items-center gap-1 rounded-lg bg-cfg-800 px-3 py-2 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
              >
                {guardando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                <span>Guardar URL</span>
              </button>
            </div>
          </form>

          {/* Snippet para Google Apps Script */}
          <div className="rounded-xl border border-slate-200 bg-slate-900 p-3.5 text-slate-200">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <p className="font-bold text-gold text-xs">Instrucciones para Apps Script (2 minutos):</p>
              <button
                type="button"
                onClick={copiarCodigo}
                className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
              >
                {copiado ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                <span>{copiado ? 'Código Copiado' : 'Copiar Código'}</span>
              </button>
            </div>
            <ol className="mt-2 list-decimal list-inside space-y-1 text-[11px] text-slate-300">
              <li>Abra su Google Sheet en el navegador.</li>
              <li>Haga clic en <strong>Extensiones → Apps Script</strong>.</li>
              <li>Pegue el código que copia con el botón de arriba.</li>
              <li>
                En <strong>Proyectos → Propiedades de script</strong>, configure <code>SECRETO_WEBHOOK</code> con el mismo
                valor de <code>GOOGLE_SHEET_WEBHOOK_SECRET</code> del servidor.
              </li>
              <li>
                Haga clic en <strong>Implementar → Nueva implementación → Tipo: Aplicación web</strong>.
              </li>
              <li>
                En <em>"Quién tiene acceso"</em> seleccione <strong>"Cualquier usuario"</strong> y copie la URL resultante.
              </li>
              <li>Pegue esa URL en el campo de arriba y haga clic en Guardar URL.</li>
            </ol>
          </div>
        </div>

        <footer className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
}
