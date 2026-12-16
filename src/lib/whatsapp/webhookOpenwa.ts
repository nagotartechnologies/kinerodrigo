// Utilidades para el webhook de OpenWA (v0.30.x):
// entrega { event, timestamp, sessionId, idempotencyKey, deliveryId, data }
// y firma opcional HMAC-SHA256 en el header X-OpenWA-Signature.
import { createHmac, timingSafeEqual } from 'crypto';

export const EVENTO_MENSAJE_RECIBIDO = 'message.received';

export interface EntregaOpenWA {
  event: string;
  sessionId?: unknown;
  idempotencyKey?: unknown;
  data: Record<string, unknown>;
}

export interface MensajeEntranteOpenWA {
  telefono: string;
  texto: string;
  idMensaje: string;
  idCitado: string;
}

export function esEntregaOpenWA(valor: unknown): valor is EntregaOpenWA {
  if (!valor || typeof valor !== 'object') return false;
  const body = valor as Record<string, unknown>;
  return typeof body.event === 'string' && !!body.data && typeof body.data === 'object';
}

// Compara en tiempo constante la firma "sha256=<hex>" del cuerpo crudo
export function verificarFirmaOpenWA(cuerpoCrudo: string, firma: string | null, secreto: string): boolean {
  if (!firma || !secreto) return false;
  const esperada = `sha256=${createHmac('sha256', secreto).update(cuerpoCrudo, 'utf8').digest('hex')}`;
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

function extraerTelefono(data: Record<string, unknown>): string {
  const candidato = [data.senderPhone, data.from, data.chatId]
    .find((valor) => typeof valor === 'string' && valor.trim());
  if (typeof candidato !== 'string') return '';
  return candidato.split('@')[0].replace(/\D/g, '');
}

function extraerIdCitado(data: Record<string, unknown>): string {
  if (typeof data.quotedMessageId === 'string') return data.quotedMessageId;
  const citado = data.quotedMessage;
  if (citado && typeof citado === 'object') {
    const id = (citado as Record<string, unknown>).id;
    if (typeof id === 'string') return id;
  }
  return '';
}

// Devuelve null para eventos que no son un mensaje de texto entrante procesable
export function mensajeEntranteOpenWA(entrega: EntregaOpenWA): MensajeEntranteOpenWA | null {
  if (entrega.event !== EVENTO_MENSAJE_RECIBIDO) return null;

  const data = entrega.data;
  if (data.fromMe === true) return null;

  const tipo = typeof data.type === 'string' ? data.type : '';
  if (tipo === 'revoked' || tipo === 'masked') return null;

  const textoCrudo = typeof data.body === 'string' && data.body.trim()
    ? data.body
    : typeof data.caption === 'string'
      ? data.caption
      : '';
  const texto = textoCrudo.trim();
  if (!texto) return null;

  const telefono = extraerTelefono(data);
  if (!telefono) return null;

  const idMensaje = typeof data.id === 'string'
    ? data.id
    : typeof data.messageId === 'string'
      ? data.messageId
      : typeof entrega.idempotencyKey === 'string'
        ? entrega.idempotencyKey
        : '';

  return {
    telefono,
    texto,
    idMensaje,
    idCitado: extraerIdCitado(data),
  };
}
