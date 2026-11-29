// Browser downloads: one file, or several files in a ZIP. The ZIP is built by a function that needs no page, so it can be tested.
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const dataUrlToBlob = (url) => fetch(url).then((r) => r.blob());

export async function saveDataUrl(url, filename) {
  saveBlob(await dataUrlToBlob(url), filename);
}

// files: [{ name, url (data URL) } | { name, text }]. Resolves to a ZIP as a Blob.
export async function buildZip(files) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const f of files) {
    if (f.text != null) zip.file(f.name, f.text);
    else zip.file(f.name, await dataUrlToBlob(f.url));
  }
  return zip.generateAsync({ type: "blob" });
}

export async function saveZip(files, zipName) {
  saveBlob(await buildZip(files), zipName);
}
