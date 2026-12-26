const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createApp } = require('./server');

const today = '2028-02-28';
const tomorrow = '2028-02-29';
const order = (customer, day = today, prescription = null) => ({ customer, day, prescription });
const item = (orderId, drug, quantity) => ({ orderId, drug, quantity });

// Тесты запускают настоящий HTTP-сервер на свободном порту с отдельной БД.
async function open(file = ':memory:', day = today) {
  const server = createApp(file, day);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const root = 'http://127.0.0.1:' + server.address().port;

  async function call(method, resource, data, status = 200) {
    const response = await fetch(root + '/api/' + resource, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    assert.equal(response.status, status, result.error);
    return result;
  }

  return { call, root, stop: () => new Promise(resolve => server.close(resolve)) };
}

test('Доступ к модулям клиента и защита файла базы', async context => {
  const { root, stop } = await open();
  context.after(stop);
  const files = ['/', '/style.css', '/app.js', '/api.js', '/views.js', '/forms.js', '/assets/actions.svg'];
  for (const file of files) assert.equal((await fetch(root + file)).status, 200);
  assert.equal((await fetch(root + '/pharmacy.sqlite')).status, 404);
});

test('ФИО, дата и неизменяемые идентификаторы', async context => {
  const { call, stop } = await open();
  context.after(stop);
  await call('POST', 'orders', order('Иванов', '2028-02-27'), 422);
  await call('POST', 'orders', order('Иванов', '2028-02-30'), 422);
  await call('POST', 'orders', order(' '), 422);
  const { id } = await call('POST', 'orders', order('Иванов'), 201);
  await call('PUT', 'orders/' + id, { ...order('Иванов'), id: 'X' }, 422);
  const line = await call('POST', 'items', item(id, 1, 2), 201);
  await call('PUT', 'items/' + line.id, { ...item(id, 1, 2), id: 'X' }, 422);
});

test('Проверка рецепта и перенос всего резерва без смены ID', async context => {
  const { call, stop } = await open();
  context.after(stop);
  const first = await call('POST', 'orders', order('Иванов', today, 3), 201);
  const second = await call('POST', 'orders', order('Петрова', tomorrow, 5), 201);
  await call('POST', 'items', item(second.id, 3, 1), 409);
  for (const value of [-1, 0, 2.2, '2']) {
    await call('POST', 'items', item(first.id, 3, value), 422);
  }

  const line = await call('POST', 'items', item(first.id, 3, 12), 201);
  const resource = 'items/' + line.id;
  await call('PUT', resource, item(first.id, 3, 13), 409);
  await call('PUT', resource, item(second.id, 3, 12), 409);
  await call('PUT', 'orders/' + first.id, order('Иванов'), 409);
  assert.equal((await call('GET', 'orders'))[0].items[0].quantity, 12);

  await call('PUT', 'orders/' + second.id, order('Петрова', tomorrow, 3));
  await call('PUT', resource, item(second.id, 3, 12));
  assert.equal((await call('GET', 'orders'))[1].items[0].id, line.id);
  await call('POST', 'items', item(first.id, 3, 1), 409);
  await call('PUT', resource, item(second.id, 1, 7));
  assert.equal((await call('GET', 'drugs'))[2].available, 12);
  await call('DELETE', resource);
  assert.equal((await call('GET', 'drugs'))[0].available, 48);
});

test('Два заказа делят остаток. Удаление освобождает резерв', async context => {
  const { call, stop } = await open();
  context.after(stop);
  const first = await call('POST', 'orders', order('Иванов'), 201);
  const second = await call('POST', 'orders', order('Петрова'), 201);
  await call('POST', 'items', item(first.id, 1, 40), 201);
  await call('POST', 'items', item(second.id, 1, 10), 409);
  await call('POST', 'items', item(second.id, 1, 8), 201);
  assert.equal((await call('GET', 'drugs'))[0].available, 0);
  await call('DELETE', 'orders/' + first.id);
  assert.equal((await call('GET', 'drugs'))[0].available, 40);
});

test('Смена дня, отгрузка и случайное пополнение', async context => {
  const { call, stop } = await open();
  context.after(stop);
  for (const [day, quantity] of [[today, 7], [tomorrow, 9]]) {
    const { id } = await call('POST', 'orders', order('Иванов', day), 201);
    await call('POST', 'items', item(id, 1, quantity), 201);
  }
  const { state, sent } = await call('POST', 'day', { day: today });
  assert.equal(sent, 1);
  assert.equal(state.day, tomorrow);
  assert.equal(state.orders.length, 1);
  assert.equal(state.orders[0].day, tomorrow);
  const shift = state.journal[0];
  assert.equal(shift.orders[0].items[0].quantity, 7);
  assert.equal(shift.delivery.length, 8);
  for (const entry of shift.delivery) assert.ok(entry.quantity >= 1 && entry.quantity <= 10);
  assert.equal(state.drugs[0].available, 48 - 7 - 9 + shift.delivery[0].quantity);
  await call('POST', 'day', { day: today }, 409);
});

test('Смена без заказов и переход на новый год', async context => {
  const { call, stop } = await open(':memory:', '2028-12-31');
  context.after(stop);
  const { state, sent } = await call('POST', 'day', { day: '2028-12-31' });
  assert.equal(sent, 0);
  assert.equal(state.day, '2029-01-01');
  assert.equal(state.journal[0].delivery.length, 8);
});

test('Перезапуск и просроченные заказы', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'trvp019-'));
  const file = path.join(directory, 'test.sqlite');
  let session = await open(file, today);
  try {
    const { id } = await session.call('POST', 'orders', order('Иванов'), 201);
    await session.call('POST', 'items', item(id, 1, 4), 201);
    await session.call('POST', 'orders', order('Петрова', tomorrow), 201);
    await session.stop();

    session = await open(file, tomorrow);
    const state = await session.call('GET', 'state');
    assert.deepEqual(state.orders.map(entry => entry.customer), ['Петрова']);
    assert.equal(state.drugs[0].available, 48);
    await session.call('POST', 'day', { day: tomorrow });
    await session.stop();

    session = await open(file, tomorrow);
    assert.equal((await session.call('GET', 'state')).day, '2028-03-01');
  } finally {
    await session.stop();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
