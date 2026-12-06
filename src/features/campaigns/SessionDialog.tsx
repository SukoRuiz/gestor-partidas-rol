/* Ventana de una sesión: fecha, estado, horario de juego, pausas, asistencia, resumen y notas de master.
 * Se guarda al pulsar «Guardar» (es un registro: mejor revisarlo entero antes). */
import { useEffect, useState } from 'preact/hooks';
import type { Campaign, Session, SessionStatus, WithId } from '@/domain/types';
import { SESSION_STATUS, attendanceList, newSession, numberSessions, realMin, suggestCharacter } from '@/domain/campaigns';
import { fmtDuration, parseNumber } from '@/domain/time';
import { characterLabel } from '@/domain/characters';
import { byName } from '@/domain/text';
import { characterById, characters, db, hasMasterData, playerName, players, sessionsOf } from '@/app/state';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { href } from '@/app/router';
import { IconButton, ModalClose } from '@/ui/bits';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { saveSession, sessionDeleteOps } from './ops';
import { MAX_SESSION_PHOTOS } from '@/domain/history';
import { SESSION_PHOTO, compressImage, pickImages, type CompressedImage } from '@/lib/images';
import { Photo, PhotoViewer, rememberPhoto } from '@/features/history/Photos';

const strip = (s: WithId<Session>): Data<Session> => {
  const { id: _i, createdAt: _c, updatedAt: _u, updatedBy: _b, ...rest } = s as WithId<Session> & { notes?: string };
  delete (rest as { notes?: string }).notes;
  return structuredClone({ ...rest, summary: rest.summary ?? '' });
};

/** Notas de master de una sesión (null = cargando). Vacías si es nueva o no se pueden ver. */
function useSessionNotes(id: string | null): string | null {
  const [n, setN] = useState<string | null>(null);
  const can = hasMasterData.value;
  useEffect(() => {
    if (!can || !id) { setN(''); return; }
    return db().repos.sessionNotes.watchOne(id, d => setN(d?.notes ?? ''), e => toast(errorText(e), 'error'));
  }, [id, can]);
  return n;
}

export function SessionDialog({ c, session, onClose }: { c: WithId<Campaign>; session: WithId<Session> | null; onClose: () => void }) {
  const [base, setD] = useState<Data<Session>>(() => (session ? strip(session) : newSession(c)));
  // pausas y duración como texto mientras se escriben (para poder poner "2,5")
  const [brk, setBrk] = useState(base.breakMinutes?.toString().replace('.', ',') ?? '');
  const [hrs, setHrs] = useState(base.realHours?.toString().replace('.', ',') ?? '');
  const d: Data<Session> = { ...base, breakMinutes: parseNumber(brk), realHours: parseNumber(hrs) };
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Data<Session>>) => setD(x => ({ ...x, ...patch }));
  const num = session ? numberSessions(sessionsOf(c.id)).get(session.id) : undefined;
  const master = hasMasterData.value;
  const loadedNotes = useSessionNotes(session?.id ?? null);
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => { if (loadedNotes !== null && notes === null) setNotes(loadedNotes); }, [loadedNotes]);
  // id fijado de antemano: las fotos nuevas se suben antes de crear la sesión
  const [sid] = useState(() => session?.id ?? db().repos.sessions.newId());
  const [photos, setPhotos] = useState<string[]>(() => session?.photos ?? []);
  /** Fotos añadidas y aún sin subir (id → imagen). */
  const [fresh, setFresh] = useState<Record<string, CompressedImage>>({});
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  const r = realMin(d);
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

  const addPhotos = async () => {
    const files = await pickImages();
    if (!files.length) return;
    const room = MAX_SESSION_PHOTOS - photos.length;
    if (files.length > room) toast(`Caben ${MAX_SESSION_PHOTOS} fotos por sesión: se añaden ${Math.max(room, 0)}.`, 'error');
    setAdding(true);
    try {
      for (const f of files.slice(0, Math.max(room, 0))) {
        const img = await compressImage(f, SESSION_PHOTO);
        const id = db().repos.sessionImages.newId();
        setFresh(x => ({ ...x, [id]: img }));
        setPhotos(x => [...x, id]);
      }
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      setAdding(false);
    }
  };
  const removePhoto = (id: string) => {
    setPhotos(x => x.filter(p => p !== id));
    setFresh(x => { const { [id]: _gone, ...rest } = x; return rest; });
  };
  const movePhoto = (i: number, dir: number) => setPhotos(x => {
    const j = i + dir;
    if (j < 0 || j >= x.length) return x;
    const out = [...x];
    [out[i], out[j]] = [out[j]!, out[i]!];
    return out;
  });

  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.date) return;
    setSaving(true);
    const uploaded: string[] = [];
    try {
      // 1) fotos nuevas (de una en una: pesan); 2) la sesión; 3) se borran las quitadas
      for (const id of photos) {
        const img = fresh[id];
        if (!img) continue;
        await db().repos.sessionImages.create({ sessionId: sid, campaignId: c.id, image: img.dataUrl, width: img.width, height: img.height }, id);
        uploaded.push(id);
        rememberPhoto(id, img.dataUrl);
      }
      const id = await saveSession(c, session?.id ?? null, { ...d, photos }, sid);
      const gone = (session?.photos ?? []).filter(p => !photos.includes(p));
      if (gone.length) await db().batch(gone.map(p => ({ op: 'delete' as const, col: 'sessionImages' as const, id: p })));
      // las notas de master van aparte (solo masters)
      if (master && notes !== null && notes !== (loadedNotes ?? '')) await db().repos.sessionNotes.set(id, { notes });
      toast('Sesión guardada');
      onClose();
    } catch (err) {
      // si la sesión no se ha guardado, no se dejan fotos sueltas
      if (uploaded.length) await db().batch(uploaded.map(p => ({ op: 'delete' as const, col: 'sessionImages' as const, id: p }))).catch(() => undefined);
      toast(`No se ha podido guardar: ${errorText(err)}`, 'error');
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!session) return;
    const ok = await confirmDialog({ title: '¿Borrar esta sesión?', message: 'Se borran también sus fotos y notas. No se puede deshacer.', confirm: 'Borrar sesión', danger: true });
    if (ok && await done(() => db().batch(sessionDeleteOps(session)), 'Sesión borrada')) onClose();
  };
  const freshSrcs = Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, v.dataUrl]));

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="ss-title">
        <ModalClose onClick={onClose} />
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
            <legend class="field-label">
              Horario de juego {r != null && <span class="calc">· {fmtDuration(r)} jugadas</span>}
            </legend>
            <div class="form form-tight">
              <label class="field-main"><span class="field-label">Inicio</span>
                <input type="time" class="input" value={d.actualStart} aria-label="Hora de inicio" onChange={e => set({ actualStart: (e.currentTarget as HTMLInputElement).value })} /></label>
              <label class="field-main"><span class="field-label">Fin</span>
                <input type="time" class="input" value={d.actualEnd} aria-label="Hora de fin" onChange={e => set({ actualEnd: (e.currentTarget as HTMLInputElement).value })} /></label>
              <label class="field-main"><span class="field-label">Pausas (min)</span>
                <input class="input" inputMode="numeric" value={brk} aria-label="Pausas en minutos"
                  onInput={e => setBrk((e.currentTarget as HTMLInputElement).value)} /></label>
              <label class="field-main" title="Solo si no apuntaste las horas de inicio y fin"><span class="field-label">o duración (h)</span>
                <input class="input" inputMode="decimal" value={hrs} aria-label="Duración en horas"
                  onInput={e => setHrs((e.currentTarget as HTMLInputElement).value)} /></label>
            </div>
            <p class="muted small">{played ? 'Las horas jugadas se suman al avance de la partida (frente a las horas previstas de la aventura).' : 'Solo cuenta en las sesiones jugadas; en las planificadas, el inicio es la hora prevista.'}</p>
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
                    {cur ? (
                      // en otra pestaña: así no se pierde lo que se está apuntando en la sesión
                      <a class="icon-btn" href={href('fichas', cur.id, 'partida', c.id)} target="_blank" rel="noopener"
                        title="Abrir la ficha (en otra pestaña)" aria-label={`Abrir la ficha de ${characterLabel(cur)}`}><Icon name="sheets" size={18} /></a>
                    ) : <span class="icon-btn" />}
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
            <span class="field-label">Resumen: qué pasó</span>
            <textarea class="input" rows={4} value={d.summary} placeholder="Lo que vivieron los personajes en esta sesión…"
              onInput={e => set({ summary: (e.currentTarget as HTMLTextAreaElement).value })} />
            <span class="field-hint">Lo ven los jugadores de la partida (en su historia).</span>
          </label>

          <fieldset class="subform">
            <legend class="field-label">Fotos <span class="calc">· {photos.length} de {MAX_SESSION_PHOTOS}</span></legend>
            {photos.length > 0 && (
              <div class="photos photos-edit" role="list" aria-label="Fotos de la sesión">
                {photos.map((id, i) => (
                  <div key={id} class="photo-slot" role="listitem">
                    <Photo id={id} src={fresh[id]?.dataUrl} alt={`Foto ${i + 1} de la sesión`} onClick={() => setViewing(i)} />
                    <div class="photo-tools">
                      <IconButton icon="left" label={`Mover la foto ${i + 1} antes`} disabled={i === 0} onClick={() => movePhoto(i, -1)} />
                      <IconButton icon="right" label={`Mover la foto ${i + 1} después`} disabled={i === photos.length - 1} onClick={() => movePhoto(i, 1)} />
                      <IconButton icon="trash" danger label={`Quitar la foto ${i + 1}`} onClick={() => removePhoto(id)} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div class="row">
              <button type="button" class="btn" onClick={addPhotos} disabled={adding || photos.length >= MAX_SESSION_PHOTOS}>
                <Icon name="image" size={16} />{adding ? 'Preparando…' : 'Añadir fotos'}
              </button>
              <span class="muted small">Se reducen para que ocupen poco. Las ven los jugadores de la partida. Se suben al guardar.</span>
            </div>
          </fieldset>
          {viewing !== null && photos.length > 0 && (
            <PhotoViewer ids={photos} start={Math.min(viewing, photos.length - 1)} label="la sesión" srcs={freshSrcs} onClose={() => setViewing(null)} />
          )}
          {master ? (
            <label class="field-main secret-field">
              <span class="field-label"><Icon name="lock" size={14} /> Notas de master</span>
              <textarea class="input" rows={4} value={notes ?? ''} disabled={notes === null} placeholder="Ganchos pendientes, experiencia entregada, lo que los jugadores no saben…"
                onInput={e => setNotes((e.currentTarget as HTMLTextAreaElement).value)} />
              <span class="field-hint">Solo las ven los masters.</span>
            </label>
          ) : (
            <p class="muted small"><Icon name="lock" size={14} /> Las notas de master de la sesión solo las ven los masters.</p>
          )}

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
