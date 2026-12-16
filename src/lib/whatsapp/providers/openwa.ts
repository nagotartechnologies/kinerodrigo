// Proveedor OpenWA (gateway propio de WhatsApp, API REST con X-API-Key)
import db from '@/lib/db';
import {
  WhatsAppProvider,
  SendMessageParams,
  SendMessageResponse,
  cleanPhoneNumber,
} from './base';

const BASE_URL_POR_DEFECTO = 'https://openwa.nagotartech.com';
const TIMEOUT_MS = 15000;

interface CredencialesOpenWA {
  apiKey: string;
  sessionId: string;
  baseUrl: string;
}

// OpenWA devuelve errores con `message` string o array de validaciones
async function leerErrorOpenWA(response: Response): Promise<string> {
  const texto = await response.text().catch(() => '');
  if (!texto) return `HTTP ${response.status}`;
  try {
    const data = JSON.parse(texto);
    const mensaje = Array.isArray(data.message) ? data.message.join('; ') : data.message;
    if (mensaje) return `${response.status}: ${mensaje}`;
  } catch {
    // Respuesta no JSON: se muestra el texto plano
  }
  return `${response.status}: ${texto}`;
}

export class OpenWAProvider implements WhatsAppProvider {
  name = 'OpenWA';

  // La configuración guardada desde la UI tiene prioridad; env es respaldo
  private async getConfig(clave: string, defaultValue: string = ''): Promise<string> {
    try {
      const config: any = await db.prepare('SELECT valor FROM configuraciones WHERE clave = ?').get(clave);
      return config?.valor || defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private async getCredentials(): Promise<CredencialesOpenWA> {
    const [apiKeyDb, sessionIdDb, baseUrlDb] = await Promise.all([
      this.getConfig('openwa_api_key', ''),
      this.getConfig('openwa_session_id', ''),
      this.getConfig('openwa_base_url', ''),
    ]);
    return {
      apiKey: apiKeyDb || process.env.OPENWA_API_KEY || '',
      sessionId: sessionIdDb || process.env.OPENWA_SESSION_ID || '',
      baseUrl: (baseUrlDb || process.env.OPENWA_BASE_URL || BASE_URL_POR_DEFECTO).replace(/\/+$/, ''),
    };
  }

  async isConfigured(): Promise<boolean> {
    const { apiKey, sessionId } = await this.getCredentials();
    return !!(apiKey && sessionId);
  }

  async sendMessage({ phone, message }: SendMessageParams): Promise<SendMessageResponse> {
    const { apiKey, sessionId, baseUrl } = await this.getCredentials();

    if (!apiKey || !sessionId) {
      throw new Error('OpenWA no está configurado');
    }

    const chatId = `${cleanPhoneNumber(phone)}@c.us`;
    const url = `${baseUrl}/api/sessions/${encodeURIComponent(sessionId)}/messages/send-text`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({ chatId, text: message }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = await leerErrorOpenWA(response);
        throw new Error(`Error al enviar mensaje de WhatsApp (OpenWA): ${error}`);
      }

      const result = await response.json().catch(() => ({}));

      return {
        idMessage: String(result.messageId || `OPENWA_${Date.now()}`),
        provider: this.name,
      };
    } catch (error: any) {
      if (error.name === 'AbortError') {
        throw new Error(`Timeout al enviar mensaje de WhatsApp (OpenWA) - ${TIMEOUT_MS / 1000}s`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
