/**
 * Marks on `<html>` whether the last input came from the keyboard or a pointer, so focus rings
 * follow the keyboard only. After a tap, WebKit shows the ring on a control Reka moves the focus
 * to (the close button of a drawer opened by a swipe, a menu's trigger once it closes), although
 * nobody used a key.
 */
export function trackInputModality(root: HTMLElement = document.documentElement): void {
  const mark = (input: 'keyboard' | 'pointer') => () => {
    if (root.dataset.input !== input) root.dataset.input = input
  }
  window.addEventListener('keydown', mark('keyboard'), true)
  window.addEventListener('pointerdown', mark('pointer'), true)
}
