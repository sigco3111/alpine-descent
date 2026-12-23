// The poster composition shared by loader and menu, so one dissolves into the other without a seam.
export const cross = '<svg class="cross" viewBox="0 0 32 32" aria-hidden="true"><path fill="#e1251b" d="M0 0h32v32H0z"/><path fill="#fff" d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z"/></svg>';
export const brand = () => `<div class="brand">${cross}<h1><span>ALPINE</span><span>DESCENT</span></h1></div>`;
export const routeLayer = (p, wipe) => { const line = c => `<svg class="${c}" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path d="${p.path(1000, 500, 860)}"/></svg>`;
  return `<div class="rt">${line('rt-l')}${wipe ? `<div class="rt-w"><div>${line('rt-l full')}</div></div>` : ''}${wipe ? '' : p.zones.map((z, i) => `<div class="rt-z${i ? '' : ' first'}" style="left:${(z.u * 100).toFixed(2)}%;top:${(50 + p.at(z.u) * 36).toFixed(2)}%"><b>${z.name}</b><span>${z.alt} m</span></div>`).join('')}</div>`; };
