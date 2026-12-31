// La app puede abrirse como página normal o dentro de Claude (vista previa), donde no se puede
// imprimir ni descargar directamente y la IA responde con la cuenta de quien la abre.
export const inClaude = typeof window !== "undefined" && typeof window.claude?.use === "function";

export async function saveFile(filename, text, type) {
  if (inClaude) {
    const downloads = await window.claude.use("downloads");
    if (!downloads) throw new Error("Aquí no se pueden descargar archivos.");
    await downloads.save({ filename, data: new Blob([text], { type }) });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
