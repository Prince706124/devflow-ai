const { formatPrice } = require('./money')

function line(item) {
  return `${item.name}: ${formatPrice(item.cents)}`
}
module.exports = { line }
