/* Ajustes › Copia de seguridad (admin y masters): descargar todo e importar una copia.
 * Los datos privados de master solo entran si quien la hace los puede ver (D58). */
import { useState } from 'preact/hooks';
import { backupCounts, defaultKeptPlayers, parseBackup, type Backup } from '@/domain/backup';
import { byName } from '@/domain/text';
import { fmtDate } from '@/domain/time';
import { COLLECTIONS } from '@/data/types';
import { hasMasterData, players, users } from '@/app/state';
import { pickFile } from '@/lib/files';
import { ModalClose } from '@/ui/bits';
import { Icon } from '@/ui/Icon';
import { Toggle } from '@/ui/form';
import { errorText, toast } from '@/ui/feedback';
import { downloadBackup, importBackup, previewMerge, type ImportResult } from './backup';

/** [singular, plural] de cada colección. */
const LABELS: Record<string, [string, string]> = {
  users: ['usuario', 'usuarios'], games: ['juego', 'juegos'], players: ['jugador', 'jugadores'],
  playerContacts: ['contacto de jugador', 'contactos de jugadores'],
  playerNotes: ['nota de jugador', 'notas de jugadores'], groups: ['grupo', 'grupos'], config: ['ajuste', 'ajustes'],
  layouts: ['layout', 'layouts'], layoutImages: ['imagen de layout', 'imágenes de layouts'], characters: ['ficha', 'fichas'],
  portraits: ['retrato', 'retratos'], characterNotes: ['nota de ficha', 'notas de fichas'], adventures: ['aventura', 'aventuras'],
  adventureNotes: ['nota de aventura', 'notas de aventuras'],
  campaigns: ['partida', 'partidas'], sessions: ['sesión', 'sesiones'], sessionNotes: ['nota de sesión', 'notas de sesiones'],
  sessionImages: ['foto de sesión', 'fotos de sesiones'], sagas: ['campaña', 'campañas'],
  ratings: ['nota de valoración', 'notas de valoración'], ratingTotals: ['media de valoración', 'medias de valoración'],
  ratingComments: ['comentario de valoración', 'comentarios de valoración'],
};
const countsText = (c: Record<string, number>) =>
  COLLECTIONS.filter(k => c[k]).map(k => `${c[k]} ${LABELS[k]![c[k] === 1 ? 0 : 1]}`).join(' · ') || 'nada';

export function BackupPanel() {
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<Backup | null>(null);

  const save = async () => {
    setBusy(true);
    try {
      await downloadBackup();
      toast('Copia descargada');
    } catch (e) {
      toast(`No se ha podido hacer la copia: ${errorText(e)}`, 'error');
    } finally { setBusy(false); }
  };
  const open = async () => {
    const file = await pickFile('application/json,.json');
    if (!file) return;
    try {
      setBackup(parseBackup(JSON.parse(await file.text()), COLLECTIONS));
    } catch (e) {
      toast(e instanceof SyntaxError ? 'El archivo no es un JSON válido.' : errorText(e), 'error');
    }
  };

  return (
    <section class="panel">
      <h2>Copia de seguridad</h2>
      <p class="muted small">
        Descarga todo lo que hay en la web en un archivo, o recupera una copia (también la que prepara la migración).
        Las copias tienen datos personales: guárdalas en un sitio privado.
      </p>
      {!hasMasterData.value && (
        <p class="notice small">
          <Icon name="lock" size={14} /> No ves los datos privados de master: la copia no incluirá las notas de master ni los enlaces
          de las aventuras, y al importar no se tocan. Para una copia completa, que la haga un master (o que te dé acceso).
        </p>
      )}
      <div class="row wrap">
        <button class="btn" disabled={busy} onClick={save}><Icon name="download" size={16} />{busy ? 'Preparando…' : 'Descargar copia'}</button>
        <button class="btn" onClick={open}><Icon name="upload" size={16} />Importar copia…</button>
      </div>
      {backup && <ImportDialog backup={backup} onClose={() => setBackup(null)} />}
    </section>
  );
}

function ImportDialog({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const [clean, setClean] = useState(true);
  const [keep, setKeep] = useState<string[]>(() => defaultKeptPlayers(users.value, players.value));
  const [step, setStep] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const running = !!step && !result;
  const merged = previewMerge(backup, { clean, keep });
  const linked = new Set(users.value.map(u => u.playerId).filter(Boolean));
  const unlinkedLost = clean ? players.value.filter(p => linked.has(p.id) && !keep.includes(p.id)) : [];

  const go = async (e: Event) => {
    e.preventDefault();
    setError('');
    setStep('Empezando…');
    try {
      setResult(await importBackup(backup, { clean, keep }, setStep));
      toast('Copia importada');
    } catch (err) {
      setStep('');
      setError(errorText(err));
    }
  };
  const close = () => { if (!running) onClose(); };

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="imp-title">
        <ModalClose onClick={close} disabled={running} />
        <form class="stack" onSubmit={go}>
          <h2 id="imp-title">Importar copia de seguridad</h2>
          <p class="small">
            <span class="muted">Copia{backup.source ? ` (${backup.source})` : ''}{backup.createdAt ? ` del ${fmtDate(backup.createdAt.slice(0, 10))}` : ''}:</span>{' '}
            {countsText(backupCounts(backup.data))}
          </p>

          {result ? (
            <div class="stack" role="status">
              <p class="notice">
                Hecho. {result.deleted ? `Borrados ${result.deleted} documentos. ` : ''}Guardado: {countsText(result.written)}.
                {result.usersSkipped ? ` ${result.usersSkipped} usuarios ya existían (o no los puedes dar de alta) y no se han tocado.` : ''}
                {result.privateSkipped ? ` ${result.privateSkipped} datos privados de master no se han importado (no los ves).` : ''}
              </p>
              {result.merged.length > 0 && <p class="small muted">Unidos con jugadores que ya había: {result.merged.map(([a, b]) => `«${a}» → «${b}»`).join(', ')}.</p>}
              <p class="small muted">Comprueba los totales en «Datos» frente a la web anterior.</p>
            </div>
          ) : (
            <>
              <Toggle checked={clean} onChange={setClean} label="Vaciar la web antes de importar" disabled={running} />
              {clean ? (
                <fieldset class="subform">
                  <legend class="field-label">Se conservan los usuarios, los ajustes y estos jugadores</legend>
                  {players.value.length === 0 && <p class="muted small">No hay jugadores.</p>}
                  <div class="check-grid">
                    {[...players.value].sort(byName).map(p => (
                      <label key={p.id} class="check-row">
                        <input type="checkbox" checked={keep.includes(p.id)} disabled={running}
                          onChange={e => setKeep(k => ((e.currentTarget as HTMLInputElement).checked ? [...k, p.id] : k.filter(x => x !== p.id)))} />
                        <span>{p.name}<span class="muted small">{[p.isMaster && ' · master', linked.has(p.id) && ' · con usuario'].filter(Boolean).join('')}</span></span>
                      </label>
                    ))}
                  </div>
                  <p class="notice small" style={{ margin: 'var(--sp-3) 0 0' }}>
                    Todo lo demás se borra: juegos, layouts, fichas, jugadores, grupos, aventuras, partidas y sesiones{hasMasterData.value ? ', con sus notas de master' : ' (las notas de master, que no ves, se quedan)'}.
                  </p>
                  {unlinkedLost.length > 0 && (
                    <p class="notice small" style={{ margin: 'var(--sp-2) 0 0' }}>
                      {unlinkedLost.map(p => p.name).join(', ')} {unlinkedLost.length === 1 ? 'tiene' : 'tienen'} usuario: si se borra, ese usuario se queda sin jugador.
                    </p>
                  )}
                </fieldset>
              ) : (
                <p class="muted small">Lo de la copia sustituye a lo que tenga el mismo identificador; el resto se queda.</p>
              )}
              {merged.length > 0 && (
                <p class="small">Se unirán con jugadores que ya hay (mismo nombre): {merged.map(([a, b]) => `«${a}» → «${b}»`).join(', ')}.</p>
              )}
              {step && <p class="small gold" role="status">{step}</p>}
              {error && <p class="notice small" role="alert">No se ha podido terminar: {error}. Puedes volver a intentarlo.</p>}
            </>
          )}

          <div class="row end">
            {result ? (
              <button type="button" class="btn btn-primary" onClick={onClose}>Cerrar</button>
            ) : (
              <>
                <button type="button" class="btn btn-ghost" disabled={running} onClick={close}>Cancelar</button>
                <button type="submit" class={`btn ${clean ? 'btn-danger' : 'btn-primary'}`} disabled={running}>
                  {running ? 'Importando…' : clean ? 'Vaciar e importar' : 'Importar'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
