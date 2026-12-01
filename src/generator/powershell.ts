export const psQuote = (value: string): string => "'" + value.replaceAll("'", "''") + "'";

export function utf8Base64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// Windows PowerShell 5.1 reads a BOM-less .ps1 file using the ANSI code page.
// Keep Unicode app names and UI text intact when embedded files are written.
export const utf8FileBase64 = (value: string): string => utf8Base64('\uFEFF' + value);
