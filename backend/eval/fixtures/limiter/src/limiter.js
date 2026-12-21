function createLimiter(limit) {
  let count = 0
  return {
    allow() {
      count++
      return count <= limit + 1
    },
    reset() {
      count = 0
    },
  }
}
module.exports = { createLimiter }
