# 🔍 Diagnóstico: Respuestas de WhatsApp (OpenWA)

## 📋 PROBLEMA

Los mensajes de confirmación automática no se envían cuando un paciente responde al recordatorio.

El proveedor actual es **OpenWA** (`https://openwa.nagotartech.com`). Las respuestas llegan por webhook a `POST /api/webhook/whatsapp`.

---

## ✅ PASOS PARA DIAGNOSTICAR

### 1️⃣ Verificar configuración de OpenWA

Abre en el navegador con la sesión iniciada:

```
https://rodrigoulloakine.netlify.app/api/diagnostico
https://rodrigoulloakine.netlify.app/api/whatsapp/diagnostico
https://rodrigoulloakine.netlify.app/api/webhook/diagnostico
```

Deben indicar:

- Configuración OpenWA presente (`OPENWA_API_KEY` y `OPENWA_SESSION_ID`, o claves `openwa_*` en `configuraciones`).
- `modoTest: false` (producción).
- Estadísticas de recordatorios y últimos envíos.

### 2️⃣ Verificar variables/credenciales

En `.env.local` y en Netlify:

```env
OPENWA_BASE_URL=https://openwa.nagotartech.com
OPENWA_API_KEY=owa_k1_...
OPENWA_SESSION_ID=uuid-de-la-sesion
OPENWA_WEBHOOK_SECRET=secreto-opcional
WHATSAPP_TEST_MODE=false
```

También se pueden guardar en **Configuración → WhatsApp → Gestionar Proveedores** (prioridad sobre env).

Para comprobar la sesión directamente:

```bash
curl "https://openwa.nagotartech.com/api/sessions" \
  -H "X-API-Key: $OPENWA_API_KEY"
```

La sesión debe aparecer con `"status": "ready"` y su `id` debe coincidir con `OPENWA_SESSION_ID`.

### 3️⃣ Verificar el webhook en OpenWA

```bash
curl "https://openwa.nagotartech.com/api/webhooks" \
  -H "X-API-Key: $OPENWA_API_KEY"
```

Debe existir un webhook activo para la sesión del kinesiólogo con:

- `url`: `https://rodrigoulloakine.netlify.app/api/webhook/whatsapp`
- `events`: incluye `message.received`

### 4️⃣ Probar manualmente

Para probar la lógica de respuesta con una cita existente (solo requiere sesión en la app):

```
GET /api/webhook/test?citaId=3&accion=confirmar
```

Esto cambia el estado de la cita directamente; no simula la firma del webhook.

Para simular una entrega de OpenWA sin enviar WhatsApp real, puedes hacer un POST a `/api/webhook/whatsapp` con el formato de entrega:

```json
{
  "event": "message.received",
  "timestamp": "2026-02-02T10:00:00.000Z",
  "sessionId": "uuid-de-la-sesion",
  "idempotencyKey": "msg_uuid_3EB0ABC123_webhookId",
  "deliveryId": "dlv_1234",
  "data": {
    "id": "true_56912345678@c.us_3EB0ABC123",
    "from": "56912345678@c.us",
    "body": "confirmar",
    "type": "text",
    "fromMe": false
  }
}
```

Si `OPENWA_WEBHOOK_SECRET` está definido, debes enviar el header `X-OpenWA-Signature: sha256=<hmac-sha256 del body crudo>`. Sin el secreto configurado, el POST se acepta sin firma.

### 5️⃣ Ver logs del servidor

Con el servidor corriendo (`pnpm run dev`), al llegar una respuesta deberías ver logs como:

```
📩 OpenWA: evento=message.received, msg=true_569...@c.us_...
📱 De 569...: "confirmar"
✅ Recordatorio #... para cita #...
🧠 Intención: CONFIRMAR (...)
✅ Cita #... CONFIRMADA
```

---

## 🐛 PROBLEMAS COMUNES

### ❌ "No hay recordatorio pendiente"
**Causa:** el teléfono del paciente no coincide con el `telefono` guardado en el recordatorio, o el recordatorio ya tiene respuesta/no está en `estado = 'enviado'`, o tiene más de 48 h.
**Solución:**
1. Confirma el número real del paciente en la ficha.
2. El sistema busca por los últimos 8 dígitos del teléfono.
3. Si el paciente respondió citando el mensaje, `data.quotedMessage.id` debe coincidir con `recordatorios.mensaje_id`.

### ❌ "Webhook rechazado: firma OpenWA inválida"
**Causa:** `OPENWA_WEBHOOK_SECRET` no coincide con el secreto del webhook en OpenWA.
**Solución:** usa el mismo valor en ambos lados; recuerda que la firma se calcula sobre el body crudo exacto.

### ❌ "Evento OpenWA ignorado"
**Causa:** el POST llegó con un evento distinto de `message.received`, o el mensaje es propio (`fromMe`), está revocado/enmascarado, o no tiene texto.
**Solución:** revisa `events` del webhook en OpenWA.

### ❌ "OpenWA no está configurado"
**Causa:** faltan `OPENWA_API_KEY` o `OPENWA_SESSION_ID` y no hay valores en `configuraciones`.
**Solución:** guarda las credenciales en Configuración → WhatsApp o en las variables de entorno.

### ❌ Mensaje de respuesta no se envía
**Causa:** la sesión no está `ready` o la API key no tiene permisos.
**Solución:** revisa `GET /api/sessions/{sessionId}` y el rol de la key (`operator` mínimo). Los errores de envío quedan en `recordatorios.error_respuesta` y se pueden reintentar con `GET /api/webhook/whatsapp/enviar-respuesta`.

---

## 🧪 MODO DE PRUEBA

```env
WHATSAPP_TEST_MODE=true
```

Con el modo activo, el sistema usa `TestProvider`: los mensajes se muestran en logs y NO se envían realmente. En producción debe estar en `false`.

---

## 📞 SOPORTE

1. Revisa los diagnósticos anteriores.
2. Revisa los logs del servidor al recibir la respuesta.
3. Verifica el webhook en el panel de OpenWA.
4. Contacta al desarrollador: Thomas Landeros — Nagotar Tech SPA.

---

## ✅ CHECKLIST RÁPIDO

- [ ] `OPENWA_BASE_URL`, `OPENWA_API_KEY`, `OPENWA_SESSION_ID` configurados
- [ ] Sesión en estado `ready`
- [ ] `WHATSAPP_TEST_MODE=false` en producción
- [ ] Webhook activo con `message.received` apuntando a `/api/webhook/whatsapp`
- [ ] `OPENWA_WEBHOOK_SECRET` coincide si está configurado
- [ ] Paciente con teléfono registrado
- [ ] Recordatorio enviado en las últimas 48 h y sin respuesta previa
