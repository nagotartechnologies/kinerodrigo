# Configuración de Recordatorios por WhatsApp (OpenWA)

## 📱 Sistema de Recordatorios Automáticos

El sistema envía recordatorios de citas por WhatsApp y procesa automáticamente las respuestas de los pacientes (confirmar, cancelar o reagendar). El proveedor activo es **OpenWA**, el gateway propio de Nagotar Tech (`https://openwa.nagotartech.com`).

## 🔧 Configuración de OpenWA

### 1. Sesión de WhatsApp

Cada sesión de OpenWA corresponde a un número de WhatsApp conectado por QR. La sesión del kinesiólogo debe estar en estado `ready`.

```bash
curl "https://openwa.nagotartech.com/api/sessions" \
  -H "X-API-Key: $OPENWA_API_KEY"
```

Cada sesión devuelve su UUID (`id`), `name`, `status` y `phone`. El UUID es el `OPENWA_SESSION_ID` (no el nombre).

### 2. API Key

OpenWA autentica todas las rutas REST con el header `X-API-Key`. La key debe tener rol `operator` o `admin` (idealmente una key `operator` restringida a la sesión del kinesiólogo).

### 3. Variables de entorno o Configuración en la app

```env
OPENWA_BASE_URL=https://openwa.nagotartech.com
OPENWA_API_KEY=owa_k1_...
OPENWA_SESSION_ID=uuid-de-la-sesion
OPENWA_WEBHOOK_SECRET=secreto-opcional
WHATSAPP_TEST_MODE=false
```

También se pueden guardar desde **Configuración → WhatsApp → Gestionar Proveedores** (se almacenan en `configuraciones` como `openwa_base_url`, `openwa_api_key`, `openwa_session_id`). La configuración guardada tiene prioridad sobre las variables de entorno.

Si en producción quedó `whatsapp_provider = greenapi`, el sistema lo normaliza automáticamente a `openwa`.

### 4. Configurar Webhook

Registrar un webhook de la sesión apuntando a la app:

```bash
curl -X POST "https://openwa.nagotartech.com/api/sessions/$OPENWA_SESSION_ID/webhooks" \
  -H "X-API-Key: $OPENWA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://rodrigoulloakine.netlify.app/api/webhook/whatsapp",
    "events": ["message.received"]
  }'
```

Si se define `OPENWA_WEBHOOK_SECRET`, agregar `"secret": "<mismo valor>"` al crear el webhook. OpenWA enviará el header `X-OpenWA-Signature: sha256=<hmac>` calculado sobre el cuerpo crudo; el webhook de la app lo valida. Si la variable no está definida, se aceptan las entregas sin firma.

## 📋 Uso del Sistema

### Enviar Recordatorio

1. Abre el calendario de Citas.
2. Haz clic en una cita para editarla.
3. Usa el botón **WhatsApp** para enviar el recordatorio individual, o **Recordatorios** para el envío masivo del día.
4. El cron de Netlify envía los recordatorios automáticos cada 2 horas según `recordatorios_horas_antes` y `recordatorios_automaticos`.

### Mensaje Enviado al Paciente

La plantilla está en `configuraciones.whatsapp_mensaje_recordatorio` (editable en Configuración → WhatsApp):

```
🏥 RECORDATORIO DE CITA - {nombre_centro}

Hola {paciente},

Te recordamos tu cita programada:

📅 Fecha: {fecha}
🕐 Hora: {hora}
⏱️ Duración: {duracion} minutos
📋 Tipo: {tipo}

Por favor, responde con una de las siguientes opciones:

1️⃣ CONFIRMAR - Para confirmar tu asistencia
2️⃣ CANCELAR - Para cancelar la cita
3️⃣ REAGENDAR - Para cambiar la fecha/hora

¡Te esperamos! 💪
```

### Respuestas del Paciente

El paciente responde por WhatsApp (texto) y `detectarIntencion()` hace scoring con palabras y chilenismos:

| Respuesta | Acción | Mensaje automático |
|---|---|---|
| `CONFIRMAR` / `1` / "sí" / 👍 | Cita pasa a `confirmada` | Confirmación de la cita |
| `CANCELAR` / `2` / "no puedo" | Cita y sesión vinculada pasan a `cancelada`; se marca `cancelacion_tardia` si faltan menos de `cancelacion_horas_minimas` h | Confirmación de cancelación |
| `REAGENDAR` / `3` / "cambiar hora" | Cita pasa a `reagendar` (si `permitir_reagendar` está activo) | Mensaje con teléfono de contacto |
| No reconocida | Se envía un re-prompt una sola vez por recordatorio | Pide responder 1, 2 o 3 |

Cuando el paciente cancela o pide reagendar, también se avisa al profesional por WhatsApp (`notif_whatsapp`, `notif_whatsapp_telefono` o `telefono_contacto`).

## 📡 Endpoints OpenWA usados

| Acción | Método y ruta | Body |
|---|---|---|
| Enviar texto | `POST /api/sessions/{sessionId}/messages/send-text` | `{ "chatId": "56912345678@c.us", "text": "..." }` |
| Validar key | `POST /api/auth/validate` | Header `X-API-Key` |
| Listar sesiones | `GET /api/sessions` | Header `X-API-Key` |
| Health | `GET /api/health` | Público |

La respuesta de `send-text` es `201` con `{ messageId, timestamp }`. Nota: OpenWA simula typing antes de responder (hasta ~5 s), por eso el cliente usa timeout de 15 s.

## 📱 Formato de teléfono

`cleanPhoneNumber()` limpia espacios/guiones/`+`; si el número chileno viene sin código país (9 dígitos), agrega `56`. El `chatId` se arma como `<digitos>@c.us`.

## 🔍 Monitoreo y diagnóstico

- `GET /api/diagnostico`: estado de configuración OpenWA, estadísticas de recordatorios.
- `GET /api/whatsapp/diagnostico`: configuración de proveedor, plantillas y últimos recordatorios.
- `GET /api/webhook/diagnostico`: webhooks, recordatorios y recomendaciones.
- `GET /api/cron/diagnostico`: estado del cron, citas próximas y recordatorios.

## 🚨 Solución de Problemas

### Error: "OpenWA no está configurado"
- Verifica que `OPENWA_API_KEY` y `OPENWA_SESSION_ID` estén definidos (env o Configuración → WhatsApp → Gestionar Proveedores).
- Si usas la UI, guarda ambas credenciales y vuelve a probar.

### Error 401/403 de OpenWA
- La API Key es inválida, fue revocada o no tiene rol `operator`/`admin`.
- Si la key está restringida a sesiones (`allowedSessions`), confirma que el `OPENWA_SESSION_ID` esté incluido.

### Error 409/503 al enviar
- La sesión no está `ready` o el motor está reconectando. Revisa `GET /api/sessions/{sessionId}` o el panel de OpenWA.
- Un número reportado como no registrado en WhatsApp devuelve `400` en Baileys.

### No se reciben respuestas
- Verifica que exista un webhook activo en `GET /api/webhooks` apuntando a `https://rodrigoulloakine.netlify.app/api/webhook/whatsapp` con `events: ["message.received"]`.
- Revisa `GET /api/webhook/whatsapp/diagnostico` y `GET /api/webhook/diagnostico`.
- Si hay `OPENWA_WEBHOOK_SECRET`, debe coincidir exactamente con el secreto configurado en OpenWA.

### El paciente no tiene número de teléfono
- El recordatorio no se envía y el error queda visible en la cita/API. Edita el paciente y agrega su número.

## 📚 Documentación de referencia

- OpenWA: https://docs.open-wa.org
- Repositorio: https://github.com/rmyndharis/OpenWA
- API local del gateway: `https://openwa.nagotartech.com/api` (requiere `X-API-Key`)
