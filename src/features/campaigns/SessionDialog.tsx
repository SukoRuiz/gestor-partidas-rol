/* Ventana de una sesión: fecha, estado, horario previsto y real, pausas, asistencia y notas.
 * Se guarda al pulsar «Guardar» (es un registro: mejor revisarlo entero antes). */
import { useState } from 'preact/hooks';
import type { Campaign, Session, SessionStatus, WithId } from '@/domain/types';
import { SESSION_STATUS, attendanceList, newSession, numberSessions, plannedMin, realMin, suggestCharacter } from '@/domain/campaigns';
import { fmtDuration, fmtNum, fmtSigned, parseNumber } from '@/domain/time';
import { characterLabel } from '@/domain/characters';
import { byName } from '@/domain/text';
import { characterById, characters, db, playerName, players, sessionsOf } from '@/app/state';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/bits';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { saveSession } from './ops';

const strip = (s: WithId<Session>): Data<Session> => {
  const { id: _i, createdAt: _c, updatedAt: _u, updatedBy: _b, ...rest } = s;
  return structuredClone(rest);
};

export function SessionDialog({ c, session, onClose }: { c: WithId<Campaign>; session: WithId<Session> | null; onClose: () => void }) {
  const [base, setD] = useState<Data<Session>>(() => (session ? strip(session) : newSession(c)));
  // pausas y duración como texto mientras se escriben (para poder poner "2,5")
  const [brk, setBrk] = useState(base.breakMinutes?.toString().replace('.', ',') ?? '');
  const [hrs, setHrs] = useState(base.realHours?.toString().replace('.', ',') ?? '');
  const d: Data<Session> = { ...base, breakMinutes: parseNumber(brk), realHours: parseNumber(hrs) };
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Data<Session>>) => setD(x => ({ ...x, ...patch }));
  const num = session ? numberSessions(sessionsOf(c.id)).get(session.id) : undefined;

  const p = plannedMin(d, c), r = realMin(d);
  const att = attendanceList(d);
  const played = d.status === 'played';

  const setAtt = (pid: string, patch: { present?: boolean; characterId?: string }) =>
    setD(x => ({ ...x, attendance: { ...x.attendance, [pid]: { ...x.attendance[pid]!, ...patch } } }));
  const removeAtt = (pid: string) => setD(x => {
    const attendance = { ...x.attendance };
    delete attendance[pid];
    return { ...x, attendance };
  });
  const addAtt = (pid: string) => {
    const ch = suggestCharacter(pid, c.gameId, characters.value);
    setD(x => ({ ...x, attendance: { ...x.attendance, [pid]: ch ? { present: true, characterId: ch } : { present: true } } }));
  };
  const ids = Object.keys(d.attendance).sort((a, b) => playerName(a).localeCompare(playerName(b), 'es'));
  const free = players.value.filter(pl => pl.active && !(pl.id in d.attendance)).sort(byName);

  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.date) return;
    setSaving(true);
    try {
      await saveSession(c, session?.id ?? null, d);
      toast('Sesión guardada');
      onClose();
    } catch (err) {
      toast(`No se ha podido guardar: ${errorText(err)}`, 'error');
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!session) return;
    const ok = await confirmDialog({ title: '¿Borrar esta sesión?', message: 'No se puede deshacer.', confirm: 'Borrar sesión', danger: true });
    if (ok && await done(() => db().repos.sessions.remove(session.id), 'Sesión borrada')) onClose();
  };

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="ss-title">
        <form class="stack" onSubmit={save}>
          <h2 id="ss-title">{session ? `Sesión ${num ?? ''}`.trim() : 'Nueva sesión'} <span class="muted small">· {c.name}</span></h2>
          <div class="form">
            <label class="field-main">
              <span class="field-label">Fecha</span>
              <input type="date" class="input" value={d.date} required onChange={e => set({ date: (e.currentTarget as HTMLInputElement).value })} />
            </label>
            <label class="field-main">
              <span class="field-label">Estado</span>
              <select class="input" value={d.status} onChange={e => set({ status: (e.currentTarget as HTMLSelectElement).value as SessionStatus })}>
                {SESSION_STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label class="field-main field-wide">
              <span class="field-label">Título</span>
              <input class="input" value={d.title} placeholder="Opcional: lo más memorable de la sesión" onInput={e => set({ title: (e.currentTarget as HTMLInputElement).value })} />
            </label>
          </div>

          <fieldset class="subform">
            <legend class="field-label">Horario previsto {p != null && <span class="calc">· {fmtDuration(p)}</span>}</legend>
            <div class="form form-tight">
              <label class="field-main"><span class="field-label">Inicio</span>
                <input type="time" class="input" value={d.plannedStart} onChange={e => set({ plannedStart: (e.currentTarget as HTMLInputElement).value })} /></label>
              <label class="field-main"><span class="field-label">Fin</span>
                <input type="time" class="input" value={d.plannedEnd} onChange={e => set({ plannedEnd: (e.currentTarget as HTMLInputElement).value })} /></label>
            </div>
            <p class="muted small">Si se deja vacío, cuenta la duración prevista de la partida ({fmtNum(c.plannedSessionHours ?? 0)} h).</p>
          </fieldset>

          <fieldset class={`subform ${played ? '' : 'off'}`}>
            <legend class="field-label">
              Horario real {r != null && <span class="calc">· {fmtDuration(r)}{p != null ? ` (${fmtSigned(r - p)} respecto a lo previsto)` : ''}</span>}
            </legend>
            <div class="form form-tight">
              <label class="field-main"><span class="field-label">Inicio</span>
                <input type="time" class="input" value={d.actualStart} aria-label="Inicio real" onChange={e => set({ actualStart: (e.currentTarget as HTMLInputElement).value })} /></label>
              <label class="field-main"><span class="field-label">Fin</span>
                <input type="time" class="input" value={d.actualEnd} aria-label="Fin real" onChange={e => set({ actualEnd: (e.currentTarget as HTMLInputElement).value })} /></label>
              <label class="field-main"><span class="field-label">Pausas (min)</span>
                <input class="input" inputMode="numeric" value={brk} aria-label="Pausas en minutos"
                  onInput={e => setBrk((e.currentTarget as HTMLInputElement).value)} /></label>
              <label class="field-main" title="Solo si no apuntaste las horas de inicio y fin"><span class="field-label">o duración (h)</span>
                <input class="input" inputMode="decimal" value={hrs} aria-label="Duración real en horas"
                  onInput={e => setHrs((e.currentTarget as HTMLInputElement).value)} /></label>
            </div>
            {!played && <p class="muted small">Solo cuenta en las sesiones jugadas.</p>}
          </fieldset>

          <fieldset class="subform">
            <legend class="field-label">Asistencia {att.length > 0 && <span class="calc">· {att.filter(a => a.present).length} de {att.length}</span>}</legend>
            {ids.length === 0 && <p class="muted small">La partida no tiene jugadores. Añádelos aquí o en la partida.</p>}
            <div class="att-list">
              {ids.map(pid => {
                const a = d.attendance[pid]!;
                const mine = characters.value.filter(ch => ch.playerId === pid && ch.gameId === c.gameId);
                const cur = a.characterId ? characterById(a.characterId) : null;
                return (
                  <div key={pid} class={`att-row ${a.present ? '' : 'absent'}`}>
                    <label class="check-row grow">
                      <input type="checkbox" checked={a.present} onChange={e => setAtt(pid, { present: (e.currentTarget as HTMLInputElement).checked })} />
                      <span>{playerName(pid)}</span>
                    </label>
                    <select class="input input-sm" aria-label={`Personaje de ${playerName(pid)}`} value={a.characterId ?? ''}
                      onChange={e => setAtt(pid, { characterId: (e.currentTarget as HTMLSelectElement).value || undefined })}>
                      <option value="">— sin ficha —</option>
                      {mine.map(ch => <option key={ch.id} value={ch.id}>{characterLabel(ch)}</option>)}
                      {a.characterId && !mine.some(ch => ch.id === a.characterId) && <option value={a.characterId}>{cur ? characterLabel(cur) : '(ficha borrada)'}</option>}
                    </select>
                    <IconButton icon="close" label={`Quitar a ${playerName(pid)} de esta sesión`} onClick={() => removeAtt(pid)} />
                  </div>
                );
              })}
            </div>
            <select class="input input-sm" style={{ maxWidth: '320px' }} value="" disabled={!free.length} aria-label="Añadir jugador a esta sesión"
              onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) addAtt(v); }}>
              <option value="">{free.length ? 'Añadir jugador a esta sesión…' : 'No hay más jugadores'}</option>
              {free.map(pl => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
            </select>
            <p class="muted small">Marca solo a los que jugaron: los desmarcados cuentan como ausencias. Quita con ✕ a quien no estaba convocado.</p>
          </fieldset>

          <label class="field-main">
            <span class="field-label">Resumen y notas</span>
            <textarea class="input" rows={4} value={d.notes} placeholder="Qué pasó, ganchos pendientes, experiencia entregada…"
              onInput={e => set({ notes: (e.currentTarget as HTMLTextAreaElement).value })} />
          </label>

          <div class="row">
            {session && <button type="button" class="btn btn-ghost" onClick={remove}><Icon name="trash" size={16} />Borrar</button>}
            <span class="grow" />
            <button type="button" class="btn" onClick={onClose}>Cancelar</button>
            <button class="btn btn-primary" disabled={saving || !d.date}>Guardar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
