import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { requireAuth } from '@/lib/auth';

// GET - Diagnóstico del sistema de webhooks y mensajes
export async function GET(request: Request) {
  const noAutorizado = await requireAuth(request);
  if (noAutorizado) return noAutorizado;

  try {
    // 1. Verificar configuración de OpenWA (configuraciones o variables de entorno)
    const configOpenwaFilas: any[] = await db.prepare(`
      SELECT clave, valor FROM configuraciones
      WHERE clave IN ('openwa_api_key', 'openwa_session_id', 'openwa_base_url')
    `).all();
    const configOpenwa: Record<string, string> = {};
    for (const fila of configOpenwaFilas) {
      if (fila.clave) configOpenwa[String(fila.clave)] = String(fila.valor || '');
    }
    const openwaApiKey = configOpenwa.openwa_api_key || process.env.OPENWA_API_KEY || '';
    const openwaSessionId = configOpenwa.openwa_session_id || process.env.OPENWA_SESSION_ID || '';
    const openwaBaseUrl = configOpenwa.openwa_base_url || process.env.OPENWA_BASE_URL || 'https://openwa.nagotartech.com';
    const openwaConfigured = !!(openwaApiKey && openwaSessionId);

    // 2. Verificar últimos recordatorios enviados
    const ultimosRecordatorios = await db.prepare(`
      SELECT 
        r.id,
        r.telefono,
        r.estado,
        r.respuesta,
        r.enviado_at,
        r.respuesta_at,
        c.id as cita_id,
        p.nombre as paciente_nombre
      FROM recordatorios r
      INNER JOIN citas c ON r.cita_id = c.id
      INNER JOIN pacientes p ON c.paciente_id = p.id
      ORDER BY r.enviado_at DESC
      LIMIT 10
    `).all();

    // 3. Verificar recordatorios pendientes de respuesta
    const pendientesRespuestaResult = await db.prepare(`
      SELECT COUNT(*) as total
      FROM recordatorios
      WHERE estado = 'enviado' AND respuesta IS NULL
    `).get();
    const pendientesRespuesta = { total: Number(pendientesRespuestaResult?.total || 0) };

    // 4. Verificar recordatorios con respuesta
    const conRespuestaResult = await db.prepare(`
      SELECT COUNT(*) as total
      FROM recordatorios
      WHERE respuesta IS NOT NULL
    `).get();
    const conRespuesta = { total: Number(conRespuestaResult?.total || 0) };

    // 5. Verificar configuración de OpenWA
    const envVars = {
      OPENWA_BASE_URL: openwaBaseUrl,
      OPENWA_API_KEY: openwaApiKey ? '✅ Configurado' : '❌ No configurado',
      OPENWA_SESSION_ID: openwaSessionId ? '✅ Configurado' : '❌ No configurado',
      WHATSAPP_TEST_MODE: process.env.WHATSAPP_TEST_MODE || 'false',
    };

    return NextResponse.json({
      success: true,
      diagnostico: {
        openwaConfigured,
        envVars,
        estadisticas: {
          ultimosRecordatorios: ultimosRecordatorios.length,
          pendientesRespuesta: pendientesRespuesta.total,
          conRespuesta: conRespuesta.total,
        },
        ultimosRecordatorios,
      },
      recomendaciones: [
        !openwaConfigured && '⚠️ OpenWA no está configurado. Verifica OPENWA_API_KEY y OPENWA_SESSION_ID (variables de entorno o Configuración → WhatsApp).',
        pendientesRespuesta.total > 0 && `📱 Hay ${pendientesRespuesta.total} recordatorios sin respuesta.`,
        conRespuesta.total === 0 && ultimosRecordatorios.length > 0 && '❌ Se han enviado recordatorios pero no hay respuestas. Verifica que el webhook esté configurado en OpenWA.',
      ].filter(Boolean),
    });
  } catch (error: any) {
    console.error('Error en diagnóstico:', error);
    return NextResponse.json({
      success: false,
      error: error.message,
    }, { status: 500 });
  }
}
