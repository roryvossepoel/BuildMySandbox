export {};

const isPro = document.documentElement.dataset.bmsVariant === 'pro';
const repositoryUrl = 'https://github.com/roryvossepoel/build-my-sandbox';

function applyBrand() {
  document.title = isPro ? 'Build My Sandbox Pro — Experimental workspace' : 'Build My Sandbox — Windows Sandbox Builder';

  const headerMark = document.querySelector<HTMLElement>('.playground-topbar .sand-logo');
  if (headerMark && !headerMark.querySelector('img, .pro-brand-mark')) {
    headerMark.innerHTML = isPro ? '<span class="pro-brand-mark" aria-hidden="true">BMS</span>' : '<img src="./favicon.svg" alt="" aria-hidden="true" />';
  }

  const headerTitle = document.querySelector<HTMLElement>('.playground-topbar .brand strong');
  const name = isPro ? 'Build My Sandbox Pro' : 'Build My Sandbox';
  if (headerTitle && headerTitle.textContent !== name) headerTitle.textContent = name;

  const homeLink = document.querySelector<HTMLAnchorElement>('.playground-topbar .brand');
  if (homeLink && homeLink.dataset.homeBound !== 'true') {
    homeLink.dataset.homeBound = 'true';
    homeLink.href = isPro ? '/pro/' : './';
    homeLink.setAttribute('aria-label', isPro ? 'Build My Sandbox Pro home' : 'Build My Sandbox home');
    homeLink.addEventListener('click', (event) => {
      event.preventDefault();
      if (window.location.hash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    });
  }

  const hero = document.querySelector<HTMLElement>('.sandbox-illustration');
  if (hero && !hero.querySelector('.bms-hero-image')) {
    hero.innerHTML = '<img class="bms-hero-image" src="./hero-sandbox.webp" alt="Build My Sandbox illustration" />';
    hero.style.setProperty('background', 'none', 'important');
    hero.style.setProperty('min-height', '0');
    hero.style.setProperty('aspect-ratio', '16 / 9');

    const image = hero.querySelector<HTMLImageElement>('.bms-hero-image');
    if (image) {
      image.style.setProperty('display', 'block', 'important');
      image.style.setProperty('width', '100%');
      image.style.setProperty('height', '100%');
      image.style.setProperty('object-fit', 'cover');
      image.style.setProperty('object-position', 'center');
      image.style.setProperty('border-radius', 'inherit');
    }
  }

  document.querySelectorAll<HTMLAnchorElement>('a[href*="windows-sandbox-builder"], a[href*="build-my-sandbox"]').forEach((link) => {
    if (link.href.includes('github.com/roryvossepoel/')) link.href = repositoryUrl;
  });

  const footerTitle = document.querySelector<HTMLElement>('.wsb-footer-brand strong');
  if (footerTitle && footerTitle.textContent !== name) footerTitle.textContent = name;

  const footerCopyright = [...document.querySelectorAll<HTMLElement>('.wsb-footer-bottom span')]
    .find((item) => item.textContent?.includes('© 2026'));
  if (footerCopyright && footerCopyright.textContent !== '© 2026 Build My Sandbox') {
    footerCopyright.textContent = '© 2026 Build My Sandbox';
  }
}

applyBrand();

const brandRoot = document.querySelector('#app');
if (brandRoot) new MutationObserver(() => applyBrand()).observe(brandRoot, { childList: true });
