import { request } from './api.js';
import { render, byId, notify, formatDay } from './views.js';
import { orderForm, itemForm, moveForm, confirmAction, closeDialog } from './forms.js';

let state;
let currentOrder;
let drugs;
let activeTab = 'orders';

function refresh(nextState, selectedId) {
  state = nextState;
  drugs = new Map(state.drugs.map(drug => [drug.id, drug]));
  currentOrder = state.orders.find(order => order.id === selectedId) ?? state.orders[0];
  render(state, activeTab, currentOrder, drugs);
}

// После записи сервер возвращает актуальные заказы, склад и журнал одним ответом.
async function change(path, method, data, message, selectedId = currentOrder?.id) {
  const result = await request(path, method, data);
  const createdOrder = path === 'orders' && method === 'POST';
  refresh(result.state, createdOrder ? result.id : selectedId);
  notify(message ?? ('Передано курьерам — ' + result.sent + '. Остатки пополнены.'));
}

function editOrder(order) {
  const path = order ? 'orders/' + order.id : 'orders';
  orderForm(state, order, data =>
    change(path, order ? 'PUT' : 'POST', data, order ? 'Заказ изменён' : 'Заказ создан'));
}

function editItem(item) {
  const path = item ? 'items/' + item.id : 'items';
  itemForm(currentOrder, item, drugs, data =>
    change(path, item ? 'PUT' : 'POST', data, item ? 'Позиция изменена' : 'Препарат добавлен'));
}

function finishDay() {
  const count = state.orders.filter(order => order.day === state.day).length;
  const description = 'За ' + formatDay(state.day) + ' курьерам будет передано заказов — ' + count +
    '. Они исчезнут из списка. Запасы пополнятся на 1–10 единиц каждого препарата.' +
    '\n\nВернуть дату назад нельзя.';
  confirmAction('Завершить день?', description, 'Перейти на следующий день',
    () => change('day', 'POST', { day: state.day }));
}

// Один обработчик обслуживает и постоянные кнопки, и карточки из шаблонов.
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-act]');
  if (!button || !state) return;
  const { act, id } = button.dataset;
  const item = currentOrder?.items.find(entry => entry.id === id);
  const label = item && drugs.get(item.drug).name + ' · ' + item.quantity + ' шт.';

  switch (act) {
    case 'orders':
    case 'stock':
    case 'log':
      activeTab = act;
      render(state, activeTab, currentOrder, drugs);
      break;
    case 'choose':
      refresh(state, id);
      break;
    case 'close':
      closeDialog();
      break;
    case 'new':
      editOrder();
      break;
    case 'edit':
      editOrder(currentOrder);
      break;
    case 'add':
      editItem();
      break;
    case 'editItem':
      editItem(item);
      break;
    case 'move':
      moveForm(state.orders, item, label, targetId =>
        change('items/' + id, 'PUT', {
          orderId: targetId,
          drug: item.drug,
          quantity: item.quantity
        }, 'Позиция перенесена', targetId));
      break;
    case 'delItem':
      confirmAction('Удалить позицию?', label, 'Удалить',
        () => change('items/' + id, 'DELETE', {}, 'Позиция удалена'));
      break;
    case 'delete':
      confirmAction('Удалить заказ?',
        currentOrder.customer + ' · ' + formatDay(currentOrder.day) +
        '. Все позиции будут удалены, резерв освободится.', 'Удалить',
        () => change('orders/' + currentOrder.id, 'DELETE', {}, 'Заказ удалён'));
      break;
    case 'next':
      finishDay();
      break;
  }
});

request('state')
  .then(data => refresh(data))
  .catch(error => { byId('screen').textContent = error.message; });
