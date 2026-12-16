import type { Config } from "@netlify/functions";

// FUNCIÓN DESACTIVADA: el webhook /api/webhook/whatsapp procesa en tiempo real
// los mensajes entrantes de OpenWA. Esta función era necesaria solo cuando el
// proveedor exigía polling de la cola de notificaciones.
export default async (req: Request) => {
  return new Response(JSON.stringify({ 
    success: true,
    message: 'Función desactivada - El webhook procesa respuestas automáticamente',
    info: 'Las respuestas de OpenWA se procesan en tiempo real vía webhook'
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

// Desactivar el schedule comentándolo
// export const config: Config = {
//   schedule: "*/1 * * * *", // Desactivado - no es necesario con webhook
// };
