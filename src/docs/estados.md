# Estados y Transiciones

El agente implementa una **máquina de estados finita determinista**. Cada estado representa un paso en uno de los tres flujos principales:

- 🔍 **OCR** — Procesamiento de PDFs con Mistral OCR
- 📅 **Asistencia** — Creación y consulta de materias
- 🔑 **API Key** — Configuración de credenciales

---

## Diagrama general de estados

```mermaid
stateDiagram-v2
    [*] --> idle

    idle --> ocr_init : "ocr / pdf / archivo"
    idle --> attendance_init : "asistencia / falta"
    idle --> api_key_init : "configurar api key"
    idle --> idle : "hola / ayuda / menú"
    idle --> idle : (mensaje no reconocido)

    ocr_init --> ocr_upload : "sí / ok"
    ocr_init --> idle : "no"
    ocr_init --> ocr_init : (respuesta inválida)

    ocr_upload --> ocr_upload : (cualquier mensaje)

    attendance_init --> attendance_select : "existente"
    attendance_init --> attendance_name : "nueva / crear"
    attendance_init --> attendance_init : (respuesta inválida)

    attendance_select --> idle : "cancelar"
    attendance_select --> idle : (selecciona materia)

    attendance_name --> attendance_start : (nombre válido)
    attendance_name --> attendance_name : (nombre muy corto)

    attendance_start --> attendance_finish : (fecha válida)
    attendance_start --> attendance_start : (fecha inválida)

    attendance_finish --> attendance_days : (fecha válida)
    attendance_finish --> attendance_finish : (fecha inválida)

    attendance_days --> attendance_percentage : (días válidos)
    attendance_days --> attendance_days : (días inválidos)

    attendance_percentage --> attendance_exams : (porcentaje válido)
    attendance_percentage --> attendance_percentage : (porcentaje inválido)

    attendance_exams --> attendance_makeup : "ninguno" o (fechas válidas)
    attendance_exams --> attendance_exams : (fechas inválidas)

    attendance_makeup --> idle : "ninguno" o (fechas válidas)
    attendance_makeup --> attendance_makeup : (fechas inválidas)

    api_key_init --> idle : "cancelar"
    api_key_init --> idle : (API key válida)
    api_key_init --> api_key_init : (API key muy corta)
```

---

## Flujo OCR (Optical Character Recognition)

```mermaid
sequenceDiagram
    participant U as Usuario
    participant A as Agente (idle)
    participant O as ocr_init
    participant Up as ocr_upload

    U->>A: "ocr" / "pdf"
    A->>O: nextState = ocr_init
    O-->>U: "¿Ya tenés la API Key configurada?"

    alt Responde "sí"
        U->>O: "sí"
        O->>Up: nextState = ocr_upload
        Up-->>U: "Adjuntá el PDF con el botón 📎"
        Note over Up: El frontend sube el archivo<br/>vía POST /api/ocr
    else Responde "no"
        U->>O: "no"
        O->>A: nextState = idle
        O-->>U: "Escribí 'configurar api key'"
    end
```

---

## Flujo de Asistencia — Crear Nueva Materia

```mermaid
sequenceDiagram
    participant U as Usuario
    participant A as Agente (idle)
    participant I as attendance_init
    participant N as attendance_name
    participant S as attendance_start
    participant F as attendance_finish
    participant D as attendance_days
    participant P as attendance_percentage
    participant E as attendance_exams
    participant M as attendance_makeup

    U->>A: "asistencia"
    A->>I: nextState = attendance_init
    I-->>U: "¿Existente o nueva?"

    U->>I: "nueva"
    I->>N: nextState = attendance_name
    N-->>U: "¿Cómo se llama la asignatura?"

    U->>N: "Matemática I"
    N->>S: nextState = attendance_start
    S-->>U: "Fecha de inicio (YYYY-MM-DD)"

    U->>S: "2026-03-10"
    S->>F: nextState = attendance_finish
    F-->>U: "Fecha de fin (YYYY-MM-DD)"

    U->>F: "2026-07-15"
    F->>D: nextState = attendance_days
    D-->>U: "Días de clase (ej: lunes, jueves)"

    U->>D: "lunes, jueves"
    D->>P: nextState = attendance_percentage
    P-->>U: "Porcentaje mínimo de asistencia"

    U->>P: "75"
    P->>E: nextState = attendance_exams
    E-->>U: "Fechas de exámenes o 'ninguno'"

    U->>E: "ninguno"
    E->>M: nextState = attendance_makeup
    M-->>U: "Fechas de recuperatorios o 'ninguno'"

    U->>M: "ninguno"
    M->>A: nextState = idle
    M-->>U: "Resumen + Materia guardada"
```

---

## Flujo de Asistencia — Consultar Materia Existente

```mermaid
sequenceDiagram
    participant U as Usuario
    participant A as Agente (idle)
    participant I as attendance_init
    participant S as attendance_select

    U->>A: "asistencia"
    A->>I: nextState = attendance_init
    I-->>U: "¿Existente o nueva?"

    U->>I: "existente"
    I->>S: nextState = attendance_select
    S-->>U: "[LISTA_MATERIAS]"

    U->>S: "cancelar"
    S->>A: nextState = idle
    S-->>U: "Operación cancelada."
```

---

## Flujo de Configuración de API Key

```mermaid
sequenceDiagram
    participant U as Usuario
    participant A as Agente (idle)
    participant K as api_key_init

    U->>A: "configurar api key"
    A->>K: nextState = api_key_init
    K-->>U: "Respondé con la nueva clave o 'cancelar'"

    alt Cancela
        U->>K: "cancelar"
        K->>A: nextState = idle
        K-->>U: "Operación cancelada."
    else Ingresa clave válida
        U->>K: "abc123..."
        K->>A: nextState = idle
        K-->>U: "¡API Key guardada!"
    end
```

---

## Estados y propósito

| Estado | Propósito |
|--------|-----------|
| `idle` | Estado de reposo. Punto de entrada para todos los flujos. |
| `ocr_init` | Verifica si el usuario tiene API Key antes de permitir OCR. |
| `ocr_upload` | Indica al frontend que debe habilitar la subida de archivo PDF. |
| `attendance_init` | Ramifica entre consultar materia existente o crear nueva. |
| `attendance_select` | Permite seleccionar una materia ya guardada en la BD. |
| `attendance_name` | Recolecta el nombre de la nueva asignatura. |
| `attendance_start` | Recolecta la fecha de inicio de clases. |
| `attendance_finish` | Recolecta la fecha de fin de clases. |
| `attendance_days` | Recolecta los días de clase (lunes, martes, etc.). |
| `attendance_percentage` | Recolecta el porcentaje mínimo de asistencia requerido. |
| `attendance_exams` | Recolecta fechas de exámenes (opcional). |
| `attendance_makeup` | Recolecta fechas de recuperatorios (opcional). |
| `api_key_init` | Recolecta y valida la API Key de Mistral. |
