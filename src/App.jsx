import React, { useMemo, useRef, useState } from "react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

/* ====== Config básica ====== */
const LOGO_URL = "/logo-3do.jpg";       // asegúrate de que existe en /public
const WEBSITE  = "https://3dobserver.com/";

/* ====== Estructura que pediste ======
1. Zona interior
  1.1 Armario / Cuadro eléctrico
    1.1.1 Reposición de filtros de ventilación (guata recortada): completado o n/a + foto
    1.1.2 Verificar ventiladores en armario y calibrado termostato (activación/desactivación): completado o n/a + foto
  1.2 PC
    1.2.1 Verificar ventiladores y anclaje (Caja PC, CPU, tarjeta vídeo): completado o n/a
    1.2.2 Aspirado del PC y limpieza interior con pincel (mucho cuidado): completado o n/a
2. Zona exterior
  2.1 Cámaras, cableados y soportes
    2.1.1 Verificar estado cámaras y limpieza carcasa exterior: completado o n/a + foto
*/
const STEPS = [
  {
    id: "meta",
    title: "Datos generales",
    type: "meta",
    fields: [
      { key: "client",  label: "Cliente / Promotor", required: true },
      { key: "site",    label: "Parque eólico",      required: true },
      { key: "wtg",     label: "WTG (aerogenerador)",required: true },
      { key: "tech",    label: "Técnico",            required: true },
      { key: "date",    label: "Fecha",              required: true, type: "date" },
    ],
  },
  {
    id: "11",
    title: "1.1 Armario / Cuadro eléctrico",
    items: [
      {
        id: "1.1.1",
        label: "Reposición de filtros de ventilación en armario (guata recortada)",
        require: "pf",
        requirePhoto: true,
      },
      {
        id: "1.1.2",
        label: "Verificar ventiladores en armario y calibrado del termostato (activación/desactivación)",
        require: "pf",
        requirePhoto: true,
      },
    ],
  },
  {
    id: "12",
    title: "1.2 PC",
    items: [
      {
        id: "1.2.1",
        label: "Verificar ventiladores y anclaje (Caja PC, CPU, tarjeta vídeo)",
        require: "pf",
      },
      {
        id: "1.2.2",
        label: "Aspirado del PC y limpieza interior con pincel (mucho cuidado)",
        require: "pf",
      },
    ],
  },
  {
    id: "21",
    title: "2.1 Cámaras, cableados y soportes",
    items: [
      {
        id: "2.1.1",
        label: "Verificar estado cámaras y limpieza de carcasa exterior",
        require: "pf",
        requirePhoto: true,
      },
    ],
  },
  {
    id: "obs",
    title: "Observaciones",
    type: "notes",
  },
  {
    id: "review",
    title: "Revisión y PDF",
    type: "review",
  },
];

const PF = [
  { value: "ok", label: "Completado" },
  { value: "na", label: "N/A" },
];

/* ====== Componente ====== */
export default function App() {
  const [meta, setMeta] = useState({
    client: "", site: "", wtg: "", tech: "", date: new Date().toISOString().slice(0,10)
  });

  // answers: { [id]: { pf: 'ok'|'na'|'', photos: [dataUrl] } }
  const [answers, setAnswers] = useState({});
  const [notes, setNotes] = useState("");
  const [stepIndex, setStepIndex] = useState(0);

  const reportRef = useRef(null);

  const setPF = (id, v) => {
    setAnswers(prev => ({ ...prev, [id]: { ...(prev[id]||{}), pf: v } }));
  };

  const addPhotos = async (id, files) => {
    const readers = await Promise.all(
      Array.from(files).map(
        f => new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result);
          r.onerror = rej;
          r.readAsDataURL(f);
        })
      )
    );
    setAnswers(prev => ({
      ...prev,
      [id]: { ...(prev[id]||{}), photos: [ ...(prev[id]?.photos || []), ...readers ] }
    }));
  };

  const canGoNext = useMemo(() => {
    const step = STEPS[stepIndex];
    if (!step) return false;

    if (step.type === "meta") {
      return step.fields.every(f => {
        const v = meta[f.key];
        return f.required ? String(v||"").trim().length > 0 : true;
      });
    }

    if (step.type === "notes") return true;
    if (step.type === "review") return true;

    if (step.items?.length) {
      for (const it of step.items) {
        const a = answers[it.id] || {};
        if (it.require === "pf" && !a.pf) return false;
        if (it.requirePhoto && (!a.photos || a.photos.length === 0)) return false;
      }
      return true;
    }

    return true;
  }, [stepIndex, meta, answers]);

  const goNext = () => {
    if (!canGoNext) return;
    setStepIndex(i => Math.min(i+1, STEPS.length-1));
  };
  const goPrev = () => setStepIndex(i => Math.max(i-1, 0));

  const kpi = useMemo(() => {
    let ok=0, na=0, total=0;
    for (const s of STEPS) {
      if (!s.items) continue;
      for (const it of s.items) {
        if (it.require === "pf") {
          total++;
          const v = answers[it.id]?.pf;
          if (v === "ok") ok++;
          else if (v === "na") na++;
        }
      }
    }
    return { ok, na, total };
  }, [answers]);

  /* ========== PDF (paginado + header + pie) ========== */
  async function generatePDF() {
    try {
      if (!reportRef.current) return;

      const pdf   = new jsPDF({ unit: "px", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 24;

      // ---- Header temporal en DOM
      const header = document.createElement("div");
      header.style.padding = "16px";
      header.style.fontFamily = "Inter, system-ui, Segoe UI, Roboto, Arial, sans-serif";
      header.style.position = "fixed";
      header.style.left = "-10000px";
      header.style.top = "0";
      header.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h2 style="margin:0 0 4px 0">Informe de Mantenimiento — 3D Observer (360º)</h2>
            <div style="font-size:12px;opacity:0.8">
              Cliente: ${meta.client || ""} · Parque: ${meta.site || ""} · WTG: ${meta.wtg || ""} · Fecha: ${meta.date || ""} · Técnico: ${meta.tech || ""}
            </div>
          </div>
          <img src="${LOGO_URL}" style="height:36px;object-fit:contain;margin-left:12px" />
        </div>`;
      document.body.appendChild(header);

      const headCanvas = await html2canvas(header, {
        scale: 2,
        backgroundColor: "rgb(255, 255, 255)",
        useCORS: true,
      });
      document.body.removeChild(header);

      const headImgW = pageW - margin*2;
      const headImgH = (headImgW * headCanvas.height) / headCanvas.width;
      const headImg  = headCanvas.toDataURL("image/png");

      pdf.addImage(headImg, "PNG", margin, margin, headImgW, headImgH);

      // ---- Captura del informe completo
      const bodyCanvas = await html2canvas(reportRef.current, {
        scale: 2,
        backgroundColor: "rgb(255, 255, 255)",
        useCORS: true,
        logging: false,
      });

      const imgW = pageW - margin*2;
      const imgH = (imgW * bodyCanvas.height) / bodyCanvas.width;

      let y = margin + headImgH + 12;
      const availH = pageH - y - margin;

      if (imgH <= availH) {
        pdf.addImage(bodyCanvas.toDataURL("image/png"), "PNG", margin, y, imgW, imgH);
      } else {
        // paginado
        let sY = 0;
        const sliceRatio  = availH / imgH;
        const sliceHeight = Math.floor(bodyCanvas.height * sliceRatio);

        while (sY < bodyCanvas.height) {
          const part = document.createElement("canvas");
          part.width  = bodyCanvas.width;
          part.height = Math.min(sliceHeight, bodyCanvas.height - sY);
          const ctx = part.getContext("2d");
          ctx.drawImage(
            bodyCanvas,
            0, sY, bodyCanvas.width, part.height,
            0, 0, part.width, part.height
          );

          const partH = (imgW * part.height) / part.width;
          pdf.addImage(part.toDataURL("image/png"), "PNG", margin, y, imgW, partH);

          sY += sliceHeight;
          if (sY < bodyCanvas.height) {
            pdf.addPage();
            pdf.addImage(headImg, "PNG", margin, margin, headImgW, headImgH);
            y = margin + headImgH + 12;
          }
        }
      }

      // ---- Pie
      pdf.setFontSize(10);
      pdf.setTextColor(100);
      const footerText = "\u00A9 3D Observer — " + WEBSITE; // ©
      pdf.text(footerText, pageW/2, pageH - 20, { align: "center" });

      const fileName =
        "Informe_3DO_" +
        (meta.site || "Parque") + "_" +
        (meta.wtg  || "WTG")   + "_" +
        (meta.date || "Fecha") + ".pdf";

      pdf.save(fileName);
    } catch (e) {
      console.error("Error generando PDF:", e);
      alert("No se pudo generar el PDF. Abre la consola (F12) para ver el error.");
    }
  }

  /* ========== UI (simple, clara y consistente) ========== */
  const step = STEPS[stepIndex];

  return (
    <div style={{ fontFamily: "Inter, system-ui, Segoe UI, Roboto, Arial, sans-serif", color: "#1f2937" }}>
      {/* Topbar */}
      <header style={{ padding: "10px 16px", borderBottom: "1px solid #e5e7eb", display: "flex", alignItems: "center", gap: 10 }}>
        <img src={LOGO_URL} alt="3DO" style={{ height: 24 }} />
        <div style={{ fontWeight: 600 }}>3DO — Mantenimiento 360º</div>
        <div style={{ marginLeft: "auto", fontSize: 12, opacity: .7 }}>Paso {stepIndex+1} de {STEPS.length}</div>
      </header>

      {/* Barra de progreso */}
      <div style={{ height: 6, background: "#eef2ff" }}>
        <div style={{
          width: `${((stepIndex+1)/STEPS.length)*100}%`,
          height: "100%", background: "#4452fe", transition: "width .25s"
        }}/>
      </div>

      <main style={{ maxWidth: 960, margin: "18px auto", padding: "0 12px" }}>
        {/* Tabs / pasos */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          {STEPS.map((s, i) => (
            <div key={s.id}
                 style={{
                   fontSize: 12,
                   padding: "6px 10px",
                   borderRadius: 999,
                   border: "1px solid #e5e7eb",
                   background: i === stepIndex ? "#f1f5ff" : "#fff",
                   color: i === stepIndex ? "#2237ff" : "#111827",
                   cursor: "default"
                 }}>
              {i+1}. {s.title}
            </div>
          ))}
        </div>

        {/* Contenido del paso */}
        {step?.type === "meta" && (
          <div style={{ background:"#fff", border:"1px solid #e5e7eb", borderRadius:12, padding:16 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Datos generales</h2>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(240px, 1fr))", gap:12, marginTop:12 }}>
              {step.fields.map(f => (
                <div key={f.key}>
                  <div style={{ fontSize: 12, marginBottom: 4 }}>{f.label}</div>
                  {f.type === "date" ? (
                    <input type="date" value={meta[f.key]||""}
                           onChange={e => setMeta({ ...meta, [f.key]: e.target.value })}
                           style={{ width:"100%", border:"1px solid #d1d5db", borderRadius:8, padding:"8px 10px" }}/>
                  ) : (
                    <input value={meta[f.key]||""}
                           onChange={e => setMeta({ ...meta, [f.key]: e.target.value })}
                           style={{ width:"100%", border:"1px solid #d1d5db", borderRadius:8, padding:"8px 10px" }}/>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step?.items && (
          <div style={{ background:"#fff", border:"1px solid #e5e7eb", borderRadius:12, padding:16 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>{step.title}</h2>
            <div style={{ display:"grid", gap:10, marginTop:12 }}>
              {step.items.map(it => {
                const a = answers[it.id] || {};
                return (
                  <div key={it.id} style={{ border:"1px solid #e5e7eb", borderRadius:12, padding:12 }}>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>{it.id} — {it.label}</div>
                    <div style={{ display:"grid", gridTemplateColumns:"160px 1fr", gap:12, alignItems:"center" }}>
                      <select
                        value={a.pf || ""}
                        onChange={e => setPF(it.id, e.target.value)}
                        style={{ border:"1px solid #d1d5db", borderRadius:8, padding:"8px 10px" }}>
                        <option value="">Seleccionar…</option>
                        {PF.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>

                      {it.requirePhoto && (
                        <div>
                          <label style={{ fontSize:12, display:"block", marginBottom: 6 }}>Evidencias (foto)</label>
                          <input type="file" accept="image/*" multiple
                                 onChange={e => e.target.files && addPhotos(it.id, e.target.files)} />
                          {!!a.photos?.length && (
                            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(100px,1fr))", gap:8, marginTop:8 }}>
                              {a.photos.map((p, idx) => (
                                <img key={idx} src={p} alt="" style={{ width:"100%", height:80, objectFit:"cover", borderRadius:8, border:"1px solid #e5e7eb" }} />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step?.type === "notes" && (
          <div style={{ background:"#fff", border:"1px solid #e5e7eb", borderRadius:12, padding:16 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Observaciones</h2>
            <textarea rows={6} value={notes} onChange={e => setNotes(e.target.value)}
                      placeholder="Incidencias detectadas, repuestos, acciones correctivas, riesgos HSE, etc."
                      style={{ width:"100%", marginTop:12, border:"1px solid #d1d5db", borderRadius:12, padding:12 }}/>
          </div>
        )}

        {step?.type === "review" && (
          <div style={{ background:"#fff", border:"1px solid #e5e7eb", borderRadius:12, padding:16 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Revisión y PDF</h2>
            <div style={{ fontSize:13, marginTop:6, marginBottom:10, opacity:.8 }}>
              OK: {kpi.ok} · N/A: {kpi.na} · Total: {kpi.total}
            </div>

            {/* Reporte completo a capturar */}
            <div ref={reportRef}>
              <h3 style={{ margin:"6px 10px 0" }}>Resumen del mantenimiento</h3>

              <div style={{
                border:"1px solid #e5e7eb",
                borderRadius:12,
                padding:12,
                display:"grid",
                gap:10,
                marginTop: 6
              }}>
                <div style={{ fontSize:14, color:"#0f172a" }}>
                  <b>Cliente:</b> {meta.client || "-"} · <b>Parque:</b> {meta.site || "-"} · <b>WTG:</b> {meta.wtg || "-"} · <b>Fecha:</b> {meta.date} · <b>Técnico:</b> {meta.tech || "-"}
                </div>

                {[...STEPS.filter(s => s.items)].map(s => (
                  <div key={s.id} style={{ borderTop:"1px solid #e5e7eb", paddingTop:8 }}>
                    <h4 style={{ margin:"0 6px", fontSize:15 }}>{s.title}</h4>
                    {s.items.map(it => {
                      const a = answers[it.id] || {};
                      return (
                        <div key={it.id} style={{ display:"grid", gridTemplateColumns:"1fr 120px", gap:12, alignItems:"center", padding:"6px 6px" }}>
                          <div>
                            <div style={{ fontWeight:600 }}>{it.id} — {it.label}</div>
                            <div style={{ fontSize:13, opacity:.75 }}>
                              {a.pf === "ok" ? "Completado" : a.pf === "na" ? "N/A" : "—"}
                            </div>
                          </div>
                          {it.requirePhoto && a.photos?.length ? (
                            <img src={a.photos[0]} alt="" style={{ width:"100%", height:68, objectFit:"cover", borderRadius:8, border:"1px solid #e5e7eb" }}/>
                          ) : <div/>}
                        </div>
                      );
                    })}
                  </div>
                ))}

                <div style={{ borderTop:"1px solid #e5e7eb", paddingTop:8 }}>
                  <b>Observaciones</b>
                  <div style={{ marginTop:6 }}>{notes || "—"}</div>
                </div>
              </div>
            </div>

            <div style={{ display:"flex", justifyContent:"flex-end", marginTop:12 }}>
              <button onClick={generatePDF}
                      style={{ background:"#2237ff", color:"#fff", border:"1px solid #2237ff", borderRadius:10, padding:"10px 14px", cursor:"pointer" }}>
                Generar PDF (informe completo)
              </button>
            </div>
          </div>
        )}

        {/* Navegación */}
        <div style={{ display:"flex", gap:8, marginTop:14 }}>
          <button onClick={goPrev} disabled={stepIndex===0}
                  style={{ border:"1px solid #d1d5db", background:"#fff", borderRadius:10, padding:"8px 12px", cursor: stepIndex===0 ? "not-allowed":"pointer", opacity: stepIndex===0? .5:1 }}>
            ← Anterior
          </button>
          <button onClick={goNext} disabled={!canGoNext}
                  style={{ border:"1px solid #2237ff", background: canGoNext? "#2237ff":"#bfc7ff", color:"#fff", borderRadius:10, padding:"8px 12px", cursor: canGoNext? "pointer":"not-allowed" }}>
            Siguiente →
          </button>
        </div>

        <footer style={{ textAlign:"center", marginTop:28, fontSize:12, opacity:.6 }}>
          © 3D Observer — {WEBSITE}
        </footer>
      </main>
    </div>
  );
}
