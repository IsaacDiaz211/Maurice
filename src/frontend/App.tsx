import { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { isClassDay } from "../attendance";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  markdown?: string;
}

interface Subject {
  id: number;
  name: string;
  start: string;
  end: string;
  weekdays: string;
  minimumAttendancePercentage: number;
  exams: string;
  makeupExams: string;
  created_at: string;
}

interface AgentContext {
  state: string;
  pendingOcrFile?: unknown;
  pendingSubject?: unknown;
  selectedSubjectId?: number;
  holidaysCache?: unknown;
}

interface PendingSubject {
  name: string;
  start?: string;
  end?: string;
  weekdays?: number[];
  minimumAttendancePercentage?: number;
  exams?: string[];
}

interface ChatResponse {
  message: string;
  nextState: string;
  context: AgentContext;
  data?: {
    action?: string;
    apiKey?: string;
    pendingSubject?: PendingSubject;
    makeupDates?: string[];
  };
}

function safeJsonParse<T>(str: string, fallback: T): T {
  try {
    return JSON.parse(str) as T;
  } catch {
    return fallback;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderMessageLine(line: string): string {
  return escapeHtml(line)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^(\d+\.\s)/, (_, num) => `<span style="color:#6366f1">${num}</span>`);
}

function generateId(): string {
  return Math.random().toString(36).slice(2, 11);
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

async function sendMessage(message: string, context?: AgentContext): Promise<ChatResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, context }),
  });
  if (!res.ok) throw new Error("Error enviando mensaje");
  return res.json();
}

async function uploadPDF(file: File): Promise<{ markdown: string; pages: number }> {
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

async function fetchSubjects(): Promise<Subject[]> {
  const res = await fetch("/api/asignaturas");
  if (!res.ok) return [];
  return res.json();
}

async function fetchAttendance(id: number) {
  const res = await fetch(`/api/asistencia?id=${id}`);
  if (!res.ok) throw new Error("Error obteniendo asistencia");
  return res.json();
}

async function registerAbsenceAPI(subjectId: number, date: string) {
  const res = await fetch("/api/faltas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subject_id: subjectId, date }),
  });
  if (!res.ok) throw new Error("Error registrando falta");
  return res.json();
}

async function saveAPIKey(apiKey: string) {
  const res = await fetch("/api/config/api-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey }),
  });
  if (!res.ok) throw new Error("Error guardando API key");
}

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [context, setContext] = useState<AgentContext | undefined>();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [showPanel, setShowPanel] = useState(false);
  const [processingOCR, setProcessingOCR] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    loadSubjects();
    setMessages([{
      id: generateId(),
      role: "assistant",
      content: "¡Hola! Soy un Agente Inteligente Basado en Reglas. Puedo ayudarte con:\n\n1. **OCR de PDFs** - Convertí archivos PDF escaneados a Markdown usando IA. Escribí 'ocr' o 'pdf' para empezar.\n2. **Control de Asistencia** - Calculá tu porcentaje de asistencia a materias. Escribí 'asistencia' para empezar.\n3. **Configurar API Key** - Configurá tu clave de Mistral para usar el OCR. Escribí 'configurar api key'.\n\n¿En qué puedo ayudarte?",
      timestamp: new Date(),
    }]);
  }, []);

  async function loadSubjects() {
    try {
      const data = await fetchSubjects();
      setSubjects(data);
    } catch (e) {
      console.error(e);
    }
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg: Message = {
      id: generateId(),
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const response = await sendMessage(input.trim(), context);

      let assistantContent = response.message;

      if (response.data?.action === "create_subject") {
        const pending = response.data.pendingSubject;
        const makeupDates = response.data.makeupDates ?? [];
        if (pending?.name && pending.start && pending.end && pending.weekdays && pending.minimumAttendancePercentage !== undefined) {
          await fetch("/api/asignaturas", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: pending.name,
              start: pending.start,
              end: pending.end,
              weekdays: pending.weekdays,
              minimumAttendancePercentage: pending.minimumAttendancePercentage,
              exams: pending.exams || [],
              makeupExams: makeupDates,
            }),
          });
        }
        await fetchSubjects().then(setSubjects);
        assistantContent = response.message + "\n\n✅ Materia guardada correctamente.";
      }

      if (response.data?.action === "save_api_key" && response.data.apiKey) {
        await saveAPIKey(response.data.apiKey);
        assistantContent = response.message;
      }

      if (assistantContent.includes("[LISTA_MATERIAS]")) {
        const list = subjects.map((s, i) => `${i + 1}. **${s.name}** (${s.start} al ${s.end})`).join("\n");
        assistantContent = assistantContent.replace("[LISTA_MATERIAS]", list || "No hay materias cargadas.");
      }

      const assistantMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: assistantContent,
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, assistantMsg]);
      setContext(response.context);
    } catch (err) {
      const errorMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "Error: " + (err instanceof Error ? err.message : "Error desconocido"),
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      const errorMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "Solo se permiten archivos PDF.",
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMsg]);
      return;
    }

    setProcessingOCR(true);

    const userMsg: Message = {
      id: generateId(),
      role: "user",
      content: `📎 Archivo adjunto: ${file.name}`,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, userMsg]);

    try {
      const result = await uploadPDF(file);

      const assistantMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: `✅ OCR completado. ${result.pages} página(s) procesada(s).\n\nEl contenido en Markdown está listo para descargar.`,
        timestamp: new Date(),
        markdown: result.markdown,
      };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (err) {
      const errorMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "Error procesando OCR: " + (err instanceof Error ? err.message : "Error desconocido"),
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setProcessingOCR(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function downloadMarkdown(content: string, filename: string) {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAddAbsence() {
    if (subjects.length === 0) {
      const errorMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "No hay materias cargadas. Creá una primero con 'asistencia' -> 'nueva'.",
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMsg]);
      return;
    }

    const rawInput = window.prompt("¿Qué día querés registrar? Ingresá YYYY-MM-DD o 'hoy' para el día actual.");
    if (!rawInput) return;

    let dateStr: string;
    const input = rawInput.trim().toLowerCase();
    if (input === "hoy") {
      dateStr = new Date().toLocaleDateString("sv-SE");
    } else {
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!datePattern.test(input)) {
        const errorMsg: Message = {
          id: generateId(),
          role: "assistant",
          content: "Formato de fecha inválido. Usá YYYY-MM-DD o 'hoy'.",
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, errorMsg]);
        return;
      }
      const testDate = new Date(input + "T00:00:00");
      if (isNaN(testDate.getTime())) {
        const errorMsg: Message = {
          id: generateId(),
          role: "assistant",
          content: "Fecha inválida. Usá YYYY-MM-DD o 'hoy'.",
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, errorMsg]);
        return;
      }
      dateStr = input;
    }

    for (const subject of subjects) {
      const weekdays = safeJsonParse<number[]>(subject.weekdays, []);
      if (!isClassDay(dateStr, weekdays)) continue;
      try {
        await registerAbsenceAPI(subject.id, dateStr);
      } catch (e) {
        console.error(e);
      }
    }

    const dateLabel = new Date(dateStr + "T00:00:00").toLocaleDateString("es-AR", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const msg: Message = {
      id: generateId(),
      role: "user",
      content: `Agregar falta (${dateLabel})`,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, msg]);
    setLoading(true);

    try {
      const results: string[] = [];
      for (const subject of subjects) {
        try {
          const data = await fetchAttendance(subject.id);
          results.push(`**${subject.name}**: ${data.percentage}% de asistencia (${data.presentCount}/${data.totalClasses} clases). Estado: ${data.status.replace("_", " ")}.`);
        } catch (e) {
          console.error(e);
        }
      }

      const assistantMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "Falta registrada. Aquí está el estado actual:\n\n" + results.join("\n"),
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, assistantMsg]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>🤖 Agente Inteligente</h1>
        <span className="subtitle">Basado en Reglas</span>
        <div className="header-actions">
          <button className="btn btn-secondary" onClick={() => setShowPanel(!showPanel)}>
            📚 Materias
          </button>
          <button className="btn btn-secondary" onClick={handleAddAbsence}>
            📋 Agregar falta
          </button>
        </div>
      </header>

      <div className="main">
        <div className={`chat-container ${showPanel ? "with-panel" : ""}`}>
          <div className="messages">
            {messages.map(msg => (
              <div key={msg.id} className={`message ${msg.role}`}>
                <div className="message-header">
                  <span className="message-role">{msg.role === "user" ? "Vos" : "Agente"}</span>
                  <span className="message-time">{formatTime(msg.timestamp)}</span>
                </div>
                <div className="message-content">
                  {msg.content.split("\n").map((line, i) => (
                    <p key={i} dangerouslySetInnerHTML={{ __html: renderMessageLine(line) }} />
                  ))}
                  {msg.markdown && (
                    <button
                      className="btn btn-primary btn-small"
                      onClick={() => downloadMarkdown(msg.markdown!, "documento.md")}
                    >
                      📥 Descargar Markdown
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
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

          <form className="input-container" onSubmit={handleSend}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              style={{ display: "none" }}
              onChange={handleFile}
            />
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || processingOCR}
              title="Adjuntar PDF"
            >
              📎
            </button>
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Escribí tu mensaje..."
              disabled={loading || processingOCR}
            />
            <button type="submit" className="btn btn-primary" disabled={loading || processingOCR || !input.trim()}>
              {processingOCR ? "⏳" : "Enviar"}
            </button>
          </form>
        </div>

        {showPanel && (
          <aside className="panel">
            <h2>📚 Materias</h2>
            {subjects.length === 0 ? (
              <p className="empty">No hay materias cargadas.</p>
            ) : (
              <ul className="asignaturas-list">
                {subjects.map(subject => (
                  <li key={subject.id} className="asignatura-item">
                    <strong>{subject.name}</strong>
                    <span className="asignatura-dates">{subject.start} → {subject.end}</span>
                    <span className="asignatura-dias">
                      {safeJsonParse<number[]>(subject.weekdays, []).map((d: number) =>
                        ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][d]
                      ).join(", ")}
                    </span>
                    <span className="asignatura-porcentaje">Min: {subject.minimumAttendancePercentage}%</span>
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

createRoot(document.getElementById("root")!).render(<App />);
