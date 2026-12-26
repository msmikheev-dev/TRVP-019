const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const path = require('node:path');

function localDay() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function openDatabase(file, today = localDay()) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const day = () => get('SELECT day FROM clock')?.day;

  // Проверка остатков и запись выполняются под одной блокировкой.
  function transaction(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const readSql = name => readFileSync(path.join(__dirname, 'sql', name), 'utf8');
  transaction(() => {
    db.exec(readSql('schema.sql'));
    if (!day()) {
      run('INSERT INTO clock(day) VALUES (?)', today);
      db.exec(readSql('seed.sql'));
    }

    // Учебная дата может опережать календарную. Назад её не переводим.
    if (day() < today) run('UPDATE clock SET day = ?', today);
    run('DELETE FROM orders WHERE day < ?', day());
  });

  function inventory() {
    return all(`
      SELECT d.*, d.stock - COALESCE(SUM(i.quantity), 0) AS available
      FROM drugs AS d
      LEFT JOIN items AS i ON i.drug = d.id
      GROUP BY d.id
      ORDER BY d.id
    `);
  }

  // Два запроса независимо от количества заказов, включая пустые заказы.
  function orders() {
    const list = all('SELECT * FROM orders ORDER BY day, rowid');
    const byId = new Map();
    for (const order of list) {
      order.items = [];
      byId.set(order.id, order);
    }
    for (const item of all('SELECT * FROM items ORDER BY rowid')) {
      byId.get(item.orderId).items.push(item);
    }
    return list;
  }

  function state() {
    const shifts = all('SELECT * FROM journal ORDER BY day DESC LIMIT 30');
    return {
      day: day(),
      drugs: inventory(),
      orders: orders(),
      journal: shifts.map(shift => ({
        day: shift.day,
        orders: JSON.parse(shift.orders),
        delivery: JSON.parse(shift.delivery)
      }))
    };
  }

  return { run, all, get, day, transaction, inventory, orders, state, close: () => db.close() };
}

module.exports = { openDatabase };
