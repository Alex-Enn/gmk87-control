import http from 'node:http';
import { createWriteStream } from 'node:fs';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { extname, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import Busboy from 'busboy';
import {
  uploadImage,
  setLighting,
  readConfig,
  syncTime,
  getKeyboardInfo,
} from 'gmk87-hid-uploader';

const host = '127.0.0.1';
const port = 8787;
const root = fileURLToPath(new URL('./public/', import.meta.url));
let queue = Promise.resolve();

const effects = [
  'Выключено', 'Горизонтальное затухание', 'Горизонтальный импульс',
  'Водопад', 'Циклическая радуга', 'Дыхание', 'Постоянный цвет',
  'Подсветка нажатия', 'Распространение от нажатия', 'Подсветка ряда',
  'Случайный узор', 'Радужный цикл', 'Радужный водопад', 'Волна из центра',
  'Вращение вокруг J/K', 'Дождь', 'Волна влево-вправо',
  'Медленный цикл насыщенности', 'Медленная радуга из центра'
];

const presets = {
  work: { underglow: { effect: 6, brightness: 4, speed: 5, rainbow: 0, hue: { red: 255, green: 255, blue: 255 } } },
  evening: { underglow: { effect: 5, brightness: 3, speed: 7, rainbow: 0, hue: { red: 255, green: 90, blue: 20 } } },
  gaming: { underglow: { effect: 5, brightness: 9, speed: 1, rainbow: 0, hue: { red: 255, green: 0, blue: 0 } } },
  matrix: { underglow: { effect: 15, brightness: 7, speed: 2, rainbow: 0, hue: { red: 0, green: 255, blue: 0 } } },
  party: { underglow: { effect: 12, brightness: 9, speed: 0, rainbow: 1 } },
  off: { underglow: { effect: 0, brightness: 0 } }
};

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20_000) throw new Error('Слишком большой запрос');
  }
  return raw ? JSON.parse(raw) : {};
}

async function uploadForm(req) {
  const dir = await mkdtemp(join(tmpdir(), 'gmk87-upload-'));
  const files = {};
  const fields = {};
  try {
    await new Promise((resolve, reject) => {
      const parser = Busboy({ headers: req.headers, limits: { files: 2, fileSize: 25 * 1024 * 1024, fields: 4 } });
      const writes = [];
      parser.on('file', (name, stream, info) => {
        if (!['slot0', 'slot1'].includes(name)) return stream.resume();
        if (!info.mimeType.startsWith('image/')) return reject(new Error('Разрешены только изображения'));
        const safeName = `${name}${extname(basename(info.filename)).toLowerCase() || '.img'}`;
        const path = join(dir, safeName);
        files[name] = path;
        const out = createWriteStream(path);
        stream.on('limit', () => reject(new Error('Файл больше 25 МБ')));
        stream.pipe(out);
        writes.push(new Promise((ok, fail) => out.on('finish', ok).on('error', fail)));
      });
      parser.on('field', (name, value) => { fields[name] = value; });
      parser.on('error', reject);
      parser.on('close', () => Promise.all(writes).then(resolve, reject));
      req.pipe(parser);
    });
    if (!files.slot0 && !files.slot1) throw new Error('Выберите хотя бы одно изображение');
    const slot0 = files.slot0 || files.slot1;
    const slot1 = files.slot1 || files.slot0;
    const delay = Math.max(60, Math.min(Number(fields.frameDuration) || 100, 2000));
    await uploadImage(slot0, 0, { slot0File: slot0, slot1File: slot1, frameDuration: delay, showAfter: fields.showAfter !== 'false' });
    return { dir, duplicated: !files.slot0 || !files.slot1 };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

function validateLighting(value) {
  const u = value?.underglow;
  if (!u || typeof u !== 'object') throw new Error('Не переданы настройки подсветки');
  const ranges = { effect: [0, 18], brightness: [0, 9], speed: [0, 9], orientation: [0, 1], rainbow: [0, 1] };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (u[key] !== undefined && (!Number.isInteger(u[key]) || u[key] < min || u[key] > max)) {
      throw new Error(`Недопустимое значение ${key}`);
    }
  }
  if (u.hue) for (const key of ['red', 'green', 'blue']) {
    if (!Number.isInteger(u.hue[key]) || u.hue[key] < 0 || u.hue[key] > 255) throw new Error(`Недопустимый цвет ${key}`);
  }
  return { underglow: u };
}

async function api(req, res, path) {
  if (req.method === 'GET' && path === '/api/status') {
    const [info, config] = await Promise.all([Promise.resolve(getKeyboardInfo()), readConfig()]);
    return json(res, 200, { ok: true, info, config, effects });
  }
  if (req.method === 'POST' && path === '/api/lighting') {
    const changes = validateLighting(await body(req));
    await setLighting(changes);
    return json(res, 200, { ok: true, config: await readConfig() });
  }
  if (req.method === 'POST' && path.startsWith('/api/preset/')) {
    const name = path.split('/').pop();
    if (!presets[name]) return json(res, 404, { ok: false, error: 'Профиль не найден' });
    await setLighting(presets[name]);
    return json(res, 200, { ok: true, config: await readConfig() });
  }
  if (req.method === 'POST' && path === '/api/time') {
    await syncTime();
    return json(res, 200, { ok: true, synchronizedAt: new Date().toISOString() });
  }
  if (req.method === 'POST' && path === '/api/images') {
    const result = await uploadForm(req);
    await rm(result.dir, { recursive: true, force: true });
    return json(res, 200, { ok: true, duplicated: result.duplicated, config: await readConfig() });
  }
  return json(res, 404, { ok: false, error: 'Команда не найдена' });
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, `http://${host}:${port}`).pathname;
  try {
    if (path.startsWith('/api/')) {
      queue = queue.catch(() => {}).then(() => api(req, res, path));
      await queue;
      return;
    }
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (file.includes('..')) return json(res, 403, { ok: false });
    const data = await readFile(join(root, file));
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (error) {
    if (!res.headersSent) json(res, 500, { ok: false, error: error.message || String(error) });
  }
});

server.listen(port, host, () => console.log(`GMK87 Control: http://${host}:${port}`));
