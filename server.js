const http = require('node:http');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { openDatabase } = require('./database');
const { saveOrder, deleteOrder } = require('./orders');
const { saveItem, deleteItem } = require('./items');
const { finishDay } = require('./shifts');
const { check } = require('./validation');

const resources = {
  orders: { save: saveOrder, remove: deleteOrder },
  items: { save: saveItem, remove: deleteItem }
};

const publicFiles = {
  'index.html': 'text/html',
  'style.css': 'text/css',
  'app.js': 'text/javascript',
  'api.js': 'text/javascript',
  'views.js': 'text/javascript',
  'forms.js': 'text/javascript',
  'assets/actions.svg': 'image/svg+xml'
};

function sendJson(response, status, result) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(result));
}

async function readJson(request) {
  const type = request.headers['content-type']?.split(';')[0];
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    check(body.length < 16384, 'Слишком большой запрос', 413);
  }
  if (!body && request.method === 'DELETE') return {};
  check(type === 'application/json', 'Нужен application/json', 415);

  let data;
  try {
    data = JSON.parse(body);
  } catch {
    check(false, 'Ошибка JSON', 400);
  }
  check(data && typeof data === 'object' && !Array.isArray(data), 'Ожидается объект JSON', 400);
  check(!Object.hasOwn(data, 'id'), 'ID назначается сервером и не изменяется');
  return data;
}

function readResource(db, url, response) {
  if (url === '/api/state') return sendJson(response, 200, db.state());
  if (url === '/api/orders') return sendJson(response, 200, db.orders());
  if (url === '/api/drugs') return sendJson(response, 200, db.inventory());

  // Из браузера разрешено запрашивать только файлы интерфейса.
  const name = url === '/' ? 'index.html' : url.slice(1);
  check(Object.hasOwn(publicFiles, name), 'Ресурс не найден', 404);
  const content = readFileSync(path.join(__dirname, 'public', name));
  response.writeHead(200, {
    'Content-Type': publicFiles[name] + '; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  response.end(content);
}

function writeResource(db, method, url, data) {
  if (method === 'POST' && url === '/api/day') return finishDay(db, data.day);

  const match = url.match(/^\/api\/(orders|items)(?:\/([a-f0-9-]+))?$/);
  check(match, 'Ресурс не найден', 404);
  const [, resource, id] = match;
  const handler = resources[resource];
  check(id ? ['PUT', 'DELETE'].includes(method) : method === 'POST', 'Недопустимый метод', 405);
  if (method === 'DELETE') return handler.remove(db, id);
  return handler.save(db, id, data);
}

function createApp(file = path.join(__dirname, 'pharmacy.sqlite'), today) {
  const db = openDatabase(file, today);
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost').pathname;
      const method = request.method;
      if (method === 'GET') return readResource(db, url, response);

      const data = await readJson(request);
      const result = db.transaction(() => writeResource(db, method, url, data));
      const created = method === 'POST' && url !== '/api/day';
      sendJson(response, created ? 201 : 200, { ...result, state: db.state() });
    } catch (error) {
      if (!error.status) console.error(error);
      sendJson(response, error.status || 500, {
        error: error.status ? error.message : 'Ошибка сервера'
      });
    }
  });
  server.on('close', db.close);
  return server;
}

module.exports = { createApp };

if (require.main === module) {
  const url = 'http://127.0.0.1:3019/';
  createApp().listen(3019, '127.0.0.1', () => {
    console.log('ТРВП-019 · ' + url + '   Ctrl+C — остановить');
    if (process.argv.includes('--open') && process.platform === 'win32') {
      require('node:child_process').spawn('explorer.exe', [url], { windowsHide: true });
    }
  });
}
