function join(base, path) {
  return base.replace(/\/$/, '') + '/' + path.replace(/^\//, '')
}
module.exports = { join }
