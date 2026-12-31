import matrixCss from "../styles/matrix.css?raw";

// Imprime un trozo de HTML en un marco aparte; desde el diálogo del navegador se guarda como PDF.
export function printHtml(html, title) {
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 150);
  frame.srcdoc = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title><style>body{margin:0;background:#fff}${matrixCss}</style></head><body>${html}</body></html>`;
  document.body.appendChild(frame);
}
