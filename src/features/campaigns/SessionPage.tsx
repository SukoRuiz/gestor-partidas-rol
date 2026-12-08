/* Pantalla de una sesión (#/partidas/<partida>/sesiones/<sesión>, D69): fecha, estado, horario de juego,
 * asistencia, resumen, apuntes por personaje (históricos y de master, D65), fotos y notas de master.
 * Se guarda sola, como el resto de pantallas. El jugador la ve sin poder cambiar nada. */
import { useEffect, useState } from 'preact/hooks';
import type { Campaign, CharacterFate, Session, SessionNotes, SessionStatus, WithId } from '@/domain/types';
import { FATES, SESSION_STATUS, attendanceList, bySessionDate, fateLabel, numberSessions, realMin, sessionStatusLabel, suggestCharacter } from '@/domain/campaigns';
import { fmtDate, fmtDuration } from '@/domain/time';
import { characterLabel, statusLabel } from '@/domain/characters';
import { byName } from '@/domain/text';
import { characterLogList, memberCharacterName, MAX_SESSION_PHOTOS } from '@/domain/history';
import { renderMarkdown } from '@/domain/markdown';
import { characterById, characters, db, gameById, hasMasterData, isStaff, playerName, players, sessionsOf } from '@/app/state';
import { href, navigate } from '@/app/router';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, PageHeader } from '@/ui/bits';
import { DateTimeInput, Field, NumberInput, TextInput } from '@/ui/form';
import { confirmDialog, done, errorText, run, toast } from '@/ui/feedback';
import { SESSION_PHOTO, compressImage, pickImages } from '@/lib/images';
import { Photo, PhotoGrid, PhotoViewer, rememberPhoto } from '@/features/history/Photos';
import { deleteSession, patchSession, saveMembers, setFate } from './ops';

/** Notas de master de una sesión (null = cargando o sin acceso). */
function useSessionNotes(id: string): WithId<SessionNotes> | null | undefined {
  const [n, setN] = useState<WithId<SessionNotes> | null | undefined>(undefined);
  const can = hasMasterData.value;
  useEffect(() => {
    setN(undefined);
    if (!can) return;
    return db().repos.sessionNotes.watchOne(id, d => setN(d), e => toast(errorText(e), 'error'));
  }, [id, can]);
  return n;
}

export function SessionPage({ c, sessionId }: { c: WithId<Campaign>; sessionId: string }) {
  const all = sessionsOf(c.id);
  const s = all.find(x => x.id === sessionId);
  if (!s) {
    return <div class="panel"><Empty icon="campaigns" title="Esta sesión no existe o no tienes acceso"><a href={href('partidas', c.id)}>Volver a la partida</a></Empty></div>;
  }
  const staff = isStaff.value;
  const nums = numberSessions(all);
  const num = nums.get(s.id);
  const order = [...all].sort(bySessionDate);
  const i = order.findIndex(x => x.id === s.id);
  const prev = order[i - 1], next = order[i + 1];
  const r = realMin(s);
  const save = (patch: Partial<Data<Session>>) => run(() => patchSession(c, s, patch));
  const remove = async () => {
    const ok = await confirmDialog({ title: '¿Borrar esta sesión?', message: 'Se borran también sus fotos, apuntes y notas. No se puede deshacer.', confirm: 'Borrar sesión', danger: true });
    if (ok && await done(() => deleteSession(c, s), 'Sesión borrada')) navigate('partidas', c.id);
  };
  const title = s.title || (num ? `Sesión ${num}` : 'Sesión');

  return (
    <>
      <PageHeader back={href('partidas', c.id)} title={title}
        top={<div class="row" style={{ marginLeft: 'auto', gap: 'var(--sp-2)' }}>
          {prev ? <a class="btn btn-sm btn-ghost" href={href('partidas', c.id, 'sesiones', prev.id)}><Icon name="left" size={16} />Anterior</a> : null}
          {next ? <a class="btn btn-sm btn-ghost" href={href('partidas', c.id, 'sesiones', next.id)}>Siguiente<Icon name="right" size={16} /></a> : null}
        </div>}
        chips={<>
          <Chip tone={s.status === 'cancelled' ? 'danger' : s.status === 'planned' ? undefined : 'ok'}>{sessionStatusLabel(s.status)}</Chip>
          {num && s.title ? <Chip tone="muted">Sesión {num}</Chip> : null}
        </>}
        sub={<>{fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · <a href={href('partidas', c.id)}>{c.name}</a>{r != null && s.status === 'played' ? ` · ${fmtDuration(r)} jugadas` : ''}</>}
        actions={staff ? <IconButton icon="trash" label="Borrar sesión" danger onClick={remove} /> : undefined} />

      {staff ? (
        <div class="grid">
          <section class="panel c6">
            <h2>Sesión</h2>
            <div class="form">
              <Field label="Fecha"><DateTimeInput type="date" value={s.date} ariaLabel="Fecha" onCommit={v => { if (v) void save({ date: v }); }} /></Field>
              <Field label="Estado">
                <select class="input" value={s.status} onChange={e => void save({ status: (e.currentTarget as HTMLSelectElement).value as SessionStatus })}>
                  {SESSION_STATUS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </Field>
              <Field label="Título" wide><TextInput value={s.title} placeholder="Opcional: lo más memorable de la sesión" onCommit={v => save({ title: v })} /></Field>
            </div>
          </section>
          <section class="panel c6">
            <h2>Horario de juego {r != null && <span class="muted small">· {fmtDuration(r)}</span>}</h2>
            <div class="form form-tight">
              <Field label="Inicio"><DateTimeInput type="time" value={s.actualStart} ariaLabel="Hora de inicio" onCommit={v => save({ actualStart: v })} /></Field>
              <Field label="Fin"><DateTimeInput type="time" value={s.actualEnd} ariaLabel="Hora de fin" onCommit={v => save({ actualEnd: v })} /></Field>
              <Field label="Pausas (min)"><NumberInput value={s.breakMinutes} ariaLabel="Pausas en minutos" onCommit={v => save({ breakMinutes: v })} /></Field>
              <Field label="o duración (h)" hint="Solo si no apuntaste inicio y fin"><NumberInput value={s.realHours} ariaLabel="Duración en horas" onCommit={v => save({ realHours: v })} /></Field>
            </div>
            <p class="muted small" style={{ marginBottom: '0' }}>{s.status === 'played' ? 'Las horas jugadas se suman al avance de la partida.' : 'Solo cuentan las sesiones jugadas; en las planificadas, el inicio es la hora prevista.'}</p>
          </section>
          <AttendancePanel c={c} s={s} />
          <section class="panel c12">
            <h2>Resumen: qué pasó</h2>
            <TextInput multiline rows={6} value={s.summary ?? ''} ariaLabel="Resumen de la sesión" placeholder="Lo que vivieron los personajes en esta sesión…"
              onCommit={v => save({ summary: v })} />
            <p class="muted small" style={{ marginBottom: '0' }}>Lo ven los jugadores de la partida (en su historia). Se guarda al salir del cuadro.</p>
          </section>
          <CharacterNotesPanel c={c} s={s} />
          <PhotosPanel c={c} s={s} />
          <MasterNotesPanel id={s.id} />
        </div>
      ) : <ReadOnlySession c={c} s={s} />}
    </>
  );
}

/* ---------- asistencia ---------- */

function AttendancePanel({ c, s }: { c: WithId<Campaign>; s: WithId<Session> }) {
  const att = attendanceList(s);
  const ids = Object.keys(s.attendance ?? {}).sort((a, b) => playerName(a).localeCompare(playerName(b), 'es'));
  const members = c.members.map(m => m.playerId).filter(p => !(p in (s.attendance ?? {})));
  const others = players.value.filter(p => p.active && !c.memberIds.includes(p.id)).sort(byName);
  const setAtt = (pid: string, patch: { present?: boolean }) =>
    void run(() => patchSession(c, s, { attendance: { ...s.attendance, [pid]: { ...s.attendance[pid]!, ...patch } } }));
  const removeAtt = (pid: string) => {
    const attendance = { ...s.attendance };
    delete attendance[pid];
    void run(() => patchSession(c, s, { attendance }));
  };
  const add = async (pid: string) => {
    const m = c.members.find(x => x.playerId === pid);
    // la ficha es la de la partida (D72); a quien entra nuevo se le propone su ficha activa, en la partida y aquí
    const characterId = m ? m.characterId : suggestCharacter(pid, c.gameId, characters.value);
    if (!m) {
      // de fuera de la partida: primero entra en la partida (no puede haber jugadores de sesión que no sean de la partida, D68)
      const members = [...c.members, characterId ? { playerId: pid, characterId } : { playerId: pid }]
        .sort((a, b) => playerName(a.playerId).localeCompare(playerName(b.playerId), 'es'));
      if (await run(() => saveMembers(c, members), `${playerName(pid)} entra en la partida`) === undefined) return;
    }
    const memberIds = [...new Set([...c.memberIds, pid])];
    await run(() => patchSession({ ...c, memberIds }, s, { attendance: { ...s.attendance, [pid]: characterId ? { present: true, characterId } : { present: true } } }));
  };

  return (
    <section class="panel c12">
      <h2>Asistencia {att.length > 0 && <span class="muted small">· {att.filter(a => a.present).length} de {att.length}</span>}</h2>
      {ids.length === 0 && <p class="muted small">Nadie convocado. Añade a los jugadores de la partida.</p>}
      <div class="att-list">
        {ids.map(pid => {
          const a = s.attendance[pid]!;
          const cur = a.characterId ? characterById(a.characterId) : null;
          return (
            <div key={pid} class={`att-row ${a.present ? '' : 'absent'}`}>
              <label class="check-row grow">
                <input type="checkbox" checked={a.present} onChange={e => setAtt(pid, { present: (e.currentTarget as HTMLInputElement).checked })} />
                <span>{playerName(pid)}</span>
              </label>
              {/* la ficha es la de la partida, la misma en todas las sesiones (D72): aquí solo se consulta */}
              <span class="att-char" aria-label={`Personaje de ${playerName(pid)}`}>
                {cur ? <>{characterLabel(cur)}{cur.status !== 'active' && <span class="muted small"> · {statusLabel(cur.status).toLowerCase()}</span>}</>
                  : a.characterId ? <span class="muted">(ficha borrada)</span>
                    : <span class="muted">Sin ficha · <a href={href('partidas', c.id, 'jugadores')}>asígnala en la partida</a></span>}
              </span>
              {cur ? (
                <a class="icon-btn" href={href('fichas', cur.id, 'partida', c.id)} title="Abrir la ficha" aria-label={`Abrir la ficha de ${characterLabel(cur)}`}><Icon name="sheets" size={18} /></a>
              ) : <span class="icon-btn" />}
              <IconButton icon="close" label={`Quitar a ${playerName(pid)} de esta sesión`} onClick={() => removeAtt(pid)} />
            </div>
          );
        })}
      </div>
      <select class="input input-sm" style={{ maxWidth: '340px' }} value="" disabled={!members.length && !others.length} aria-label="Añadir jugador a esta sesión"
        onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) void add(v); }}>
        <option value="">{members.length || others.length ? 'Añadir jugador a esta sesión…' : 'No hay más jugadores'}</option>
        {members.length > 0 && <optgroup label="De la partida">{members.map(p => {
          const ch = c.members.find(m => m.playerId === p)?.characterId;
          const st = ch ? characterById(ch)?.status : undefined;
          return <option key={p} value={p}>{playerName(p)}{st && st !== 'active' ? ` (ficha ${statusLabel(st).toLowerCase()})` : ''}</option>;
        })}</optgroup>}
        {others.length > 0 && <optgroup label="Otros (entran también en la partida)">{others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
      </select>
      <p class="muted small" style={{ marginBottom: '0' }}>Marca solo a los que jugaron: los desmarcados cuentan como ausencias. Quita con ✕ a quien no estaba convocado. Quien juega una sesión es siempre jugador de la partida, con la misma ficha en todas sus sesiones: se cambia en «Jugadores y fichas» de la partida.</p>
    </section>
  );
}

/* ---------- apuntes por personaje (D65) ---------- */

/** Personajes de la sesión: los de la asistencia con ficha y los que ya tienen algún apunte. */
function sessionCharacterIds(s: Session, notes: SessionNotes | null | undefined): string[] {
  const ids = new Set<string>();
  for (const a of Object.values(s.attendance ?? {})) if (a.characterId) ids.add(a.characterId);
  for (const k of Object.keys(s.characterLog ?? {})) ids.add(k);
  for (const k of Object.keys(s.characterFate ?? {})) ids.add(k);
  for (const k of Object.keys(notes?.characters ?? {})) ids.add(k);
  return [...ids];
}

function CharacterNotesPanel({ c, s }: { c: WithId<Campaign>; s: WithId<Session> }) {
  const master = hasMasterData.value;
  const notes = useSessionNotes(s.id);
  const [opened, setOpened] = useState<string[]>([]);
  useEffect(() => setOpened([]), [s.id]);
  const nameOf = (id: string) => { const ch = characterById(id); return ch ? characterLabel(ch) : memberCharacterName(c, id) ?? 'Personaje'; };
  const all = sessionCharacterIds(s, notes).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  const has = (id: string) => !!s.characterLog?.[id]?.trim() || !!notes?.characters?.[id]?.trim() || !!s.characterFate?.[id];
  const changeFate = async (id: string, v: string) => {
    const fate = (v || null) as CharacterFate | null;
    if (fate) {
      const ok = await confirmDialog({
        title: `${nameOf(id)}: ${fateLabel(fate).toLowerCase()}`,
        message: `La ficha pasa a «${fate === 'dead' ? 'Muerta' : 'Retirada'}» y su jugador deja la partida: no se le convoca a las sesiones nuevas y sale de las planificadas después de esta. Cuenta el motivo en el apunte histórico.\nSe puede deshacer volviendo a poner «Sigue».`,
        confirm: fateLabel(fate),
      });
      if (!ok) return;
    }
    await run(() => setFate(c, s, id, fate), fate ? 'Ficha cambiada' : 'La ficha vuelve a estar activa');
  };
  const shown = all.filter(id => has(id) || opened.includes(id));
  const free = all.filter(id => !shown.includes(id));
  const color = gameById(c.gameId)?.color;

  const saveLog = (id: string, text: string) => run(() => db().repos.sessions.updatePaths(s.id, { [`characterLog.${id}`]: text.trim() ? text : undefined }));
  const saveSecret = (id: string, text: string) => run(() => (notes
    ? db().repos.sessionNotes.updatePaths(s.id, { [`characters.${id}`]: text.trim() ? text : undefined })
    : db().repos.sessionNotes.set(s.id, { notes: '', characters: text.trim() ? { [id]: text } : {} })));

  return (
    <section class="panel c12">
      <h2><Icon name="pen" />Apuntes por personaje</h2>
      <p class="muted small" style={{ marginTop: '0' }}>
        Lo que le pasó a un personaje en esta sesión (p. ej. «le cortan una pierna»). El <b>apunte histórico</b> lo ven los jugadores de la
        partida y sale en la historia de la partida y en la de esa ficha; la <b>nota de master</b>, solo los masters.
        Si el personaje <b>muere o se retira</b>, márcalo en «Al final de la sesión» y cuenta el motivo en el apunte.
      </p>
      {all.length === 0 && <p class="muted small">Nadie de la asistencia tiene ficha en esta sesión.</p>}
      <div class="stack">
        {shown.map(id => {
          const ch = characterById(id);
          return (
            <div key={id} class="char-note">
              <div class="row" style={{ gap: 'var(--sp-2)' }}>
                <i class="chip-dot" style={{ background: color }} />
                <b class="grow">{ch ? <a href={href('fichas', id, 'historia')}>{nameOf(id)}</a> : nameOf(id)}</b>
                {ch?.playerId && <span class="muted small">{playerName(ch.playerId)}</span>}
              </div>
              <label class="fate-row small">
                <span class="field-label">Al final de la sesión</span>
                <select class="input input-sm" aria-label={`Al final de la sesión, ${nameOf(id)}`} value={s.characterFate?.[id] ?? ''}
                  onChange={e => void changeFate(id, (e.currentTarget as HTMLSelectElement).value)}>
                  <option value="">Sigue</option>
                  {FATES.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>
              </label>
              <div class={master ? 'grid2' : ''}>
                <Field label="Apunte histórico" hint="Lo ven los jugadores de la partida">
                  <TextInput multiline rows={3} value={s.characterLog?.[id] ?? ''} ariaLabel={`Apunte histórico de ${nameOf(id)}`}
                    placeholder="Lo que le pasó en esta sesión…" onCommit={v => saveLog(id, v)} />
                </Field>
                {master && (
                  <div class="secret-field">
                    <Field label="Nota de master" hint="Solo la ven los masters">
                      <TextInput multiline rows={3} value={notes?.characters?.[id] ?? ''} ariaLabel={`Nota de master de ${nameOf(id)}`} disabled={notes === undefined}
                        placeholder="Lo que el jugador no sabe…" onCommit={v => saveSecret(id, v)} />
                    </Field>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {free.length > 0 && (
        <select class="input input-sm" style={{ maxWidth: '340px', marginTop: shown.length ? 'var(--sp-3)' : '0' }} value="" aria-label="Añadir un apunte de un personaje"
          onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) setOpened(o => [...o, v]); }}>
          <option value="">Añadir un apunte de…</option>
          {free.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
        </select>
      )}
    </section>
  );
}

/* ---------- fotos ---------- */

function PhotosPanel({ c, s }: { c: WithId<Campaign>; s: WithId<Session> }) {
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const photos = s.photos ?? [];
  const add = async () => {
    const files = await pickImages();
    if (!files.length) return;
    const room = MAX_SESSION_PHOTOS - photos.length;
    if (files.length > room) toast(`Caben ${MAX_SESSION_PHOTOS} fotos por sesión: se añaden ${Math.max(room, 0)}.`, 'error');
    setAdding(true);
    let list = photos;
    try {
      // de una en una (pesan): se sube la foto y se añade a la sesión
      for (const f of files.slice(0, Math.max(room, 0))) {
        const img = await compressImage(f, SESSION_PHOTO);
        const id = db().repos.sessionImages.newId();
        await db().repos.sessionImages.create({ sessionId: s.id, campaignId: c.id, image: img.dataUrl, width: img.width, height: img.height }, id);
        rememberPhoto(id, img.dataUrl);
        list = [...list, id];
        await db().repos.sessions.update(s.id, { photos: list });
      }
      toast('Fotos añadidas');
    } catch (err) {
      toast(`No se ha podido añadir: ${errorText(err)}`, 'error');
    } finally { setAdding(false); }
  };
  const removePhoto = async (id: string) => {
    const ok = await confirmDialog({ title: '¿Quitar esta foto?', message: 'Se borra de la sesión. No se puede deshacer.', confirm: 'Quitar', danger: true });
    if (ok) void run(() => db().batch([
      { op: 'update', col: 'sessions', id: s.id, data: { photos: photos.filter(p => p !== id) } },
      { op: 'delete', col: 'sessionImages', id },
    ]));
  };
  const move = (i: number, dir: number) => {
    const j = i + dir;
    if (j < 0 || j >= photos.length) return;
    const out = [...photos];
    [out[i], out[j]] = [out[j]!, out[i]!];
    void run(() => db().repos.sessions.update(s.id, { photos: out }));
  };
  return (
    <section class="panel c12">
      <h2><Icon name="image" />Fotos <span class="muted small">· {photos.length} de {MAX_SESSION_PHOTOS}</span></h2>
      {photos.length > 0 && (
        <div class="photos photos-edit" role="list" aria-label="Fotos de la sesión">
          {photos.map((id, i) => (
            <div key={id} class="photo-slot" role="listitem">
              <Photo id={id} alt={`Foto ${i + 1} de la sesión`} onClick={() => setViewing(i)} />
              <div class="photo-tools">
                <IconButton icon="left" label={`Mover la foto ${i + 1} antes`} disabled={i === 0} onClick={() => move(i, -1)} />
                <IconButton icon="right" label={`Mover la foto ${i + 1} después`} disabled={i === photos.length - 1} onClick={() => move(i, 1)} />
                <IconButton icon="trash" danger label={`Quitar la foto ${i + 1}`} onClick={() => void removePhoto(id)} />
              </div>
            </div>
          ))}
        </div>
      )}
      <div class="row">
        <button type="button" class="btn" onClick={add} disabled={adding || photos.length >= MAX_SESSION_PHOTOS}>
          <Icon name="image" size={16} />{adding ? 'Subiendo…' : 'Añadir fotos'}
        </button>
        <span class="muted small">Se reducen para que ocupen poco y se suben al momento. Las ven los jugadores de la partida.</span>
      </div>
      {viewing !== null && photos.length > 0 && (
        <PhotoViewer ids={photos} start={Math.min(viewing, photos.length - 1)} label="la sesión" onClose={() => setViewing(null)} />
      )}
    </section>
  );
}

/* ---------- notas de master ---------- */

function MasterNotesPanel({ id }: { id: string }) {
  const master = hasMasterData.value;
  const notes = useSessionNotes(id);
  if (!master) {
    return <p class="muted small c12"><Icon name="lock" size={14} /> Las notas de master de la sesión solo las ven los masters.</p>;
  }
  const save = (v: string) => run(() => (notes ? db().repos.sessionNotes.update(id, { notes: v }) : db().repos.sessionNotes.set(id, { notes: v, characters: {} })));
  return (
    <section class="panel panel-secret c12">
      <h2><Icon name="lock" />Notas de master</h2>
      {notes === undefined ? <p class="muted">Cargando…</p> : (
        <TextInput multiline rows={5} value={notes?.notes ?? ''} ariaLabel="Notas de master de la sesión"
          placeholder="Ganchos pendientes, experiencia entregada, lo que los jugadores no saben…" onCommit={save} />
      )}
      <p class="muted small" style={{ marginBottom: '0' }}>Solo las ven los masters. Se guardan al salir del cuadro.</p>
    </section>
  );
}

/* ---------- vista del jugador ---------- */

function ReadOnlySession({ c, s }: { c: WithId<Campaign>; s: WithId<Session> }) {
  const nameOf = (id: string) => { const ch = characterById(id); return ch ? characterLabel(ch) : memberCharacterName(c, id); };
  const log = characterLogList(s, nameOf);
  const r = realMin(s);
  return (
    <div class="grid">
      <section class="panel c12">
        <dl class="dl">
          <dt>Horario</dt><dd>{s.actualStart && s.actualEnd ? `${s.actualStart} – ${s.actualEnd}` : s.actualStart || '—'}{r != null && s.status === 'played' ? ` (${fmtDuration(r)})` : ''}</dd>
          <dt>Jugadores</dt><dd>{attendanceList(s).filter(a => a.present).map(a => {
            const n = a.characterId ? nameOf(a.characterId) : null;
            return n ? `${n} (${playerName(a.playerId)})` : playerName(a.playerId);
          }).join(', ') || '—'}</dd>
        </dl>
      </section>
      <section class="panel c12">
        <h2>Resumen</h2>
        {s.summary?.trim() ? <div class="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.summary) }} /> : <p class="muted">Sin resumen.</p>}
        {log.length > 0 && (
          <div class="stack-sm" style={{ marginTop: 'var(--sp-3)' }}>
            {log.map(n => (
              <p key={n.characterId} style={{ margin: '0' }}>
                <b>{n.name}:</b> {n.fate && <Chip tone={n.fate === 'dead' ? 'danger' : 'muted'}>{fateLabel(n.fate)}</Chip>} {n.text}
              </p>
            ))}
          </div>
        )}
        <PhotoGrid ids={s.photos ?? []} label="la sesión" />
      </section>
    </div>
  );
}
