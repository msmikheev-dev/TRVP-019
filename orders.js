const { randomUUID } = require('node:crypto');
const { check, checkDate, checkPrescription } = require('./validation');

function findOrder(db, id) {
  const order = db.get('SELECT * FROM orders WHERE id = ?', id);
  check(order, 'Заказ не найден', 404);
  return order;
}

function saveOrder(db, id, data) {
  const { customer, day, prescription = null } = data;
  check(typeof customer === 'string' && customer.trim() && customer.length <= 150,
    'Введите ФИО заказчика');
  checkDate(day, db.day());
  check(prescription === null || db.inventory().some(drug => drug.id === prescription),
    'Выберите препарат из списка');

  if (id) {
    findOrder(db, id);
    // Смена рецепта не должна делать уже добавленные позиции недопустимыми.
    const drugs = db.all(`
      SELECT d.* FROM drugs AS d
      JOIN items AS i ON i.drug = d.id
      WHERE i.orderId = ?
    `, id);
    for (const drug of drugs) checkPrescription(drug, prescription);

    db.run('UPDATE orders SET customer = ?, day = ?, prescription = ? WHERE id = ?',
      customer.trim(), day, prescription, id);
  } else {
    id = randomUUID();
    db.run('INSERT INTO orders(id, customer, day, prescription) VALUES (?, ?, ?, ?)',
      id, customer.trim(), day, prescription);
  }
  return { id };
}

function deleteOrder(db, id) {
  findOrder(db, id);
  // Связанные позиции удаляются по внешнему ключу ON DELETE CASCADE.
  db.run('DELETE FROM orders WHERE id = ?', id);
  return { id };
}

module.exports = { findOrder, saveOrder, deleteOrder };
