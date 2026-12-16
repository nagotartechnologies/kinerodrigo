# 🔧 Diagnóstico de Webhook WhatsApp (OpenWA)

## Problema: Las citas no se confirman automáticamente

### ✅ Checklist de verificación

#### 1. Configuración de OpenWA

```env
OPENWA_BASE_URL=https://openwa.nagotartech.com
OPENWA_API_KEY=owa_k1_...
OPENWA_SESSION_ID=uuid-de-la-sesion
OPENWA_WEBHOOK_SECRET=secreto-opcional
WHATSAPP_TEST_MODE=false
```

También se pueden guardar en **Configuración → WhatsApp → Gestionar Proveedores**.

#### 2. Sesión `ready`

```bash
curl "https://openwa.nagotartech.com/api/sessions" \
  -H "X-API-Key: $OPENWA_API_KEY"
```

Busca la sesión del kinesiólogo (teléfono del consultorio) y copia su `id` (UUID). Debe estar `ready`.

#### 3. Webhook registrado en OpenWA

```bash
curl "https://openwa.nagotartech.com/api/webhooks" \
  -H "X-API-Key: $OPENWA_API_KEY"
```

Debe existir un webhook activo para la sesión con:

- `url`: `https://rodrigoulloakine.netlify.app/api/webhook/whatsapp`
- `events`: `["message.received"]`

Si no existe, regístralo:

```bash
curl -X POST "https://openwa.nagotartech.com/api/sessions/$OPENWA_SESSION_ID/webhooks" \
  -H "X-API-Key: $OPENWA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://rodrigoulloakine.netlify.app/api/webhook/whatsapp", "events": ["message.received"] }'
```

#### 4. Probar manualmente

Cambiar el estado de una cita sin webhook:

```
GET /api/webhook/test?citaId=3&accion=confirmar
```

Simular una entrega de OpenWA al webhook (útil en local con túnel o contra producción con sesión iniciada):

```bash
curl -X POST "https://rodrigoulloakine.netlify.app/api/webhook/whatsapp" \
  -H "Content-Type: application/json" \
  -d '{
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
  }'
```

Nota: en producción, si `OPENWA_WEBHOOK_SECRET` está definido, el POST directo requiere la firma `X-OpenWA-Signature: sha256=<hmac-sha256(body crudo)>`; sin firma responderá `401`.

#### 5. Ver logs del servidor

Con `pnpm run dev`:

```
🧪 MODO DE PRUEBA - WhatsApp  (si WHATSAPP_TEST_MODE=true)
📤 [WhatsApp → OpenWA] ...
📩 OpenWA: evento=message.received, msg=true_...
📱 De 569...: "confirmar"
🧠 Intención: CONFIRMAR (...)
✅ Cita #3 CONFIRMADA
```

---

## 🐛 Problemas comunes

### Problema 1: No llegan webhooks

**Síntomas:** no aparece `📩 OpenWA: evento=...` en logs.

**Soluciones:**
1. Verifica que el webhook esté activo y apunte a la URL correcta (`GET /api/webhooks` o panel OpenWA).
2. Verifica que `events` incluya `message.received`.
3. Prueba el endpoint `GET /api/webhook/whatsapp` (debe responder JSON con `success: true`).
4. En local, expón el servidor con un túnel HTTPS y registra esa URL en OpenWA.

### Problema 2: Webhook responde 401

**Síntoma:** OpenWA registra entregas fallidas con `401`.

**Causa:** `OPENWA_WEBHOOK_SECRET` definido en la app pero el webhook de OpenWA no tiene el mismo `secret`, o el proxy modificó el body.

**Solución:** iguala ambos secretos o quita `OPENWA_WEBHOOK_SECRET` temporalmente (las entregas sin secreto se aceptan).

### Problema 3: Webhook llega pero no encuentra recordatorio

**Síntoma:** log `❌ Sin recordatorio pendiente para ...`.

**Soluciones:**
1. Confirma que el paciente tenga el mismo número (los últimos 8 dígitos se comparan).
2. Verifica que el recordatorio esté `estado = 'enviado'` y `respuesta IS NULL`.
3. La búsqueda por teléfono tiene ventana de 48 h desde `enviado_at`.
4. Si respondió citando el mensaje, revisa que `data.quotedMessage.id` coincida con `recordatorios.mensaje_id`.

### Problema 4: Respuesta no reconocida

**Síntoma:** log `🤔 No logré entender...` o re-prompt enviado.

**Solución:** el paciente debe responder texto como `1`/`confirmar`, `2`/`cancelar`, `3`/`reagendar` (se aceptan variantes y chilenismos). El re-prompt se envía una sola vez por recordatorio.

### Problema 5: No se envía el mensaje de respuesta automática

**Síntoma:** `recordatorios.error_respuesta` tiene un error.

**Soluciones:**
1. Verifica sesión `ready` en OpenWA y permisos de la API key.
2. Revisa los errores en `GET /api/diagnostico` o `/api/webhook/whatsapp/diagnostico`.
3. Reintenta envíos fallidos con `GET /api/webhook/whatsapp/enviar-respuesta`.

---

## 🧪 Prueba completa

1. Envía un recordatorio manual desde Citas (botón WhatsApp).
2. Responde desde el teléfono del paciente con `confirmar` o `1`.
3. Verifica logs y que la cita pase a `confirmada`.
4. Revisa el badge **Respuestas** en Citas cuando cancele o pida reagendar.

---

## 📝 Notas

- El formato de entrega de OpenWA v0.30.x es `{ event, timestamp, sessionId, idempotencyKey, deliveryId, data }`; el mensaje está en `data`.
- La firma es HMAC-SHA256 sobre el **body crudo** exacto y viaja en `X-OpenWA-Signature` como `sha256=<hex>`.
- El webhook deduplica por `idMessage`/`idempotencyKey` en la tabla `webhook_mensajes`.
