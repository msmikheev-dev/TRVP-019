function check(condition, message, status = 422) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function checkPrescription(drug, prescription) {
  check(!drug.rx || prescription === drug.id,
    'Для препарата «' + drug.name + '» нужен соответствующий рецепт в заказе.', 409);
}

function checkDate(value, today) {
  const message = 'Укажите существующую дату не раньше текущего дня';
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), message);
  const date = new Date(value + 'T00:00:00Z');
  // JavaScript может автоматически перенести 30 февраля на март.
  check(Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value && value >= today, message);
}

module.exports = { check, checkPrescription, checkDate };
