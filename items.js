const { randomUUID } = require('node:crypto');
const { findOrder } = require('./orders');
const { check, checkPrescription } = require('./validation');

function findItem(db, id) {
  const item = db.get('SELECT * FROM items WHERE id = ?', id);
  check(item, 'Позиция не найдена', 404);
  return item;
}

function saveItem(db, id, data) {
  const { orderId, drug: drugId, quantity } = data;
  const previous = id ? findItem(db, id) : null;
  check(typeof orderId === 'string', 'Укажите заказ');
  const order = findOrder(db, orderId);
  const drug = db.inventory().find(entry => entry.id === drugId);
  check(drug, 'Выберите препарат');
  check(Number.isSafeInteger(quantity) && quantity > 0,
    'Количество должно быть целым положительным числом');
  checkPrescription(drug, order.prescription);

  // При переносе прежнее количество уже включено в резерв этого препарата.
  const ownReserve = previous?.drug === drugId ? previous.quantity : 0;
  const limit = drug.available + ownReserve;
  check(quantity <= limit,
    'Недостаточно препарата «' + drug.name + '». Доступно для этой позиции — ' + limit + ' шт.', 409);

  if (previous) {
    db.run('UPDATE items SET orderId = ?, drug = ?, quantity = ? WHERE id = ?',
      orderId, drugId, quantity, id);
  } else {
    id = randomUUID();
    db.run('INSERT INTO items(id, orderId, drug, quantity) VALUES (?, ?, ?, ?)',
      id, orderId, drugId, quantity);
  }
  return { id };
}

function deleteItem(db, id) {
  findItem(db, id);
  db.run('DELETE FROM items WHERE id = ?', id);
  return { id };
}

module.exports = { saveItem, deleteItem };
