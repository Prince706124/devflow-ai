function sum(values) {
  return values.reduce((total, value) => total + value, 0)
}

function average(values) {
  return sum(values) / values.length
}
module.exports = { sum, average }
