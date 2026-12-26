export const byId = id => document.getElementById(id);
export const formatDay = day => day.split('-').reverse().join('.');
export const clone = id => byId(id).content.firstElementChild.cloneNode(true);
export const units = order => order.items.reduce((sum, item) => sum + item.quantity, 0);

const titles = { orders: 'Заказы', stock: 'Остатки препаратов', log: 'Журнал смен' };
let messageTimer;

export function notify(message) {
  const toast = byId('toast');
  clearTimeout(messageTimer);
  toast.textContent = message;
  toast.hidden = false;
  messageTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

// В шаблоны подставляется только текст. Разметку из ФИО браузер не выполняет.
function orderCard(order, active, today) {
  const card = clone('order-card');
  const button = card.querySelector('button');
  button.dataset.id = order.id;
  button.classList.toggle('chosen', active);
  button.setAttribute('aria-pressed', String(active));
  const day = order.day === today ? 'Сегодня' : formatDay(order.day);
  card.querySelector('span').textContent = day + ' · ' + units(order) + ' шт.';
  card.querySelector('strong').textContent = order.customer;
  card.querySelector('small').textContent = '№ ' + order.id.slice(0, 8);
  return card;
}

function itemCard(item, drugs) {
  const card = clone('item-card');
  card.querySelector('strong').textContent = drugs.get(item.drug).name + ' · ' + item.quantity + ' шт.';
  card.querySelector('small').textContent = 'ID ' + item.id;
  for (const button of card.querySelectorAll('button')) button.dataset.id = item.id;
  return card;
}

function ordersView(state, current, drugs) {
  if (!current) return clone('empty-view');
  const view = clone('orders-view');
  const todayCount = state.orders.filter(order => order.day === state.day).length;
  view.querySelector('.count').textContent = 'Всего ' + state.orders.length + ' · На сегодня ' + todayCount;
  const list = view.querySelector('.orders-list');
  for (const order of state.orders) list.append(orderCard(order, order.id === current.id, state.day));

  view.querySelector('.customer').textContent = current.customer;
  view.querySelector('.order-id').textContent = 'ID ' + current.id;
  view.querySelector('.order-date').textContent = formatDay(current.day);
  view.querySelector('.prescription').textContent = drugs.get(current.prescription)?.name ?? 'Без рецепта';
  view.querySelector('.total').textContent = 'Препараты · ' + units(current) + ' шт.';
  view.querySelector('.empty-items').hidden = current.items.length > 0;
  const items = view.querySelector('.items-list');
  for (const item of current.items) items.append(itemCard(item, drugs));
  return view;
}

function stockView(drugs) {
  const view = clone('stock-view');
  const body = view.querySelector('tbody');
  for (const drug of drugs) {
    const row = body.insertRow();
    row.insertCell().textContent = drug.name;
    row.insertCell().textContent = drug.rx ? 'По рецепту' : 'Свободно';
    row.insertCell().textContent = drug.stock;
    row.insertCell().textContent = drug.stock - drug.available;
    row.insertCell().textContent = drug.available;
  }
  return view;
}

function journalView(journal, drugs) {
  if (!journal.length) {
    const empty = document.createElement('section');
    empty.className = 'empty';
    empty.textContent = 'Здесь появятся итоги первой смены.';
    return empty;
  }
  const fragment = document.createDocumentFragment();
  for (const shift of journal) {
    const card = clone('shift-card');
    card.open = shift === journal[0];
    card.querySelector('summary').textContent =
      formatDay(shift.day) + ' · Передано курьерам — ' + shift.orders.length;
    for (const order of shift.orders) {
      const row = clone('shipment');
      row.querySelector('strong').textContent = order.customer + ' · ' + units(order) + ' шт.';
      row.querySelector('small').textContent = 'ID ' + order.id;
      row.querySelector('span').textContent = order.items
        .map(item => drugs.get(item.drug).name + ' × ' + item.quantity).join(', ');
      card.querySelector('.shipped').append(row);
    }
    for (const entry of shift.delivery) {
      const label = document.createElement('span');
      const count = document.createElement('b');
      count.textContent = '+' + entry.quantity;
      label.append(drugs.get(entry.drug).name + ' ', count);
      card.querySelector('.supply').append(label);
    }
    fragment.append(card);
  }
  return fragment;
}

export function render(state, tab, current, drugs) {
  byId('today').textContent = formatDay(state.day);
  byId('today').dateTime = state.day;
  byId('title').textContent = titles[tab];
  byId('new').hidden = tab !== 'orders';
  for (const button of document.querySelectorAll('.tabs button')) {
    button.classList.toggle('active', button.dataset.act === tab);
  }
  const screen = byId('screen');
  if (tab === 'stock') screen.replaceChildren(stockView(state.drugs));
  if (tab === 'log') screen.replaceChildren(journalView(state.journal, drugs));
  if (tab === 'orders') {
    screen.replaceChildren(ordersView(state, current, drugs));
    screen.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
  }
}
