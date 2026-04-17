import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  markdown?: string;
}

interface Asignatura {
  id: number;
  nombre: string;
  inicio: string;
  fin: string;
  dias_semana: string;
  porcentaje_asistencia_min: number;
  examenes: string;
  recuperatorios: string;
  created_at: string;
}

interface AgentContext {
  state: string;
  pendingAsignatura?: unknown;
  selectedAsignaturaId?: number;
}

interface AgentResponse {
  message: string;
  nextState: string;
  data?: {
    accion?: string;
    apiKey?: string;
    pendiente?: unknown;
    recuperatorios?: string[];
  };
}

interface ChatResponse {
  message: string;
  nextState: string;
  contexto: AgentContext;
  data?: AgentResponse["data"];
}

function generarId(): string {
  return Math.random().toString(36).slice(2, 11);
}

function formatearHora(fecha: Date): string {
  return fecha.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

async function enviarMensaje(mensaje: string, contexto?: AgentContext): Promise<ChatResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mensaje, contexto }),
  });
  if (!res.ok) throw new Error("Error enviando mensaje");
  return res.json();
}

async function subirPDF(file: File): Promise<{ markdown: string; pages: number }> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch("/api/ocr", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Error procesando PDF");
  }

  return res.json();
}

async function fetchAsignaturas(): Promise<Asignatura[]> {
  const res = await fetch("/api/asignaturas");
  if (!res.ok) return [];
  return res.json();
}

async function fetchAsistencia(id: number) {
  const res = await fetch(`/api/asistencia?id=${id}`);
  if (!res.ok) throw new Error("Error obteniendo asistencia");
  return res.json();
}

async function registrarFaltaAPI(asignaturaId: number, fecha: string) {
  const res = await fetch("/api/faltas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ asignatura_id: asignaturaId, fecha }),
  });
  if (!res.ok) throw new Error("Error registrando falta");
  return res.json();
}

async function guardarAPIKey(apiKey: string) {
  const res = await fetch("/api/config/api-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey }),
  });
  if (!res.ok) throw new Error("Error guardando API key");
}

async function verificarAPIKey(): Promise<{ configured: boolean }> {
  const res = await fetch("/api/config/api-key");
  return res.json();
}

function App() {
  const [mensajes, setMensajes] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [cargando, setCargando] = useState(false);
  const [contexto, setContexto] = useState<AgentContext | undefined>();
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([]);
  const [mostrarPanel, setMostrarPanel] = useState(false);
  const [procesandoOCR, setProcesandoOCR] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes]);

  useEffect(() => {
    cargarAsignaturas();
    setMensajes([{
      id: generarId(),
      role: "assistant",
      content: "¡Hola! Soy un Agente Inteligente Basado en Reglas. Puedo ayudarte con:\n\n1. **OCR de PDFs** - Convertí archivos PDF escaneados a Markdown usando IA. Escribí 'ocr' o 'pdf' para empezar.\n2. **Control de Asistencia** - Calculá tu porcentaje de asistencia a materias. Escribí 'asistencia' para empezar.\n3. **Configurar API Key** - Configurá tu clave de Mistral para usar el OCR. Escribí 'configurar api key'.\n\n¿En qué puedo ayudarte?",
      timestamp: new Date(),
    }]);
  }, []);

  async function cargarAsignaturas() {
    try {
      const data = await fetchAsignaturas();
      setAsignaturas(data);
    } catch (e) {
      console.error(e);
    }
  }

  async function manejarEnviar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!input.trim() || cargando) return;

    const userMsg: Message = {
      id: generarId(),
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMensajes(prev => [...prev, userMsg]);
    setInput("");
    setCargando(true);

    try {
      const response = await enviarMensaje(input.trim(), contexto);

      let asstContent = response.message;

      if (response.data?.accion === "crear_asignatura") {
        const pendiente = response.data.pendiente as Asignatura;
        await fetchAsignaturas().then(setAsignaturas);
        asstContent = response.message + "\n\n✅ Materia guardada correctamente.";
      }

      if (asstContent.includes("[LISTA_MATERIAS]")) {
        const lista = asignaturas.map((a, i) => `${i + 1}. **${a.nombre}** (${a.inicio} al ${a.fin})`).join("\n");
        asstContent = asstContent.replace("[LISTA_MATERIAS]", lista || "No hay materias cargadas.");
      }

      const asstMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: asstContent,
        timestamp: new Date(),
      };

      setMensajes(prev => [...prev, asstMsg]);
      setContexto(response.contexto);
    } catch (err) {
      const errMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: "Error: " + (err instanceof Error ? err.message : "Error desconocido"),
        timestamp: new Date(),
      };
      setMensajes(prev => [...prev, errMsg]);
    } finally {
      setCargando(false);
    }
  }

  async function manejarArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      const errMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: "Solo se permiten archivos PDF.",
        timestamp: new Date(),
      };
      setMensajes(prev => [...prev, errMsg]);
      return;
    }

    setProcesandoOCR(true);

    const userMsg: Message = {
      id: generarId(),
      role: "user",
      content: `📎 Archivo adjunto: ${file.name}`,
      timestamp: new Date(),
    };
    setMensajes(prev => [...prev, userMsg]);

    try {
      const result = await subirPDF(file);

      const asstMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: `✅ OCR completado. ${result.pages} página(s) procesada(s).\n\nEl contenido en Markdown está listo para descargar.`,
        timestamp: new Date(),
        markdown: result.markdown,
      };
      setMensajes(prev => [...prev, asstMsg]);
    } catch (err) {
      const errMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: "Error procesando OCR: " + (err instanceof Error ? err.message : "Error desconocido"),
        timestamp: new Date(),
      };
      setMensajes(prev => [...prev, errMsg]);
    } finally {
      setProcesandoOCR(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function descargarMarkdown(content: string, filename: string) {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function manejarHoyFalte() {
    if (asignaturas.length === 0) {
      const errMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: "No hay materias cargadas. Creá una primero con 'asistencia' -> 'nueva'.",
        timestamp: new Date(),
      };
      setMensajes(prev => [...prev, errMsg]);
      return;
    }

    const hoy = new Date().toISOString().slice(0, 10);

    for (const asig of asignaturas) {
      try {
        await registrarFaltaAPI(asig.id, hoy);
      } catch (e) {
        console.error(e);
      }
    }

    const hoyNombre = new Date().toLocaleDateString("es-AR", { weekday: "long" });
    const msg: Message = {
      id: generarId(),
      role: "user",
      content: `Hoy falté (${hoyNombre} ${hoy})`,
      timestamp: new Date(),
    };
    setMensajes(prev => [...prev, msg]);
    setCargando(true);

    try {
      const resultados: string[] = [];
      for (const asig of asignaturas) {
        try {
          const data = await fetchAsistencia(asig.id);
          resultados.push(`**${asig.nombre}**: ${data.porcentaje}% de asistencia (${data.asistencias}/${data.totalClases} clases). Estado: ${data.estado.replace("_", " ")}.`);
        } catch (e) {
          console.error(e);
        }
      }

      const asstMsg: Message = {
        id: generarId(),
        role: "assistant",
        content: "Falta registrada. Aquí está el estado actual:\n\n" + resultados.join("\n"),
        timestamp: new Date(),
      };
      setMensajes(prev => [...prev, asstMsg]);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>🤖 Agente Inteligente</h1>
        <span className="subtitle">Basado en Reglas</span>
        <div className="header-actions">
          <button className="btn btn-secondary" onClick={() => setMostrarPanel(!mostrarPanel)}>
            📚 Materias
          </button>
          <button className="btn btn-secondary" onClick={manejarHoyFalte}>
            📋 Hoy falté
          </button>
        </div>
      </header>

      <div className="main">
        <div className={`chat-container ${mostrarPanel ? "with-panel" : ""}`}>
          <div className="messages">
            {mensajes.map(msg => (
              <div key={msg.id} className={`message ${msg.role}`}>
                <div className="message-header">
                  <span className="message-role">{msg.role === "user" ? "Vos" : "Agente"}</span>
                  <span className="message-time">{formatearHora(msg.timestamp)}</span>
                </div>
                <div className="message-content">
                  {msg.content.split("\n").map((line, i) => (
                    <p key={i} dangerouslySetInnerHTML={{
                      __html: line
                        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
                        .replace(/^(\d+\.\s)/, (_, num) => `<span style="color:#6366f1">${num}</span>`)
                    }} />
                  ))}
                  {msg.markdown && (
                    <button
                      className="btn btn-primary btn-small"
                      onClick={() => descargarMarkdown(msg.markdown!, "documento.md")}
                    >
                      📥 Descargar Markdown
                    </button>
                  )}
                </div>
              </div>
            ))}
            {cargando && (
              <div className="message assistant">
                <div className="message-header">
                  <span className="message-role">Agente</span>
                </div>
                <div className="message-content">
                  <div className="typing-indicator">
                    <span></span><span></span><span></span>
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form className="input-container" onSubmit={manejarEnviar}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              style={{ display: "none" }}
              onChange={manejarArchivo}
            />
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={cargando || procesandoOCR}
              title="Adjuntar PDF"
            >
              📎
            </button>
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Escribí tu mensaje..."
              disabled={cargando || procesandoOCR}
            />
            <button type="submit" className="btn btn-primary" disabled={cargando || procesandoOCR || !input.trim()}>
              {procesandoOCR ? "⏳" : "Enviar"}
            </button>
          </form>
        </div>

        {mostrarPanel && (
          <aside className="panel">
            <h2>📚 Materias</h2>
            {asignaturas.length === 0 ? (
              <p className="empty">No hay materias cargadas.</p>
            ) : (
              <ul className="asignaturas-list">
                {asignaturas.map(asig => (
                  <li key={asig.id} className="asignatura-item">
                    <strong>{asig.nombre}</strong>
                    <span className="asignatura-dates">{asig.inicio} → {asig.fin}</span>
                    <span className="asignatura-dias">
                      {JSON.parse(asig.dias_semana).map((d: number) =>
                        ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][d]
                      ).join(", ")}
                    </span>
                    <span className="asignatura-porcentaje">Min: {asig.porcentaje_asistencia_min}%</span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

const root = createRoot(document.getElementById("root")!);
root.render(<App />);
