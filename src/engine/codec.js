/** Stable little-endian float encoding for browser saves and portable exports. */
export function encodeFloat32(values) {
  const bytes = new Uint8Array(values.length * 4);
  const dv = new DataView(bytes.buffer);
  for (let i = 0; i < values.length; i++) dv.setFloat32(i * 4, values[i], true);
  let text = '';
  for (let i = 0; i < bytes.length; i += 16384) {
    text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return btoa(text);
}
export function decodeFloat32(encoded, count) {
  if (typeof encoded !== 'string' || encoded.length > count * 8) throw new Error('Bad mineral encoding');
  const bin = atob(encoded);
  if (bin.length !== count * 4) throw new Error('Wrong mineral field length');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dv = new DataView(bytes.buffer);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const v = dv.getFloat32(i * 4, true);
    if (!Number.isFinite(v) || v < 0 || v > 1e6) throw new Error('Invalid mineral value');
    out[i] = v;
  }
  return out;
}
/** FNV-1a checksum for accidental corruption detection, not authentication. */
export function checksum(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h = Math.imul(h ^ (c & 255), 16777619);
    h = Math.imul(h ^ (c >>> 8), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
