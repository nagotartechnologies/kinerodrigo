import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { requireAuth } from '@/lib/auth';

const OPENWA_BASE_URL_POR_DEFECTO = 'https://openwa.nagotartech.com';

export async function GET(request: Request) {
  const noAutorizado = await requireAuth(request);
  if (noAutorizado) return noAutorizado;

  try {
    // La configuración guardada en la app tiene prioridad sobre las variables de entorno
    const configFilas: any[] = await db.prepare(`
      SELECT clave, valor FROM configuraciones
      WHERE clave IN ('openwa_api_key', 'openwa_session_id', 'openwa_base_url')
    `).all();
    const config: Record<string, string> = {};
    for (const fila of configFilas) {
      if (fila.clave) config[String(fila.clave)] = String(fila.valor || '');
    }

    const openwa = {
      baseUrl: config.openwa_base_url || process.env.OPENWA_BASE_URL || OPENWA_BASE_URL_POR_DEFECTO,
      hasApiKey: !!(config.openwa_api_key || process.env.OPENWA_API_KEY),
      hasSessionId: !!(config.openwa_session_id || process.env.OPENWA_SESSION_ID),
      testMode: process.env.WHATSAPP_TEST_MODE === 'true',
    };

    const recordatoriosStats: any = await db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN respuesta IS NOT NULL THEN 1 ELSE 0 END) as con_respuesta,
        SUM(CASE WHEN respuesta IS NULL THEN 1 ELSE 0 END) as sin_respuesta,
        SUM(CASE WHEN respuesta = 'CONFIRMAR' THEN 1 ELSE 0 END) as confirmadas,
        SUM(CASE WHEN respuesta = 'CANCELAR' THEN 1 ELSE 0 END) as canceladas,
        SUM(CASE WHEN respuesta = 'REAGENDAR' THEN 1 ELSE 0 END) as reagendadas
      FROM recordatorios
    `).get();

    const ultimosRecordatorios = await db.prepare(`
      SELECT 
        r.id,
        r.cita_id,
        r.telefono,
        r.estado,
        r.respuesta,
        r.enviado_at,
        r.respuesta_at,
        c.fecha as cita_fecha,
        c.hora as cita_hora,
        c.estado as cita_estado,
        p.nombre as paciente_nombre
      FROM recordatorios r
      INNER JOIN citas c ON r.cita_id = c.id
      INNER JOIN pacientes p ON c.paciente_id = p.id
      ORDER BY r.enviado_at DESC
      LIMIT 5
    `).all();

    const citasPendientes = await db.prepare(`
      SELECT 
        c.id,
        c.fecha,
        c.hora,
        c.estado,
        p.nombre as paciente_nombre,
        p.telefono,
        (SELECT COUNT(*) FROM recordatorios WHERE cita_id = c.id) as recordatorios_enviados
      FROM citas c
      INNER JOIN pacientes p ON c.paciente_id = p.id
      WHERE c.estado IN ('pendiente', 'confirmada')
        AND c.fecha >= date('now')
      ORDER BY c.fecha, c.hora
      LIMIT 10
    `).all();

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      openwa: {
        configurado: openwa.hasApiKey && openwa.hasSessionId,
        baseUrl: openwa.baseUrl,
        modoTest: openwa.testMode,
      },
      estadisticas: {
        recordatorios: {
          total: recordatoriosStats.total || 0,
          conRespuesta: recordatoriosStats.con_respuesta || 0,
          sinRespuesta: recordatoriosStats.sin_respuesta || 0,
          confirmadas: recordatoriosStats.confirmadas || 0,
          canceladas: recordatoriosStats.canceladas || 0,
          reagendadas: recordatoriosStats.reagendadas || 0,
        },
      },
      ultimosRecordatorios,
      citasPendientes,
      recomendaciones: getRecomendaciones(openwa, recordatoriosStats),
    });
  } catch (error: any) {
    console.error('Error en diagnóstico:', error);
    return NextResponse.json({
      success: false,
      error: 'Error al obtener diagnóstico',
    }, { status: 500 });
  }
}

function getRecomendaciones(
  config: { hasApiKey: boolean; hasSessionId: boolean; testMode: boolean },
  stats: any
) {
  const recomendaciones = [];

  if (!config.hasApiKey || !config.hasSessionId) {
    recomendaciones.push({
      tipo: 'error',
      mensaje: 'OpenWA no está configurado. Configura OPENWA_API_KEY y OPENWA_SESSION_ID en Configuración → WhatsApp o en las variables de entorno.'
    });
  }

  if (config.testMode) {
    recomendaciones.push({
      tipo: 'warning',
      mensaje: 'Modo de prueba activado (WHATSAPP_TEST_MODE=true). Los mensajes no se envían realmente.'
    });
  }

  if (stats.total > 0 && stats.con_respuesta === 0) {
    recomendaciones.push({
      tipo: 'warning',
      mensaje: 'Se han enviado recordatorios pero no hay respuestas. Verifica que el webhook esté configurado correctamente en OpenWA.'
    });
  }

  if (stats.sin_respuesta > 10) {
    recomendaciones.push({
      tipo: 'info',
      mensaje: `Hay ${stats.sin_respuesta} recordatorios sin respuesta. Considera hacer seguimiento manual.`
    });
  }

  if (recomendaciones.length === 0) {
    recomendaciones.push({
      tipo: 'success',
      mensaje: 'Todo parece estar funcionando correctamente'
    });
  }

  return recomendaciones;
}
