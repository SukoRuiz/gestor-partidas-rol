/* Una partida: resumen y avance, sesiones, historia, jugadores con su ficha, datos de la partida y valoración. */
import { useState } from 'preact/hooks';
import type { Adventure, Campaign, CampaignMember, CampaignStatus, CharacterStatus, Session, WithId } from '@/domain/types';
import {
  CAMPAIGN_STATUS, attendanceList, bySessionDate, campaignPeriod, campaignStatusLabel, hasAttended,
  newSession, nextCampaignData, numberSessions, progress, realMin, sessionStatusLabel, suggestCharacter, type Progress,
} from '@/domain/campaigns';
import { adventurePath, nextAdventure } from '@/domain/sagas';
import { canRate } from '@/domain/ratings';
import { dayDiff, fmtDate, fmtDay, fmtDuration, fmtHours, fmtNum, fmtPct, plural, today } from '@/domain/time';
import { STATUS, characterLabel, newCharacter, statusLabel } from '@/domain/characters';
import { byName } from '@/domain/text';
import {
  adventureById, adventures, campaignById, campaigns, characterById, characters, db, gameById, groupById, groups, hasMasterData, isStaff,
  layoutsOf, loaded, me, playerName, players, sagaById, sessionsOf,
} from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Avatar, Chip, Empty, IconButton, Loading, MaybeLink, PageHeader } from '@/ui/bits';
import { Tabs } from '@/ui/Tabs';
import { Field, TextInput } from '@/ui/form';

import { confirmDialog, done, errorText, run, toast } from '@/ui/feedback';
import { exportPdf, layoutFor, printSheets, type PrintItem } from '@/sheet/print';
import { SessionPage } from './SessionPage';
import { StatsPanel } from '@/features/stats/StatsSection';
import { changeMemberCharacter, createSession, deleteCampaign, saveMembers, setCharacterStatus } from './ops';
import { masterOptions } from './masters';
import { AdventureOptions } from './CampaignsSection';
import { CampaignHistory } from '@/features/history/History';
import { CampaignRatings, MyRating, RatingChip } from '@/features/ratings/Ratings';

const TABS = [
  { id: '', label: 'Sesiones' },
  { id: 'historia', label: 'Historia' },
  { id: 'jugadores', label: 'Jugadores y fichas' },
  { id: 'datos', label: 'Datos de la partida' },
  { id: 'estadisticas', label: 'Estadísticas' },
  { id: 'valoracion', label: 'Valoración' },
];

export function CampaignPage({ id }: { id: string }) {
  const [busy, setBusy] = useState('');
  if (!loaded.value.campaigns || !loaded.value.sessions || !loaded.value.games || !loaded.value.adventures) return <Loading />;
  const c = campaignById(id);
  if (!c) return <div class="panel"><Empty icon="campaigns" title="Esta partida no existe o no tienes acceso"><a href={href('partidas')}>Volver a las partidas</a></Empty></div>;
  const r = route.value.rest;
  if (r[0] === 'sesiones' && r[1]) return <SessionPage c={c} sessionId={r[1]} />;
  const staff = isStaff.value;
  const g = gameById(c.gameId);
  const adv = adventureById(c.adventureId);
  const { saga, arc } = adventurePath(adv, sagaById);
  const group = groupById(c.groupId);
  const ss = sessionsOf(c.id);
  const pr = progress(c, adv, ss);
  const noSheet = c.members.filter(m => !m.characterId || !characterById(m.characterId));
  const tab = r[0] ?? '';
  // valoración: la ve quien ve los datos de master; el jugador, si puede valorar (vino y está terminada)
  const rateTab = staff ? hasMasterData.value : canRate(c, me.value?.playerId);
  const tabs = TABS.filter(t => t.id !== 'valoracion' || rateTab);
  const newSessionNow = async () => {
    const sid = await run(() => createSession(c, newSession(c, { sessions: ss, statusOf: id => characterById(id)?.status })), 'Sesión creada');
    if (sid) navigate('partidas', c.id, 'sesiones', sid);
  };

  // fichas de la partida, para imprimir todas a la vez
  const items = (): PrintItem[] => {
    if (!g) return [];
    const layout = layoutFor(g, layoutsOf(g.id), c.layoutId);
    if (!layout) return [];
    return c.members.flatMap(m => {
      const ch = m.characterId ? characterById(m.characterId) : null;
      return ch ? [{ character: ch, game: g, layout }] : [];
    });
  };
  const printAll = async (what: 'print' | 'pdf') => {
    const its = items();
    if (!its.length) {
      toast(g && !layoutFor(g, layoutsOf(g.id), c.layoutId) ? 'El juego aún no tiene layout para dibujar las fichas.' : 'Ningún jugador tiene ficha en esta partida.', 'error');
      return;
    }
    setBusy('Preparando…');
    try {
      if (what === 'print') await printSheets(its);
      else await exportPdf(its, (n, t) => setBusy(`Página ${n} de ${t}…`));
    } catch (e) {
      toast(`No se ha podido ${what === 'print' ? 'imprimir' : 'exportar'}: ${errorText(e)}`, 'error');
    } finally { setBusy(''); }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `¿Borrar la partida «${c.name}»?`,
      message: `Se borra la partida${ss.length ? ` y sus ${ss.length} sesiones` : ''}. Las fichas, los jugadores y la aventura no se borran. No se puede deshacer.\nSi ya no se juega, mejor cambia su estado a «Terminada».`,
      confirm: 'Borrar partida', danger: true,
    });
    if (ok && await done(() => deleteCampaign(c), 'Partida borrada')) navigate('partidas');
  };

  const tone = CAMPAIGN_STATUS.find(s => s.id === c.status)?.tone;
  return (
    <>
      <PageHeader back={href('partidas')} title={c.name}
        chips={<>
          {g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
          <Chip tone={tone}>{campaignStatusLabel(c.status)}</Chip>
          {saga && <Chip tone="muted">Campaña</Chip>}
          {staff && <RatingChip c={c} />}
        </>}
        sub={<>
          {saga && <><Icon name="book" size={14} /> <MaybeLink to={staff ? href('aventuras', 'campana', saga.id) : null}><b>{saga.name}</b></MaybeLink>{arc && <> › {arc.name}</>} › </>}
          {adv && (adv.name !== c.name || saga || staff) && <>Aventura <MaybeLink to={staff ? href('aventuras', 'aventura', adv.id) : null}><b>{adv.name}</b></MaybeLink> · </>}
          {group ? <>Grupo <MaybeLink to={staff ? href('grupos', group.id) : null}><b>{group.name}</b></MaybeLink> · </> : null}
          Master <MaybeLink to={staff ? href('jugadores', c.masterId) : null}><b>{playerName(c.masterId)}</b></MaybeLink>
        </>}
        actions={<>
          {staff && <button class="btn btn-primary" onClick={() => void newSessionNow()}><Icon name="plus" />Nueva sesión</button>}
          {staff && <IconButton icon="trash" label="Borrar partida" danger onClick={remove} />}
        </>} />
      {busy && <div class="loading"><span class="spinner" />{busy}</div>}
      {staff && c.status === 'finished' && <NextAdventure c={c} />}
      {!staff && tab !== 'valoracion' && <MyRating c={c} compact />}
      {staff && noSheet.length > 0 && (
        <p class="notice" role="status">
          <b>{noSheet.length === 1 ? 'Un jugador no tiene' : `${noSheet.length} jugadores no tienen`} ficha asignada:</b>{' '}
          {noSheet.map(m => playerName(m.playerId)).join(', ')}.{' '}
          {tab !== 'jugadores' && <a href={href('partidas', c.id, 'jugadores')}>Asignarlas en «Jugadores y fichas»</a>}
        </p>
      )}

      <div class="grid">
        <ProgressPanel adv={adv} pr={pr} />
        <div class="panel kpi c3">
          <small>Sesiones</small>
          <b>{pr.sum.played}</b>
          <span class="muted">{[pr.sum.avgReal != null && `media ${fmtDuration(pr.sum.avgReal)}`, pr.sum.cancelled && plural(pr.sum.cancelled, 'cancelada', 'canceladas')].filter(Boolean).join(' · ') || 'jugadas'}</span>
        </div>
        <div class="panel kpi c3">
          <small>Asistencia</small>
          <b>{fmtPct(pr.sum.attendance)}</b>
          <span class="muted">{pr.sum.convocations ? `${pr.sum.presences} de ${pr.sum.convocations}` : 'sin datos'}</span>
        </div>
      </div>

      <Tabs label="Apartados de la partida">
        {tabs.map(t => (
          <a key={t.id} class={`tab ${tab === t.id ? 'on' : ''}`} href={href('partidas', c.id, t.id || undefined)}>
            {t.id === 'jugadores' && !staff ? 'Jugadores' : t.label}
            {t.id === '' && ss.length > 0 && <span class="soon-tag">{ss.length}</span>}
            {t.id === 'jugadores' && <span class={`soon-tag ${staff && noSheet.length ? 'warn' : ''}`} title={staff && noSheet.length ? `${noSheet.length} sin ficha` : undefined}>{c.members.length}</span>}
          </a>
        ))}
      </Tabs>

      {tab === '' && <SessionsTab c={c} sessions={ss} onOpen={s => navigate('partidas', c.id, 'sesiones', s.id)} />}
      {tab === 'historia' && <CampaignHistory c={c} />}
      {tab === 'jugadores' && <MembersTab c={c} busy={busy} onPrint={printAll} />}
      {tab === 'datos' && <DataTab c={c} sessions={ss} />}
      {tab === 'estadisticas' && <StatsPanel key={c.id} fixed={{ campaignId: c.id }} />}
      {tab === 'valoracion' && rateTab && (staff ? <CampaignRatings c={c} /> : <MyRating c={c} />)}
    </>
  );
}

/**
 * Partida terminada de una aventura de campaña: propone crear la partida de la siguiente aventura con los
 * mismos jugadores (D64). Si ese grupo ya tiene partida de la siguiente, enlaza con ella.
 */
function NextAdventure({ c }: { c: WithId<Campaign> }) {
  const adv = adventureById(c.adventureId);
  const saga = adv?.sagaId ? sagaById(adv.sagaId) : null;
  const next = nextAdventure(saga, adventures.value, c.adventureId);
  if (!saga || !next) return null;
  const existing = campaigns.value.find(x => x.adventureId === next.id && x.groupId === c.groupId && (c.groupId || x.memberIds.some(p => c.memberIds.includes(p))));
  const create = async () => {
    const ok = await confirmDialog({
      title: `Siguiente aventura: «${next.name}»`,
      message: `Se crea la partida de «${next.name}» con el mismo grupo, master y layout, y los mismos jugadores (${c.members.map(m => playerName(m.playerId)).join(', ') || 'ninguno'}), cada uno con su ficha activa. Después se puede cambiar todo.`,
      confirm: 'Crear partida',
    });
    if (!ok) return;
    const id = db().repos.campaigns.newId();
    if (await done(() => db().batch([{ op: 'set', col: 'campaigns', id, data: nextCampaignData(c, next, characters.value) }]), 'Partida creada')) navigate('partidas', id);
  };
  return (
    <p class="notice row wrap" role="status" style={{ gap: 'var(--sp-3)' }}>
      <span class="grow">Partida terminada. En la campaña <b>{saga.name}</b> sigue la aventura <b>{next.name}</b>.</span>
      {existing
        ? <a class="btn btn-sm" href={href('partidas', existing.id)}>Ver su partida</a>
        : <button class="btn btn-sm btn-primary" onClick={() => void create()}><Icon name="plus" size={16} />Crear la partida de la siguiente aventura</button>}
    </p>
  );
}

/* ---------- avance ---------- */

function ProgressPanel({ adv, pr }: { adv: WithId<Adventure> | null; pr: Progress }) {
  const s = pr.sum;
  if (pr.target == null) {
    return (
      <div class="panel kpi c6">
        <small>Horas jugadas</small>
        <b>{fmtHours(s.withReal ? s.real : null)}</b>
        <span class="muted small">
          {!adv ? 'La aventura de esta partida ya no existe.'
            : isStaff.value ? <>Pon las <a href={href('aventuras', 'aventura', adv.id)}>horas previstas de la aventura</a> para ver el avance y cuándo terminaría al ritmo actual.</>
              : 'La aventura no tiene horas previstas: no se puede calcular el avance.'}
        </span>
      </div>
    );
  }
  return (
    <div class="panel kpi c6">
      <small>Avance de la aventura</small>
      <b>{fmtHours(pr.real)} <span class="muted kpi-of">de {fmtHours(pr.target)} previstas</span></b>
      <div class="prog" title={`${fmtPct(pr.pct)} de las horas previstas`}>
        <i style={{ width: `${Math.min(1, pr.pct ?? 0) * 100}%` }} />
      </div>
      <span class="muted small" style={{ marginTop: '6px' }}>
        {pr.done ? <>Horas previstas cumplidas{pr.estEnd ? ` el ${fmtDate(pr.estEnd)}` : ''}</> : <>
          {fmtPct(pr.pct)} · faltan {fmtHours(pr.remaining)}
          {pr.sessionsLeft != null && <> (unas {plural(pr.sessionsLeft, 'sesión', 'sesiones')})</>}
          {pr.estEnd && <> · al ritmo actual acaba el <b class="text">{fmtDate(pr.estEnd)}</b></>}
          {pr.perSession == null && <> · el ritmo se calcula con las sesiones jugadas</>}
        </>}
      </span>
      <span class="muted small">
        {[
          pr.perSession != null && `sesiones de ${fmtDuration(pr.perSession)} de media`,
          s.avgInterval != null && `una sesión cada ${fmtNum(s.avgInterval)} días`,
          pr.perMonth != null && `${fmtHours(pr.perMonth)} al mes`,
        ].filter(Boolean).join(' · ')}
      </span>
    </div>
  );
}

/* ---------- sesiones ---------- */

function SessionsTab({ c, sessions, onOpen }: { c: WithId<Campaign>; sessions: WithId<Session>[]; onOpen: (s: WithId<Session>) => void }) {
  const color = gameById(c.gameId)?.color;
  const nums = numberSessions(sessions);
  const list = [...sessions].sort(bySessionDate).reverse();
  const now = today();
  return (
    <div class="grid">
      <section class="panel c8 table-panel">
        {list.length === 0 ? (
          <Empty icon="campaigns" title="Aún no hay sesiones">{isStaff.value ? 'Registra la primera con «Nueva sesión».' : ''}</Empty>
        ) : (
          <div class="table-wrap">
            <table class="table sessions">
              <thead><tr><th>Nº</th><th>Fecha</th><th>Sesión</th><th class="num">Horas</th><th class="num">Asist.</th></tr></thead>
              <tbody>
                {list.map(s => {
                  const r = realMin(s), att = attendanceList(s);
                  const played = s.status === 'played';
                  return (
                    <tr key={s.id} class={`click st-${s.status}`} tabIndex={0} onClick={() => onOpen(s)}
                      onKeyDown={e => { if (e.key === 'Enter') onOpen(s); }}>
                      <td class="muted">{nums.get(s.id) ?? '—'}</td>
                      <td class="nowrap">{fmtDay(s.date, now)}{s.status === 'planned' && s.actualStart ? ` · ${s.actualStart}` : ''}</td>
                      <td>
                        {s.title ? <b>{s.title}</b> : <span class="muted">{played ? 'Sin título' : ''}</span>}
                        {!played && <> <Chip tone={s.status === 'cancelled' ? 'danger' : undefined}>{sessionStatusLabel(s.status)}</Chip></>}
                      </td>
                      <td class="num">{played ? fmtDuration(r) : '—'}</td>
                      <td class="num">{att.length ? `${att.filter(a => a.present).length}/${att.length}` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section class="panel c4">
        <h2><Icon name="players" />En la mesa</h2>
        {c.members.length === 0 && <p class="muted">Sin jugadores.{isStaff.value && <> Añádelos en <a href={href('partidas', c.id, 'jugadores')}>Jugadores y fichas</a>.</>}</p>}
        <div class="items items-one">
          {c.members.map(m => {
            // el jugador solo puede leer su ficha: de los demás, la copia del nombre guardada en la partida
            const ch = m.characterId ? characterById(m.characterId) : null;
            const name = ch ? characterLabel(ch) : m.characterId ? m.characterName : undefined;
            const to = ch ? href('fichas', ch.id, 'partida', c.id) : isStaff.value ? href('jugadores', m.playerId) : null;
            const body = <>
              <Avatar name={name ?? playerName(m.playerId)} color={name ? color : undefined} />
              <span class="item-text">
                <b>{name ?? <span class="muted">Sin ficha</span>}</b>
                <span>{[playerName(m.playerId), ch && ch.status !== 'active' ? statusLabel(ch.status) : '', c.groupId && !groupById(c.groupId)?.playerIds.includes(m.playerId) ? 'de fuera del grupo' : ''].filter(Boolean).join(' · ')}</span>
              </span>
            </>;
            const out = ch && ch.status !== 'active' ? ' item-out' : '';
            return to ? <a key={m.playerId} class={`item${out}`} href={to}>{body}</a> : <div key={m.playerId} class={`item item-static${out}`}>{body}</div>;
          })}
        </div>
      </section>
    </div>
  );
}

/* ---------- jugadores y fichas ---------- */

const NEW_CHAR = '__new__';

function MembersTab({ c, busy, onPrint }: { c: WithId<Campaign>; busy: string; onPrint: (what: 'print' | 'pdf') => void }) {
  const staff = isStaff.value;
  const g = gameById(c.gameId);
  const group = groupById(c.groupId);
  const used = new Set(c.members.map(m => m.playerId));
  const free = players.value.filter(p => p.active && !used.has(p.id)).sort(byName);
  const fromGroup = free.filter(p => group?.playerIds.includes(p.id));
  const fromOthers = free.filter(p => !group?.playerIds.includes(p.id));
  const save = (members: CampaignMember[]) => run(() => saveMembers(c, members));

  // la ficha es la misma en todas las sesiones de la partida: cambiarla es una corrección para todas (D72)
  const setChar = async (i: number, v: string) => {
    const m = c.members[i]!;
    const inSessions = sessionsOf(c.id).filter(s => m.playerId in (s.attendance ?? {})).length;
    if (m.characterId && inSessions) {
      const ok = await confirmDialog({
        title: `¿Cambiar la ficha de ${playerName(m.playerId)}?`,
        message: `La ficha de un jugador es la misma en toda la partida: se cambia también en ${plural(inSessions, 'su sesión', 'sus sesiones')}, y sus apuntes pasan a la nueva ficha.\nSi su personaje ha muerto o se ha retirado, márcalo en el estado de la ficha (o en el apunte de la sesión): el jugador deja la partida.`,
        confirm: 'Cambiar ficha',
      });
      if (!ok) return;
    }
    let characterId = v || undefined;
    if (v === NEW_CHAR) {
      if (!g) return;
      const id = await run(() => db().repos.characters.create(newCharacter(g, `Personaje de ${playerName(m.playerId)}`, m.playerId)), 'Ficha creada');
      if (!id) return;
      characterId = id;
    }
    await run(() => changeMemberCharacter(c, m.playerId, characterId));
  };
  const setStatus = (id: string, status: CharacterStatus) => {
    const ch = characterById(id);
    if (ch) void run(() => setCharacterStatus(ch, status), 'Estado cambiado');
  };
  const add = (pid: string) => {
    const ch = suggestCharacter(pid, c.gameId, characters.value);
    const members = [...c.members, ch ? { playerId: pid, characterId: ch } : { playerId: pid }]
      .sort((a, b) => playerName(a.playerId).localeCompare(playerName(b.playerId), 'es'));
    void save(members);
  };
  const removeMember = async (i: number) => {
    const m = c.members[i]!;
    const ss = sessionsOf(c.id);
    // quien ha jugado alguna sesión sigue siendo jugador de la partida (D68)
    if (hasAttended(m.playerId, ss)) {
      await confirmDialog({
        title: 'No se puede quitar',
        message: `${playerName(m.playerId)} ha jugado sesiones de esta partida: sigue siendo jugador de ella (cuenta en su historia y en las estadísticas).`,
        confirm: 'Entendido',
      });
      return;
    }
    const convoked = ss.filter(s => m.playerId in (s.attendance ?? {})).length;
    const ok = await confirmDialog({
      title: `¿Quitar a ${playerName(m.playerId)} de la partida?`,
      message: `${convoked ? `Se quita también de ${plural(convoked, 'la sesión', 'las sesiones')} a la${convoked === 1 ? '' : 's'} que estaba convocado (no vino). ` : ''}Su ficha no se borra.`,
      confirm: 'Quitar',
    });
    if (ok) await run(() => saveMembers(c, c.members.filter((_, j) => j !== i), [m.playerId]));
  };

  const gl = layoutsOf(c.gameId).filter(l => l.pages.length);
  const defaultLayout = g ? layoutFor(g, gl) : null;
  return (
    <div class="grid">
    <section class={`panel ${staff ? 'c8' : 'c12'}`}>
      <h2><Icon name="players" />{staff ? 'Jugadores y su ficha' : 'Jugadores y personajes'}</h2>
      {c.members.length === 0 && <p class="muted">Todavía no hay jugadores en esta partida.</p>}
      <div class="members">
        {c.members.map((m, i) => {
          const mine = characters.value.filter(ch => ch.playerId === m.playerId && ch.gameId === c.gameId);
          const cur = m.characterId ? characterById(m.characterId) : null;
          const outside = c.groupId && !group?.playerIds.includes(m.playerId);
          return (
            <div key={m.playerId} class={`member-row ${cur && cur.status !== 'active' ? 'member-out' : ''}`}>
              <Avatar name={playerName(m.playerId)} />
              <MaybeLink class="grow member-name" to={staff ? href('jugadores', m.playerId) : null}>
                <b>{playerName(m.playerId)}</b>
                {outside && <span class="muted small"> · de fuera del grupo</span>}
                {cur && cur.status !== 'active' && <span class="muted small"> · ha dejado la partida ({statusLabel(cur.status).toLowerCase()})</span>}
              </MaybeLink>
              {staff ? (
                <select class="input input-sm member-char" aria-label={`Personaje de ${playerName(m.playerId)}`} value={m.characterId ?? ''}
                  onChange={e => void setChar(i, (e.currentTarget as HTMLSelectElement).value)}>
                  <option value="">— sin ficha —</option>
                  {mine.map(ch => <option key={ch.id} value={ch.id}>{characterLabel(ch)}{ch.status !== 'active' ? ` (${statusLabel(ch.status).toLowerCase()})` : ''}</option>)}
                  {m.characterId && !mine.some(ch => ch.id === m.characterId) && <option value={m.characterId}>{cur ? characterLabel(cur) : '(ficha borrada)'}</option>}
                  {g && <option value={NEW_CHAR}>+ Nueva ficha…</option>}
                </select>
              ) : <span>{cur ? characterLabel(cur) : m.characterId && m.characterName ? m.characterName : <span class="muted">Sin ficha</span>}</span>}
              {staff && (cur ? (
                <select class="input input-sm member-status" aria-label={`Estado de la ficha de ${playerName(m.playerId)}`} value={cur.status}
                  onChange={e => setStatus(cur.id, (e.currentTarget as HTMLSelectElement).value as CharacterStatus)}>
                  {STATUS.map(st => <option key={st.id} value={st.id}>{st.label}</option>)}
                </select>
              ) : <span class="member-status" />)}
              {cur ? <a class="icon-btn" href={href('fichas', cur.id, 'partida', c.id)} title="Abrir la ficha" aria-label={`Abrir la ficha de ${characterLabel(cur)}`}><Icon name="sheets" size={18} /></a> : <span class="icon-btn" />}
              {staff && <IconButton icon="close" label={`Quitar a ${playerName(m.playerId)} de la partida`} onClick={() => void removeMember(i)} />}
            </div>
          );
        })}
      </div>
    </section>

    {staff && <section class="panel c4 side-options">
      <h2><Icon name="sheets" />Opciones de las fichas</h2>
      {staff && (
        <Field label="Añadir jugador">
          <select class="input" value="" disabled={!free.length} aria-label="Añadir jugador a la partida"
            onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) add(v); }}>
            <option value="">{free.length ? 'Elige un jugador…' : 'No hay más jugadores activos'}</option>
            {fromGroup.length > 0 && <optgroup label={`Del grupo ${group?.name ?? ''}`}>{fromGroup.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
            {fromOthers.length > 0 && <optgroup label={group ? 'De otros grupos' : 'Jugadores'}>{fromOthers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
          </select>
        </Field>
      )}
      {staff && (
        <Field label="Layout de las fichas" hint="Con el que se ven e imprimen las fichas de esta partida">
          <select class="input" value={c.layoutId ?? ''} aria-label="Layout de las fichas de la partida"
            onChange={e => void run(() => db().repos.campaigns.update(c.id, { layoutId: (e.currentTarget as HTMLSelectElement).value || undefined }))}>
            <option value="">{defaultLayout ? `El del juego (${defaultLayout.name})` : 'El del juego'}</option>
            {gl.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
      )}
      <div class="field-main">
        <span class="field-label">Todas las fichas de la partida</span>
        <div class="row wrap">
          <button class="btn btn-ghost" disabled={!!busy} onClick={() => onPrint('print')} title="Imprimir las fichas de todos los jugadores"><Icon name="print" size={16} />Imprimir</button>
          <button class="btn btn-ghost" disabled={!!busy} onClick={() => onPrint('pdf')} title="Descargar las fichas de todos los jugadores en un PDF"><Icon name="download" size={16} />PDF</button>
        </div>
      </div>
    </section>}
    </div>
  );
}

/* ---------- datos de la partida ---------- */

function DataTab({ c, sessions }: { c: WithId<Campaign>; sessions: WithId<Session>[] }) {
  if (!isStaff.value) return <ReadOnlyData c={c} sessions={sessions} />;
  const g = gameById(c.gameId);
  const save = (patch: Partial<Data<Campaign>>) => run(() => db().repos.campaigns.update(c.id, patch));
  const gameAdvs = adventures.value.filter(a => a.gameId === c.gameId);
  const adv = adventureById(c.adventureId);
  const period = campaignPeriod(c, progress(c, adv, sessions).sum);
  return (
    <div class="grid">
      <section class="panel c6">
        <h2>General</h2>
        <div class="form form-1">
          <Field label="Nombre"><TextInput value={c.name} required onCommit={v => save({ name: v })} /></Field>
          <Field label="Estado">
            <select class="input" value={c.status} onChange={e => void save({ status: (e.currentTarget as HTMLSelectElement).value as CampaignStatus })}>
              {CAMPAIGN_STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Descripción">
            <TextInput multiline rows={4} value={c.description} placeholder="Ambientación, gancho, lo que haga falta recordar…" onCommit={v => save({ description: v })} />
          </Field>
        </div>
      </section>

      <section class="panel c6">
        <h2>Aventura y mesa</h2>
        <div class="form">
          <Field label="Juego" hint="No se puede cambiar: las fichas y la aventura son de este juego">
            <input class="input" value={g?.name ?? ''} disabled />
          </Field>
          <Field label="Aventura">
            <select class="input" value={c.adventureId} onChange={e => void save({ adventureId: (e.currentTarget as HTMLSelectElement).value })}>
              {!gameAdvs.some(a => a.id === c.adventureId) && <option value={c.adventureId}>(aventura borrada)</option>}
              <AdventureOptions gameId={c.gameId} />
            </select>
          </Field>
          <div class="field-wide"><AdventureInfo adv={adv} links /></div>
          <Field label="Grupo">
            <select class="input" value={c.groupId} onChange={e => void save({ groupId: (e.currentTarget as HTMLSelectElement).value })}>
              <option value="">Sin grupo</option>
              {groups.value.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </Field>
          <Field label="Master">
            <select class="input" value={c.masterId} onChange={e => void save({ masterId: (e.currentTarget as HTMLSelectElement).value })}>
              {masterOptions(c.masterId).map(p => <option key={p.id} value={p.id}>{p.name}{p.isMaster ? '' : ' (no es master)'}</option>)}
            </select>
          </Field>
          <Field label="Inicio" hint="La primera sesión jugada">
            <span class="input input-static" aria-label="Fecha de inicio">{period.start ? fmtDate(period.start) : 'Sin sesiones jugadas'}</span>
          </Field>
          <Field label="Fin" hint="La última sesión jugada, al terminar la partida">
            <span class="input input-static" aria-label="Fecha de fin">{endText(c, period)}</span>
          </Field>
        </div>
      </section>
    </div>
  );
}

/** Texto de la fecha de fin: la última sesión jugada si la partida está terminada. */
const endText = (c: Pick<Campaign, 'status'>, p: { start: string | null; end: string | null }) =>
  p.end ? fmtDate(p.end) : c.status === 'finished' ? '—' : c.status === 'paused' ? 'En pausa' : 'En curso';

/**
 * Datos de la campaña, el arco y la aventura de la partida. `links`: con acceso a sus pantallas (admin y
 * master; el jugador no las ve).
 */
function AdventureInfo({ adv, links }: { adv: WithId<Adventure> | null; links?: boolean }) {
  if (!adv) return <p class="muted small">La aventura de esta partida ya no existe.</p>;
  const { saga, arc } = adventurePath(adv, sagaById);
  const hours = (h?: number) => (h != null ? `${fmtNum(h)} h previstas` : 'sin horas previstas');
  return (
    <div class="adv-info">
      {saga && (
        <div class="adv-info-block">
          <div class="row between wrap">
            <span><span class="muted small">Campaña</span> <b>{saga.name}</b></span>
            {links && <a class="btn btn-sm btn-ghost" href={href('aventuras', 'campana', saga.id)}><Icon name="book" size={16} />Ver la campaña</a>}
          </div>
          <div class="muted small">{[saga.source, saga.plannedHours != null ? `${fmtNum(saga.plannedHours)} h estimadas en total` : ''].filter(Boolean).join(' · ')}</div>
          {saga.description && <div class="small pre">{saga.description}</div>}
          {arc && (
            <div class="adv-info-arc">
              <span><span class="muted small">Arco</span> <b>{arc.name}</b></span>
              {arc.description && <div class="small pre">{arc.description}</div>}
            </div>
          )}
        </div>
      )}
      <div class="adv-info-block">
        <div class="row between wrap">
          <span><span class="muted small">{saga ? 'Aventura' : 'Aventura independiente'}</span> <b>{adv.name}</b></span>
          {links && <a class="btn btn-sm btn-ghost" href={href('aventuras', 'aventura', adv.id)}><Icon name="book" size={16} />Ver la aventura</a>}
        </div>
        <div class="muted small">{[adv.source, hours(adv.plannedHours)].filter(Boolean).join(' · ')}{links && ' (las horas previstas se cambian en la aventura)'}</div>
        {adv.description && <div class="small pre">{adv.description}</div>}
      </div>
    </div>
  );
}

function ReadOnlyData({ c, sessions }: { c: WithId<Campaign>; sessions: WithId<Session>[] }) {
  const adv = adventureById(c.adventureId);
  const period = campaignPeriod(c, progress(c, adv, sessions).sum);
  const since = period.start && !period.end ? dayDiff(period.start, today()) : null;
  return (
    <div class="grid">
      <section class="panel c6">
        <h2>Aventura</h2>
        <AdventureInfo adv={adv} />
      </section>
      <section class="panel c6">
        <dl class="dl">
          <dt>Inicio</dt><dd>{period.start ? fmtDate(period.start) : 'Sin sesiones jugadas'}{since != null && since > 0 ? ` (hace ${plural(since, 'día', 'días')})` : ''}</dd>
          <dt>Fin</dt><dd>{endText(c, period)}</dd>
          {c.description && <><dt>Descripción</dt><dd class="pre">{c.description}</dd></>}
        </dl>
      </section>
    </div>
  );
}
