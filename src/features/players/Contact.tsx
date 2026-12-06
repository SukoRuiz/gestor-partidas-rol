/* Contacto de un jugador (correo y teléfono): lo ven admin, masters y el propio jugador, que lo puede cambiar. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { PlayerContact } from '@/domain/types';
import { isValidEmail } from '@/domain/text';
import { db } from '@/app/state';
import { Icon } from '@/ui/Icon';
import { ModalClose } from '@/ui/bits';
import { Field, TextInput } from '@/ui/form';
import { done, errorText, run } from '@/ui/feedback';

const EMPTY: PlayerContact = { email: '', phone: '' };

/** Contacto de un jugador en tiempo real (null = cargando). */
export function useContact(playerId: string): [PlayerContact | null, string] {
  const [c, setC] = useState<PlayerContact | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setC(null);
    setError('');
    return db().repos.playerContacts.watchOne(playerId, d => setC(d ? { email: d.email ?? '', phone: d.phone ?? '' } : EMPTY), e => setError(errorText(e)));
  }, [playerId]);
  return [c, error];
}

const saveContact = (playerId: string, c: PlayerContact) =>
  db().repos.playerContacts.set(playerId, { email: c.email.trim().toLowerCase(), phone: c.phone.trim() });

/** Campos de contacto que se guardan solos (página del jugador). */
export function ContactFields({ playerId }: { playerId: string }) {
  const [c, error] = useContact(playerId);
  // lo último guardado (sin esperar a que vuelva de la base de datos): así dos cambios seguidos no se pisan
  const latest = useRef<PlayerContact | null>(null);
  useEffect(() => { latest.current = c; }, [c]);
  if (error) return <p class="muted">{error}</p>;
  if (!c) return <p class="muted">Cargando…</p>;
  const save = (patch: Partial<PlayerContact>) => {
    const next = { ...(latest.current ?? c), ...patch };
    latest.current = next;
    return run(() => saveContact(playerId, next));
  };
  return (
    <div class="form">
      <Field label="Correo" hint={c.email && !isValidEmail(c.email) ? 'No parece un correo' : undefined}>
        <div class="row">
          <TextInput type="email" value={c.email} placeholder="nombre@ejemplo.com" ariaLabel="Correo" onCommit={v => save({ email: v })} />
          {isValidEmail(c.email) && <a class="icon-btn" href={`mailto:${c.email}`} title="Escribir un correo" aria-label="Escribir un correo"><Icon name="mail" size={18} /></a>}
        </div>
      </Field>
      <Field label="Teléfono">
        <div class="row">
          <TextInput value={c.phone} placeholder="600 000 000" ariaLabel="Teléfono" onCommit={v => save({ phone: v })} />
          {c.phone.replace(/[^\d+]/g, '').length >= 6 && (
            <a class="icon-btn" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} title="Llamar" aria-label="Llamar"><Icon name="phone" size={18} /></a>
          )}
        </div>
      </Field>
    </div>
  );
}

/** Ventana «Mis datos de contacto» (menú de la cuenta): el jugador cambia su correo y teléfono. */
export function MyContactDialog({ playerId, onClose }: { playerId: string; onClose: () => void }) {
  const [c, error] = useContact(playerId);
  const [draft, setDraft] = useState<PlayerContact | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { if (c && !draft) setDraft(c); }, [c]);
  useLayoutEffect(() => { if (draft) first.current?.focus(); }, [!!draft]);
  const d = draft ?? EMPTY;
  const badEmail = !!d.email.trim() && !isValidEmail(d.email);
  const save = async (e: Event) => {
    e.preventDefault();
    if (badEmail || !draft) return;
    if (await done(() => saveContact(playerId, draft), 'Datos de contacto guardados')) onClose();
  };
  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mc-title">
        <ModalClose onClick={onClose} />
        <form class="stack" onSubmit={save}>
          <h2 id="mc-title">Mis datos de contacto</h2>
          <p class="muted small" style={{ margin: '0' }}>Los usan los masters para avisarte de las partidas. Los demás jugadores no los ven.</p>
          {error ? <p class="notice">{error}</p> : !draft ? <p class="muted">Cargando…</p> : (
            <div class="form">
              <label class="field-main">
                <span class="field-label">Correo</span>
                <input ref={first} class="input" type="email" value={d.email} placeholder="nombre@ejemplo.com"
                  onInput={e => setDraft({ ...d, email: (e.currentTarget as HTMLInputElement).value })} />
                {badEmail && <span class="form-error">No parece un correo</span>}
              </label>
              <label class="field-main">
                <span class="field-label">Teléfono</span>
                <input class="input" type="tel" value={d.phone} placeholder="600 000 000"
                  onInput={e => setDraft({ ...d, phone: (e.currentTarget as HTMLInputElement).value })} />
              </label>
            </div>
          )}
          <div class="row end">
            <button type="button" class="btn" onClick={onClose}>Cancelar</button>
            <button class="btn btn-primary" disabled={!draft || badEmail}>Guardar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
