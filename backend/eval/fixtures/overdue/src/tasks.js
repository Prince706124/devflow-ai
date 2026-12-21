const { isBefore } = require('./dates')

function overdue(tasks, today) {
  return tasks.filter((task) => !task.done && isBefore(task.due, today))
}
module.exports = { overdue }
