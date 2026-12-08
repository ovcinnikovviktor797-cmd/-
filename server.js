// Vita <-> этот сервер <-> Firebase Realtime Database. Нужен Node.js 18+
const http = require('http');
const DB = 'https://vitacord-1430b-default-rtdb.firebaseio.com';
const SECRET = 'Yspft5WsEvyWz7TSuCxvaWbJUUQrqy5Pr98h2cGP';
const KEY = '1f83a083d743c6e299d11d479408fae9';
const DB = process.env.FIREBASE_URL;        // https://xxx.firebaseio.com (без / в конце)
const SECRET = process.env.FIREBASE_SECRET; // секрет базы
const KEY = process.env.APP_KEY;            // любой пароль, его же шлёт Vita
const PORT = process.env.PORT || 8080;
if (!DB || !SECRET || !KEY) {
  console.error('FIREBASE_URL:', DB ? 'есть' : 'НЕТ');
  console.error('FIREBASE_SECRET:', SECRET ? 'есть' : 'НЕТ');
  console.error('APP_KEY:', KEY ? 'есть' : 'НЕТ');
  process.exit(1);
}

function reply(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 10000) throw new Error('too big');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function firebase(path, query = {}, options = {}) {
  const params = new URLSearchParams({ ...query, auth: SECRET });
  const r = await fetch(`${DB}/${path}.json?${params}`, options);
  if (!r.ok) throw new Error('firebase ' + r.status);
  return r.json();
}

const validChat = (c) => typeof c === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(c);

http.createServer(async (req, res) => {
  try {
    if (req.headers['x-app-key'] !== KEY) return reply(res, 401, { error: 'bad key' });
    const url = new URL(req.url, 'http://localhost');

    // GET /messages?chat=main  -> последние 30 сообщений
    if (req.method === 'GET' && url.pathname === '/messages') {
      const chat = url.searchParams.get('chat');
      if (!validChat(chat)) return reply(res, 400, { error: 'bad chat' });
      const data = await firebase(`chats/${chat}`, { orderBy: '"$key"', limitToLast: '30' });
      const list = Object.entries(data || {})
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([id, m]) => ({ id, ...m }));
      return reply(res, 200, list);
    }

    // POST /send  {"chat":"main","user":"vita","text":"привет"}
    if (req.method === 'POST' && url.pathname === '/send') {
      const { chat, user, text } = await readJson(req);
      if (!validChat(chat) || !user || !text) return reply(res, 400, { error: 'bad data' });
      const result = await firebase(`chats/${chat}`, {}, {
        method: 'POST',
        body: JSON.stringify({ user: String(user), text: String(text), time: Date.now() }),
      });
      return reply(res, 200, { id: result.name });
    }

    reply(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    reply(res, 500, { error: 'server error' });
  }
}).listen(PORT, () => console.log('Слушаю порт ' + PORT));
