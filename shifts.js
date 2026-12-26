const { randomInt } = require('node:crypto');
const { check } = require('./validation');

function finishDay(db, requestedDay) {
  const today = db.day();
  check(requestedDay === today, 'Дата уже изменилась. Обновите страницу.', 409);

  // Сохраняем состав отправленных заказов до каскадного удаления позиций.
  const shipped = db.orders().filter(order => order.day === today);
  for (const order of shipped) {
    for (const item of order.items) {
      db.run('UPDATE drugs SET stock = stock - ? WHERE id = ?', item.quantity, item.drug);
    }
  }
  db.run('DELETE FROM orders WHERE day = ?', today);

  const delivery = db.inventory().map(drug => ({
    drug: drug.id,
    quantity: randomInt(1, 11)
  }));
  for (const item of delivery) {
    db.run('UPDATE drugs SET stock = stock + ? WHERE id = ?', item.quantity, item.drug);
  }

  db.run('INSERT INTO journal(day, orders, delivery) VALUES (?, ?, ?)',
    today, JSON.stringify(shipped), JSON.stringify(delivery));
  db.run("UPDATE clock SET day = date(day, '+1 day')");
  return { sent: shipped.length };
}

module.exports = { finishDay };
