const pilot = document.querySelector('#pilot');
const link = document.querySelector('#draft');
function prepareFeedback() {
  link.hidden = !pilot.checkValidity();
  if (link.hidden) return link.removeAttribute('href');
  const lines = ['Mareeez clinic evaluation', ...Array.from(new FormData(pilot), ([key,value]) => key + ': ' + value)];
  link.href = 'https://wa.me/923058537366?text=' + encodeURIComponent(lines.join('\n'));
}
pilot.addEventListener('submit', event => event.preventDefault());
pilot.addEventListener('change', prepareFeedback);
window.addEventListener('pageshow', prepareFeedback);
