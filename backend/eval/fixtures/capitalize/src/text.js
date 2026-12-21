function capitalize(word) {
  return word[0].toUpperCase() + word.slice(1)
}
function title(sentence) {
  return sentence.split(' ').map(capitalize).join(' ')
}
module.exports = { capitalize, title }
