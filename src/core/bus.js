export function createBus() { const m = new Map(); return {
  on(e, f) { (m.get(e) ?? m.set(e, new Set()).get(e)).add(f); return () => m.get(e).delete(f); },
  emit(e, d = {}) { m.get(e)?.forEach(f => { try { f(d); } catch (err) { console.error('[bus]', e, err); } }); m.get('*')?.forEach(f => f(e, d)); } }; }
