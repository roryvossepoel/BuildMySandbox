export {};

// Keep the footer current on every page, without changing historical dates.
for (const copyright of document.querySelectorAll<HTMLElement>('[data-copyright]')) {
  copyright.textContent = `© ${new Date().getFullYear()} Build My Sandbox`;
}
