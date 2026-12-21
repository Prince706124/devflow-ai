const { formatPrice } = require('./format')

function total(items) {
  return items.reduce((sum, item) => sum + item.price, 0)
}

function summary(items) {
  return `Total: ${formatPrice(total(items))}`
}
module.exports = { total, summary }
