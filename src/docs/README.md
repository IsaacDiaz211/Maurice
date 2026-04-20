# Documentación Técnica — Agente Inteligente (Maurice)

Esta carpeta contiene la documentación adicional del agente basado en reglas.

## Archivos disponibles

| Archivo | Descripción |
|---------|-------------|
| [`estados.md`](./estados.md) | Diagrama completo de estados y transiciones de la máquina de estados del agente. |
| [`reglas.md`](./reglas.md) | Detalle de las reglas de procesamiento de mensajes por cada estado. |

## Tipos principales

```typescript
type AgentState =
  | "idle"
  | "ocr_init"
  | "ocr_upload"
  | "attendance_init"
  | "attendance_select"
  | "attendance_name"
  | "attendance_start"
  | "attendance_finish"
  | "attendance_days"
  | "attendance_percentage"
  | "attendance_exams"
  | "attendance_makeup"
  | "api_key_init";

interface AgentContext {
  state: AgentState;
  pendingOcrFile?: File;
  pendingSubject?: PendingSubject;
  selectedSubjectId?: number;
}

interface AgentResponse {
  message: string;
  nextState: AgentState;
  data?: Record<string, unknown>;
}
```

## Flujo general

1. El usuario envía un mensaje por el chat.
2. `processMessage(message, context)` normaliza el texto y despacha al handler del estado actual.
3. El handler aplica **reglas basadas en keywords** y devuelve un `AgentResponse`.
4. El servidor actualiza el `context.state` al `nextState` y persiste datos parciales si los hay.
