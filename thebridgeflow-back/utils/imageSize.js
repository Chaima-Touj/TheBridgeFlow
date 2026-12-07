/* Dimensions d'une image matricielle (PNG, GIF, WebP, JPEG) lues dans son
   en-tête, sans dépendance : utilisées pour les attributs width/height des
   <img> du document servi aux robots. Fonction PURE, testée dans
   tests/imageSize.test.js. Format inconnu ou en-tête tronqué → null. */

const valid = (width, height) => (
  Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 ? { width, height } : null
);

function pngSize(buffer) {
  if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47 || buffer.toString("ascii", 12, 16) !== "IHDR") return null;
  return valid(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
}

function gifSize(buffer) {
  if (buffer.length < 10 || !/^GIF8[79]a$/.test(buffer.toString("ascii", 0, 6))) return null;
  return valid(buffer.readUInt16LE(6), buffer.readUInt16LE(8));
}

function webpSize(buffer) {
  if (buffer.length < 30 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buffer.toString("ascii", 12, 16);
  // Avec perte : code de départ 9d 01 2a puis largeur et hauteur sur 14 bits.
  if (chunk === "VP8 " && buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
    return valid(buffer.readUInt16LE(26) & 0x3fff, buffer.readUInt16LE(28) & 0x3fff);
  }
  // Sans perte : signature 0x2f puis (largeur - 1) et (hauteur - 1) sur 14 bits.
  if (chunk === "VP8L" && buffer[20] === 0x2f) {
    const bits = buffer.readUInt32LE(21);
    return valid((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  // Format étendu : (largeur - 1) et (hauteur - 1) sur 24 bits.
  if (chunk === "VP8X") return valid(buffer.readUIntLE(24, 3) + 1, buffer.readUIntLE(27, 3) + 1);
  return null;
}

// Marqueurs SOF (début d'image) : C0–CF sauf C4 (DHT), C8 (JPG) et CC (DAC).
const isStartOfFrame = (marker) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

function jpegSize(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    const marker = buffer[offset + 1];
    // Octets de remplissage 0xFF et marqueurs sans longueur.
    if (marker === 0xff) { offset += 1; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { offset += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2) return null;
    if (isStartOfFrame(marker)) {
      if (offset + 9 > buffer.length) return null;
      return valid(buffer.readUInt16BE(offset + 7), buffer.readUInt16BE(offset + 5));
    }
    offset += 2 + length;
  }
  return null;
}

export function imageSize(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  return pngSize(buffer) || gifSize(buffer) || webpSize(buffer) || jpegSize(buffer);
}
