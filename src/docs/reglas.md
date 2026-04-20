# Reglas del Agente

El motor del agente (`src/agent.ts`) funciona como un **sistema experto basado en reglas deterministas**: para cada estado existe un handler que evalúa el mensaje del usuario contra un conjunto de patrones (keywords) y devuelve la siguiente acción.

---

## Principios generales

1. **Normalización previa**: todo mensaje se convierte a minúsculas y se recorta (`trim()`).
2. **Orden de evaluación**: las reglas se evalúan de arriba hacia abajo; la primera que coincige se ejecuta.
3. **Respuesta por defecto**: si ninguna regla coincide, se reitera la pregunta actual (o se vuelve a `idle` si el estado lo permite).
4. **Persistencia parcial**: los datos recolectados durante un flujo se acumulan en `context.pendingSubject` o `context.pendingOcrFile`.

---

## Reglas por estado

### `idle` — Estado de inicio

| Condición (keywords en mensaje) | Acción | Next State |
|---------------------------------|--------|------------|
| `"hola"` / `"ayuda"` / `"menu"` | Muestra menú principal con las 3 opciones | `idle` |
| `"ocr"` / `"pdf"` / `"archivo"` / `"escaneado"` | Pregunta si tiene API Key configurada | `ocr_init` |
| `"asistencia"` / `"falta"` / `"controlar"` | Pregunta si quiere materia existente o nueva | `attendance_init` |
| `"configurar" && "api"` / `"api key"` | Solicita la nueva API Key | `api_key_init` |
| `"hoy falté"` / `"hoy falte"` / `"registrar falta"` | Indica que primero debe seleccionar una materia | `idle` |
| *(ninguna de las anteriores)* | "No entendí tu mensaje. Escribí 'hola' para ver las opciones." | `idle` |

```mermaid
flowchart TD
    A[Mensaje normalizado] --> B{Contiene 'hola' / 'ayuda' / 'menu'?}
    B -->|Sí| C[Mostrar menú principal]
    B -->|No| D{Contiene 'ocr' / 'pdf' / 'archivo'?}
    D -->|Sí| E[Preguntar por API Key]
    D -->|No| F{Contiene 'asistencia' / 'falta'?}
    F -->|Sí| G[Preguntar existente o nueva]
    F -->|No| H{Contiene 'configurar api' / 'api key'?}
    H -->|Sí| I[Solicitar API Key]
    H -->|No| J{Contiene 'hoy falté' / 'registrar falta'?}
    J -->|Sí| K[Indicar que seleccione materia primero]
    J -->|No| L[Mensaje de error]

    C --> Z[idle]
    E --> Y[ocr_init]
    G --> X[attendance_init]
    I --> W[api_key_init]
    K --> Z
    L --> Z
```

---

### `ocr_init` — Verificación de API Key

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"sí"` / `"si"` / `"ok"` | Indica que adjunte el PDF con el botón 📎 | `ocr_upload` |
| `"no"` | Explica cómo configurar la API Key | `idle` |
| *(default)* | Reitera: "Respondé 'sí' o 'no'" | `ocr_init` |

```mermaid
flowchart TD
    A[Mensaje normalizado] --> B{Contiene 'sí' / 'si' / 'ok'?}
    B -->|Sí| C[Indicar adjuntar PDF]
    B -->|No| D{Contiene 'no'?}
    D -->|Sí| E[Explicar configuración]
    D -->|No| F[Reiterar pregunta]

    C --> G[ocr_upload]
    E --> H[idle]
    F --> I[ocr_init]
```

---

### `ocr_upload` — Esperando archivo

| Condición | Acción | Next State |
|-----------|--------|------------|
| *(cualquier mensaje)* | Recuerda usar el botón de adjuntar archivo | `ocr_upload` |

> **Nota**: la subida real del archivo la maneja el frontend vía `POST /api/ocr`, no el agente conversacional.

---

### `attendance_init` — Ramificación asistencia

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"existente"` | Muestra lista de materias guardadas | `attendance_select` |
| `"nueva"` / `"crear"` | Solicita el nombre de la asignatura | `attendance_name` |
| *(default)* | Reitera: "Respondé 'existente' o 'nueva'" | `attendance_init` |

```mermaid
flowchart TD
    A[Mensaje normalizado] --> B{Contiene 'existente'?}
    B -->|Sí| C[Mostrar lista de materias]
    B -->|No| D{Contiene 'nueva' / 'crear'?}
    D -->|Sí| E[Solicitar nombre]
    D -->|No| F[Reiterar pregunta]

    C --> G[attendance_select]
    E --> H[attendance_name]
    F --> I[attendance_init]
```

---

### `attendance_name` — Nombre de la asignatura

| Condición | Acción | Next State |
|-----------|--------|------------|
| `length < 2` | Error: "El nombre es muy corto" | `attendance_name` |
| `length >= 2` | Confirma nombre y pide fecha de inicio | `attendance_start` |

---

### `attendance_start` — Fecha de inicio

| Condición | Acción | Next State |
|-----------|--------|------------|
| No coincide con patrón `YYYY-MM-DD` | Error de formato | `attendance_start` |
| Patrón válido pero fecha inválida (`NaN`) | Error: "Fecha inválida" | `attendance_start` |
| Patrón válido y fecha válida | Confirma y pide fecha de fin | `attendance_finish` |

```mermaid
flowchart TD
    A[Mensaje normalizado] --> B{Regex ^\d{4}-\d{2}-\d{2}$?}
    B -->|No| C[Error: formato inválido]
    B -->|Sí| D{Date.parse válido?}
    D -->|No| E[Error: fecha inválida]
    D -->|Sí| F[Guardar inicio → pedir fin]

    C --> G[attendance_start]
    E --> G
    F --> H[attendance_finish]
```

---

### `attendance_finish` — Fecha de fin

| Condición | Acción | Next State |
|-----------|--------|------------|
| No coincide con patrón `YYYY-MM-DD` | Error de formato | `attendance_finish` |
| Patrón válido pero fecha inválida | Error: "Fecha inválida" | `attendance_finish` |
| Patrón válido y fecha válida | Confirma y pide días de clase | `attendance_days` |

> Misma lógica de validación que `attendance_start`.

---

### `attendance_days` — Días de clase

| Condición | Acción | Next State |
|-----------|--------|------------|
| Algún token no es un día reconocido | Error: lista los días válidos | `attendance_days` |
| No quedan días válidos tras parseo | Error: "No ingresaste ningún día válido" | `attendance_days` |
| Todos los tokens son días válidos | Confirma días y pide porcentaje | `attendance_percentage` |

**Días reconocidos**: `domingo`, `lunes`, `martes`, `miércoles` / `miercoles`, `jueves`, `viernes`, `sábado`.

**Parsing**: se aceptan separadores por coma o la palabra `y` (ej: `"lunes, martes"` o `"martes y jueves"`).

---

### `attendance_percentage` — Porcentaje mínimo

| Condición | Acción | Next State |
|-----------|--------|------------|
| `NaN` o `< 0` o `> 100` | Error: "Ingresá un porcentaje válido entre 0 y 100" | `attendance_percentage` |
| Número entre 0 y 100 | Confirma y pide fechas de exámenes | `attendance_exams` |

---

### `attendance_exams` — Fechas de exámenes

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"ninguno"` o mensaje vacío | Guarda `exams: []` | `attendance_makeup` |
| Todas las fechas en formato `YYYY-MM-DD` | Guarda fechas | `attendance_makeup` |
| Alguna fecha con formato inválido | Error: "Alguna fecha es inválida" | `attendance_exams` |

---

### `attendance_makeup` — Fechas de recuperatorios

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"ninguno"` o mensaje vacío | Guarda `makeupDates: []` y muestra resumen final | `idle` |
| Todas las fechas en formato `YYYY-MM-DD` | Guarda fechas, muestra resumen final | `idle` |
| Alguna fecha con formato inválido | Error: "Alguna fecha es inválida" | `attendance_makeup` |

**Resumen final incluye**:
- Nombre, inicio, fin, días, asistencia mínima
- Exámenes y recuperatorios (o "Ninguno")
- Acción implícita: `action: "create_subject"` para que el frontend cree la materia vía API.

---

### `attendance_select` — Selección de materia existente

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"cancelar"` | Operación cancelada | `idle` |
| *(cualquier otro texto)* | Asume selección de materia | `idle` |

> El frontend reemplaza el placeholder `[LISTA_MATERIAS]` con las materias reales de la BD antes de mostrar el mensaje.

---

### `api_key_init` — Configuración de API Key

| Condición | Acción | Next State |
|-----------|--------|------------|
| `"cancelar"` | Operación cancelada | `idle` |
| `length < 10` | Error: "La API Key parece muy corta" | `api_key_init` |
| `length >= 10` | Confirma guardado y sugiere usar OCR | `idle` |

---

## Resumen de validaciones

| Campo | Regla de validación | Mensaje de error |
|-------|---------------------|------------------|
| Nombre materia | `length >= 2` | "El nombre es muy corto" |
| Fecha inicio/fin | Regex `YYYY-MM-DD` + `Date.parse` válido | "Formato inválido" / "Fecha inválida" |
| Días de clase | Debe estar en el diccionario de días | "No reconocí el día X" |
| Porcentaje | Entero entre 0 y 100 | "Ingresá un porcentaje válido entre 0 y 100" |
| Fechas exámenes/recup. | Vacío, `"ninguno"`, o lista de `YYYY-MM-DD` | "Alguna fecha es inválida" |
| API Key | `length >= 10` | "La API Key parece muy corta" |

---

## Diccionario de días

```typescript
const DAY_NAME_TO_NUMBER: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};
```

Se aceptan tanto tildes como sin tildes para mayor robustez en el reconocimiento de lenguaje natural.
