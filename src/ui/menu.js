/**
 * Full-screen menu: the button opens and closes it, a link click or Escape closes it.
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} menu
 */
export function setupMenu(button, menu) {
  /** @param {boolean} isOpen */
  function setOpen(isOpen) {
    menu.classList.toggle('is-open', isOpen);
    document.body.classList.toggle('menu-open', isOpen);
    button.setAttribute('aria-expanded', String(isOpen));
    button.textContent = isOpen ? 'Close' : 'Menu';
  }

  button.addEventListener('click', () => setOpen(!menu.classList.contains('is-open')));
  menu.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
}
