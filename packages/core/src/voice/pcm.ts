// NATIVE.md §3.2/§3.9 (2026-08-04) — PCM/base64 yardımcıları,
// apps/web/lib/voice/webrtc-client.ts'ten AYNEN taşınan matematik
// (floatTo16BitPCM), ama base64 kodlama/çözme YENİDEN yazıldı: web
// sürümü `btoa`/`atob` (tarayıcı global'i) kullanıyordu — RN'de bu
// global'ler garanti değil (Hermes bazı sürümlerde sağlıyor, bazılarında
// yok). Bu yüzden SIFIR global bağımlılığı olan, elle yazılmış, saf bir
// base64 implementasyonu — hem web hem native'de BİREBİR aynı davranış,
// hiçbir platform API'sine muhtaç değil.

export function floatTo16BitPCM(input: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

export function int16ToFloat32(int16: Int16Array): Float32Array {
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    const v = int16[i];
    float32[i] = v / (v < 0 ? 0x8000 : 0x7fff);
  }
  return float32;
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Global'siz (btoa yok) base64 kodlama — web ve native'de birebir aynı. */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;

    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? "=" : B64_CHARS[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? "=" : B64_CHARS[b2 & 0x3f];
  }
  return out;
}

/** Global'siz (atob yok) base64 çözme — web ve native'de birebir aynı. */
export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/=+$/, "");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const val = B64_CHARS.indexOf(ch);
    if (val === -1) continue; // boşluk/whitespace'i sessizce atla
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  return bytesToBase64(new Uint8Array(buffer));
}

export function base64ToInt16Array(base64: string): Int16Array {
  const bytes = base64ToBytes(base64);
  // Uint8Array.buffer hizalaması garanti değil; kopyalayarak güvenli Int16Array üret.
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
}
