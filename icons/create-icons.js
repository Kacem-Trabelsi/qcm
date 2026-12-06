/**
 * Script simple pour créer les icônes PNG.
 * 
 * Exécute dans le terminal :
 *   node icons/create-icons.js
 * 
 * Ou ouvre icons/generate-icons.html dans ton navigateur
 * et clique les boutons de téléchargement.
 */

const fs = require('fs');
const path = require('path');

// Minimal 16x16 PNG (purple square with Q)
// These are base64-encoded minimal PNG icons
const icons = {
  'icon16.png': createMinimalPNG(16),
  'icon48.png': createMinimalPNG(48),
  'icon128.png': createMinimalPNG(128),
};

function createMinimalPNG(size) {
  // Create a simple solid-color PNG
  // PNG structure: signature + IHDR + IDAT + IEND
  
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  
  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(size, 0);  // width
  ihdrData.writeUInt32BE(size, 4);  // height
  ihdrData.writeUInt8(8, 8);        // bit depth
  ihdrData.writeUInt8(2, 9);        // color type (RGB)
  ihdrData.writeUInt8(0, 10);       // compression
  ihdrData.writeUInt8(0, 11);       // filter
  ihdrData.writeUInt8(0, 12);       // interlace
  const ihdr = createChunk('IHDR', ihdrData);
  
  // Create raw pixel data (purple color #6366f1)
  const rawData = [];
  for (let y = 0; y < size; y++) {
    rawData.push(0); // filter byte (none)
    for (let x = 0; x < size; x++) {
      rawData.push(99, 102, 241); // RGB for #6366f1
    }
  }
  
  // Compress with zlib (deflate)
  const zlib = require('zlib');
  const compressed = zlib.deflateSync(Buffer.from(rawData));
  const idat = createChunk('IDAT', compressed);
  
  // IEND chunk
  const iend = createChunk('IEND', Buffer.alloc(0));
  
  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuffer, data]);
  
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// Write icons
const iconsDir = path.dirname(__filename || __dirname + '/create-icons.js');
for (const [filename, data] of Object.entries(icons)) {
  const filePath = path.join(__dirname, filename);
  fs.writeFileSync(filePath, data);
  console.log(`✅ Créé : ${filePath}`);
}

console.log('\n🎉 Icônes créées avec succès !');
