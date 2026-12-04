export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

export const fromHex = (hex: string) =>
  Uint8Array.from(hex.trim().split(/\s+/), (b) => Number.parseInt(b, 16));
