# Agente Inteligente - Basado en Reglas

## Stack
- **Runtime**: Bun.js
- **Frontend**: React 19 (100% React, sin HTML estático)
- **BD**: SQLite (bun:sqlite)
- **APIs externas**: Mistral OCR, ArgentinaDatos (feriados)

## Instalación

1. Instalar Bun (si no lo tenés):
```bash
curl -fsSL https://bun.sh/install | bash
```

2. Instalar dependencias:
```bash
bun install
```

## Ejecución

```bash
# Producción
bun run start

# Desarrollo (con hot reload)
bun run dev
```

La app corre en `http://localhost:3000`

## Uso

### OCR de PDFs
1. Escribí "ocr" en el chat
2. Confirmá que tenés la API Key de Mistral configurada
3. Adjuntá un PDF con el botón 📎
4. El sistema procesa el PDF con OCR y devuelve el contenido en Markdown

### Control de Asistencia
1. Escribí "asistencia" en el chat
2. Elegí "nueva" para crear una materia o "existente" para consultar
3. Para crear: seguí el formulario paso a paso (nombre, fechas, días, %, exámenes)
4. El sistema calcula automáticamente los días de clase considerando feriados argentinos
5. Usá el botón "📋 Hoy falté" para registrar una falta en todas las materias

### Feriados
Los feriados se obtienen automáticamente de `api.argentinadatos.com` para el año correspondiente.

## Estructura
```
src/
├── server.ts          # Servidor Bun + API routes + HTML shell
├── db.ts              # SQLite (bun:sqlite)
├── agent.ts           # Motor de reglas (máquina de estados)
├── ocr.ts             # Integración Mistral OCR
├── asistencia.ts      # Cálculo de días de clase y porcentajes
├── feriados.ts        # API ArgentinaDatos
├── docs/              # Documentación
└── frontend/
    ├── App.tsx        # Componente React principal (100% React)
    └── styles.css
```

## API Key de Mistral
La primera vez que uses el OCR, el sistema te pedirá tu API Key. Esta se guarda en la base de datos local SQLite (`data/agente.db`).
