/* Avisos breves (toasts) y ventana de confirmación. */
import { signal } from '@preact/signals';
import { Icon } from './Icon';
import { ModalClose } from './bits';

/* ---------- avisos ---------- */
interface Toast { id: number; text: string; kind: 'ok' | 'error' }
const toasts = signal<Toast[]>([]);
let seq = 0;

export function toast(text: string, kind: Toast['kind'] = 'ok') {
  const t = { id: ++seq, text, kind };
  toasts.value = [...toasts.value, t];
  setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== t.id); }, kind === 'error' ? 7000 : 2500);
}

/** Ejecuta una escritura y avisa si falla (y, opcionalmente, si va bien). Devuelve su resultado, o undefined si falla. */
export async function run<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  const r = await attempt(fn, ok);
  return r.ok ? r.value : undefined;
}

/** Como run(), pero dice si ha ido bien (para escrituras que no devuelven nada). */
export async function done(fn: () => Promise<unknown>, ok?: string): Promise<boolean> {
  return (await attempt(fn, ok)).ok;
}

async function attempt<T>(fn: () => Promise<T>, ok?: string): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    const value = await fn();
    if (ok) toast(ok);
    return { ok: true, value };
  } catch (e) {
    console.error(e);
    toast(`No se ha podido guardar: ${errorText(e)}`, 'error');
    return { ok: false };
  }
}

export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/permission|insufficient/i.test(msg)) return 'no tienes permiso para hacerlo.';
  if (/offline|network|unavailable/i.test(msg)) return 'sin conexión; se reintentará al volver.';
  return msg;
}

export function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.value.map(t => (
        <div key={t.id} class={`toast toast-${t.kind}`}>
          <Icon name={t.kind === 'ok' ? 'check' : 'close'} size={18} />
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- confirmación ---------- */
interface Ask { title: string; message?: string; confirm: string; danger: boolean; resolve: (ok: boolean) => void }
const ask = signal<Ask | null>(null);

export function confirmDialog(o: { title: string; message?: string; confirm?: string; danger?: boolean }): Promise<boolean> {
  return new Promise(resolve => {
    ask.value = { title: o.title, message: o.message, confirm: o.confirm ?? 'Aceptar', danger: o.danger ?? false, resolve };
  });
}

export function ConfirmHost() {
  const a = ask.value;
  if (!a) return null;
  const close = (ok: boolean) => { ask.value = null; a.resolve(ok); };
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) close(false); }}
      onKeyDown={e => { if (e.key === 'Escape') close(false); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <ModalClose onClick={() => close(false)} />
        <h2 id="confirm-title">{a.title}</h2>
        {a.message && <p class="muted pre">{a.message}</p>}
        <div class="row end">
          <button class="btn" onClick={() => close(false)}>Cancelar</button>
          <button class={`btn ${a.danger ? 'btn-danger' : 'btn-primary'}`} autoFocus onClick={() => close(true)}>{a.confirm}</button>
        </div>
      </div>
    </div>
  );
}
