# Plan de corrección de errores — Agente Inteligente

## Contexto
El proyecto tiene **34+ errores** identificados tras una revisión exhaustiva. Van desde crashes críticos de runtime y vulnerabilidades de seguridad hasta bugs de lógica, timezone y validaciones. Este plan los agrupa en 4 fases priorizadas para minimizar riesgo y permitir verificación incremental.

---

## Fase 1: Errores críticos de runtime (crash + datos perdidos)

### 1.1 `src/db.ts` — SQLite bindings mal pasados
- **Problema**: `.get([key])`, `.get([id])`, `.all([subjectId])` pasan el array completo como un único binding en vez de spreadear los valores.
- **Fix**: Cambiar a `.get(key)`, `.get(id)`, `.all(subjectId)`. Revisar `.run([...])` en `createSubject` y `registerAbsence` — `stmt.run()` sí acepta array, pero verificar que la API de Bun sqlite lo maneje correctamente.

### 1.2 `src/server.ts` — `req.json()` sin try/catch
- **Problema**: Cualquier body JSON malformado tira un unhandled exception y deja la request colgada/crashea.
- **Fix**: Envolver **todo** `handleRequest` en un `try/catch` global que devuelva `json({ error: ... }, 500)`, o al menos envolver cada `await req.json()`.

### 1.3 `src/server.ts` — `JSON.parse` sin try/catch en `/api/asistencia`
- **Problema**: `JSON.parse(subjectRow.dias_semana)`, `examenes`, `recuperatorios` crashean si la DB tiene strings corruptos.
- **Fix**: Helper `safeJsonParse<T>(str: string, fallback: T): T` y usarlo en todos los parseos de campos JSON de la DB.

### 1.4 `src/frontend/App.tsx` — `JSON.parse` sin protección en render
- **Problema**: `JSON.parse(subject.weekdays)` en el JSX del panel de materias crashea toda la app React.
- **Fix**: Helper `safeJsonParse` en frontend o envolver en try/catch con fallback a string vacío.

### 1.5 `src/server.ts` — `fetchHolidays` sin try/catch
- **Problema**: Si ArgentinaDatos está caída, `/api/asistencia` devuelve 500 en vez de calcular sin feriados.
- **Fix**: Wrap `fetchHolidays` en try/catch; si falla, usar array vacío de feriados y continuar el cálculo.

---

## Fase 2: Bugs de lógica y seguridad

### 2.1 `src/agent.ts` — State handlers faltantes
- **Problema**: `attendance_select` y `ocr_upload` no tienen case en `processMessage`, rompiendo el flujo conversacional.
- **Fix**:
  - `attendance_select`: parsear número/nombre, buscar coincidencia en `subjects` (necesitaremos inyectar o exponer la lista), guardar `selectedSubjectId` en contexto, y mostrar el % de asistencia actual o permitir registrar falta.
  - `ocr_upload`: detectar si el mensaje es un texto que confirma "subir archivo" o dar instrucciones; en este flujo el archivo se sube vía `/api/ocr` directamente desde el frontend, no por chat, así que el handler puede ser un mensaje informativo de "usá el clip".

### 2.2 `src/agent.ts` + `src/frontend/App.tsx` — Subjects y API keys creados por chat NUNCA se persisten
- **Problema**: `handleAttendanceMakeup` devuelve `action: "create_subject"` pero el frontend solo refresca la lista, nunca hace POST. `handleApiKeyInit` devuelve `action: "save_api_key"` pero `saveAPIKey` es código muerto.
- **Fix**:
  - En `handleSend` del frontend: cuando `action === "create_subject"`, extraer `pendingSubject` + `makeupDates` y hacer POST a `/api/asignaturas` antes de refrescar.
  - Cuando `action === "save_api_key"`, llamar a `saveAPIKey(response.data.apiKey)`.

### 2.3 `src/agent.ts` — API key lowercased
- **Problema**: `normalizedMessage = message.toLowerCase().trim()` destruye la case-sensitivity de la API key de Mistral.
- **Fix**: No usar `normalizedMessage` para la API key. En `handleApiKeyInit`, usar `message.trim()` directamente para el valor guardado.

### 2.4 `src/frontend/App.tsx` — XSS via `dangerouslySetInnerHTML`
- **Problema**: `msg.content` se inyecta como HTML sin sanitización.
- **Fix**: Reemplazar `dangerouslySetInnerHTML` por un renderer seguro. Opción A: usar regex simple para reemplazar `**text**` por `<strong>` y números por spans, pero escapar todo el resto con una función `escapeHtml`. Opción B (recomendada por simplicidad): función `renderMessageLine` que hace `escapeHtml` y luego reemplaza los patrones seguros (`**bold**`, colorear números).

### 2.5 `src/db.ts` — Faltas duplicadas
- **Problema**: No hay `UNIQUE(asignatura_id, fecha)`, permitiendo registrar la misma falta N veces.
- **Fix**: Agregar constraint `UNIQUE(asignatura_id, fecha)` en la tabla `faltas`. En `registerAbsence`, usar `INSERT OR IGNORE` para no crashear si ya existe.

### 2.6 `src/server.ts` — Validaciones de entrada faltantes o rotas
- **Problema**: `!minimumAttendancePercentage` rechaza `0`; `weekdays` puede ser `[]`; fechas no se validan ni se verifica `end >= start`.
- **Fix**:
  - Validar fechas con regex `YYYY-MM-DD` y `!isNaN(new Date(...).getTime())`.
  - Verificar `new Date(end) >= new Date(start)`.
  - Validar `weekdays` con `Array.isArray(...) && weekdays.length > 0 && weekdays.every(d => d >= 0 && d <= 6)`.
  - Validar `minimumAttendancePercentage` con `typeof === 'number' && !isNaN(...) && >= 0 && <= 100`.

---

## Fase 3: Errores de timezone y comportamiento

### 3.1 `src/server.ts` — Año de feriados con timezone incorrecto
- **Problema**: `new Date(subjectRow.inicio).getFullYear()` usa UTC para una fecha sin hora, causando off-by-one en Argentina entre las 21:00–00:00.
- **Fix**: Usar `new Date(subjectRow.inicio + "T00:00:00").getFullYear()` consistentemente.

### 3.2 `src/server.ts` — Materias de año cruzado sin feriados del segundo año
- **Problema**: Solo se fetchean feriados de `startYear`. Si la materia va de diciembre a marzo, se pierden los feriados del año siguiente.
- **Fix**: Calcular `endYear` igual que `startYear` y fetchear ambos años (o todos los años en el rango). Combinar los arrays de feriados.

### 3.3 `src/frontend/App.tsx` — `handleTodayAbsence` usa UTC para "hoy"
- **Problema**: `new Date().toISOString().slice(0, 10)` da la fecha UTC. En horario argentino (UTC-3), entre las 21:00 y 00:00 registra la falta para **mañana**.
- **Fix**: Obtener fecha local con `new Date().toLocaleDateString('sv-SE')` (formato YYYY-MM-DD local).

### 3.4 `src/frontend/App.tsx` — `handleTodayAbsence` registra falta en TODAS las materias sin filtrar
- **Problema**: Faltas se registran en materias que ni siquiera tienen clase hoy.
- **Fix**: Antes de llamar `registerAbsenceAPI`, verificar si hoy es un día de clase de esa materia usando `isClassDay` (importar desde `attendance.ts` o replicar lógica simple).

### 3.5 `src/attendance.ts` — Valores negativos con datos corruptos
- **Problema**: Si `absences > totalClasses`, `presentCount` y `percentage` salen negativos.
- **Fix**: Cap `absences` a `totalClasses` con `Math.min(absences, totalClasses)`.

---

## Fase 4: Limpieza, dead code y robustez

### 4.1 `src/frontend/App.tsx` — Remover import `React` sin usar
- **Problema**: `import React from "react"` es innecesario con `jsx: "react-jsx"` y `verbatimModuleSyntax: true` puede quejar.
- **Fix**: Eliminar el import; dejar solo los hooks necesarios.

### 4.2 `src/frontend/App.tsx` — PDF MIME type check frágil
- **Problema**: Algunos PDFs suben con `application/octet-stream` o sin MIME type.
- **Fix**: Verificar extensión `.pdf` además de `file.type`.

### 4.3 `src/db.ts` — Tipado `any`
- **Problema**: `getAllSubjects()` y `getSubjectById()` retornan `any`.
- **Fix**: Definir interfaces de row de DB (con nombres de columnas en español, ya que vienen de SQLite) o usar `unknown` + validación. Al menos tipar el return de `getSubjectById` como `SubjectRow | undefined`.

### 4.4 `src/ocr.ts` — No se borran archivos de Mistral
- **Problema**: El archivo subido permanece en los servidores de Mistral.
- **Fix**: Después de obtener el resultado OCR, hacer `DELETE /v1/files/{file_id}` con el API key.

### 4.5 Dead code
- `attendance_create` state handler en `agent.ts` (nunca transiciona a él).
- `holidaysCache` en `AgentContext`.
- `getHolidaysByRange` en `holidays.ts` (nunca importado).
- **Nota**: Se pueden marcar con comentario o eliminar; eliminar es preferible para reducir deuda.

---

## Orden de ejecución recomendado

1. **Fase 1** (crashes) → verificar que el servidor arranque y no crashee
2. **Fase 2** (lógica + seguridad) → verificar flujos de chat y persistencia
3. **Fase 3** (timezone + comportamiento) → probar con hora argentina y materias de año cruzado
4. **Fase 4** (limpieza) → verificar que `tsc --noEmit` siga limpio

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|--------|-----------|
| Cambiar validaciones rompe integración con frontend | Actualizar frontend y backend al mismo tiempo; probar end-to-end |
| Constraint `UNIQUE` en tabla existente con duplicados | Antes de migrar, borrar duplicados o usar `CREATE INDEX IF NOT EXISTS` único solo si no hay conflictos |
| `dangerouslySetInnerHTML` removal cambia rendering de mensajes | Probar mensajes con saltos de línea, bold, y emojis |
