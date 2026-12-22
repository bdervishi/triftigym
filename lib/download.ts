/** Offers a file for download in the browser. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  // Safari reads the blob only after the click has returned: releasing the URL at once loses the download.
  setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 10_000);
}
