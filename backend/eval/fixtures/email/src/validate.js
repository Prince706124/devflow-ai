function isEmail(value) {
  return /^[\w.]+@[\w-]+\.[a-z]{2,}$/i.test(value)
}
function isPassword(value) {
  return typeof value === 'string' && value.length >= 8
}
module.exports = { isEmail, isPassword }
