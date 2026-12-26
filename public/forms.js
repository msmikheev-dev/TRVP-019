import { byId, clone, formatDay, notify } from './views.js';

const modal = byId('modal');
const form = byId('form');
let pending = false;
let submitAction;

function showDialog(title, fields, label, action) {
  byId('caption').textContent = title;
  byId('fields').replaceChildren(fields);
  byId('save').textContent = label;
  byId('error').textContent = '';
  submitAction = action;
  modal.showModal();
}

export function closeDialog() {
  if (!pending) modal.close();
}

modal.addEventListener('cancel', event => {
  if (pending) event.preventDefault();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending) return;
  pending = true;
  byId('save').disabled = true;
  try {
    await submitAction(Object.fromEntries(new FormData(form)));
    modal.close();
  } catch (error) {
    // При отказе сервера оставляем поля заполненными для исправления.
    byId('error').textContent = error.message;
  } finally {
    pending = false;
    byId('save').disabled = false;
  }
});

function showId(fields, id) {
  const label = fields.querySelector('small');
  label.hidden = false;
  label.textContent = 'ID ' + id;
}

export function orderForm(state, order, save) {
  const fields = clone('order-form');
  if (order) showId(fields, order.id);
  fields.querySelector('[name=customer]').value = order?.customer ?? '';
  const day = fields.querySelector('[name=day]');
  day.min = state.day;
  day.value = order?.day ?? state.day;
  const prescription = fields.querySelector('select');
  for (const drug of state.drugs) prescription.add(new Option(drug.name, drug.id));
  prescription.value = order?.prescription ?? '';

  showDialog(order ? 'Изменить заказ' : 'Новый заказ', fields,
    order ? 'Сохранить' : 'Создать', values => save({
      customer: values.customer,
      day: values.day,
      prescription: Number(values.prescription) || null
    }));
}

export function itemForm(order, item, drugs, save) {
  const fields = clone('item-form');
  if (item) showId(fields, item.id);
  const prescription = drugs.get(order.prescription)?.name ?? 'Без рецепта';
  fields.querySelector('p').textContent = 'Заказчик — ' + order.customer + '\nРецепт — ' + prescription;
  const select = fields.querySelector('select');
  for (const drug of drugs.values()) {
    const available = drug.available + (item?.drug === drug.id ? item.quantity : 0);
    const label = drug.name + ' · ' + available + ' шт.' + (drug.rx ? ' · рецепт' : '');
    select.add(new Option(label, drug.id));
  }
  if (item) select.value = item.drug;
  fields.querySelector('input').value = item?.quantity ?? 1;

  showDialog(item ? 'Изменить позицию' : 'Добавить препарат', fields,
    item ? 'Сохранить' : 'Добавить', values => save({
      orderId: order.id,
      drug: Number(values.drug),
      quantity: Number(values.quantity)
    }));
}

export function moveForm(orders, item, label, move) {
  const targets = orders.filter(order => order.id !== item.orderId);
  if (!targets.length) return notify('Для переноса создайте второй заказ.');

  const fields = clone('move-form');
  fields.querySelector('p').textContent = label;
  const select = fields.querySelector('select');
  for (const order of targets) {
    const title = [order.customer, formatDay(order.day), order.id.slice(0, 8)].join(' · ');
    select.add(new Option(title, order.id));
  }
  showDialog('Перенести позицию', fields, 'Перенести', values => move(values.target));
}

export function confirmAction(title, message, label, action) {
  const text = document.createElement('p');
  text.textContent = message;
  showDialog(title, text, label, action);
}
