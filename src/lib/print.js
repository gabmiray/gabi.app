import matrixCss from "../styles/matrix.css?raw";
import { inClaude, saveFile } from "./host.js";

// Imprime en un marco aparte; desde el diálogo del navegador se guarda como PDF.
export async function printHtml(html, title) {
  const page = (extra = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title><style>body{margin:0;background:#fff}${matrixCss}</style></head><body>${html}${extra}</body></html>`;
  if (inClaude) {
    // En la vista previa se descarga una hoja que, al abrirla, lanza la impresión.
    await saveFile(`${title}.html`, page("<script>onload=()=>print()</script>"), "text/html");
    return;
  }
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 150);
  frame.srcdoc = page();
  document.body.appendChild(frame);
}
