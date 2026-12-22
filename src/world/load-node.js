import { readFile } from 'node:fs/promises';
import { loadPack } from './field.js';
export const loadMap = (id) => loadPack(async (f) => { const b = await readFile(new URL(`../../public/maps/${id}/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); });
