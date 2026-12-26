-- В DBeaver выберите подключение pharmacy.sqlite.
-- Выполняйте запрос под курсором сочетанием Ctrl + Enter.

-- 1. Список препаратов и признак обязательного рецепта
SELECT * FROM drugs;

-- 2. Заказы, включая пустые
SELECT * FROM orders ORDER BY day;

-- 3. Состав заказов до и после переноса
SELECT o.customer, o.day, d.name AS drug, i.quantity
FROM orders AS o
LEFT JOIN items AS i ON i.orderId = o.id
LEFT JOIN drugs AS d ON d.id = i.drug
ORDER BY o.day, d.id;

-- 4. Склад, резерв и доступное количество
SELECT d.name, d.stock,
       COALESCE(SUM(i.quantity), 0) AS reserved,
       d.stock - COALESCE(SUM(i.quantity), 0) AS available
FROM drugs AS d
LEFT JOIN items AS i ON i.drug = d.id
GROUP BY d.id
ORDER BY d.id;

-- 5. Отгрузки и поступления
SELECT day, json_array_length(orders) AS sent_orders,
       json_array_length(delivery) AS restocked_drugs
FROM journal
ORDER BY day DESC;

-- 6. Учебная дата
SELECT * FROM clock;

-- 7. Проверка неизменности идентификатора позиции при переносе
SELECT i.id, i.orderId, o.customer, d.name, i.quantity
FROM items AS i
JOIN orders AS o ON o.id = i.orderId
JOIN drugs AS d ON d.id = i.drug
ORDER BY i.id;
