/* Estadísticas: filtros arriba y, debajo, cifras, gráficos y tablas del ámbito elegido.
 * `StatsPanel` se usa también dentro de un juego o de una partida, con parte del ámbito fijo. */
import { useState } from 'preact/hooks';
import type { CharacterStatus, WithId, Campaign, Session } from '@/domain/types';
import { byPlayer, campaignPeriod, campaignStatusLabel, CAMPAIGN_STATUS, frequencyLabel, progress, sessionStatusLabel, summarize, bySessionDate, numberSessions, realMin, attendanceList } from '@/domain/campaigns';
import {
  applyScope, breakdown, byMonth, charactersByStatus, hoursByPlayerAndGame, isEmptyScope, masterRanking, progressSeries, sessionSeries,
  yearsOf, type StatsScope,
} from '@/domain/stats';
import { fmtDate, fmtDay, fmtDuration, fmtHours, fmtNum, fmtPct, fmtRelativeDay, plural, today } from '@/domain/time';
import { STATUS } from '@/domain/characters';
import { byName } from '@/domain/text';
import {
  adventureById, adventures, campaignById, campaigns, characters, gameById, games, groupById, groups, isStaff, loaded, me, playerName, players, sagaById,
  sagas, sessions,
} from '@/app/state';
import { href, route } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, Loading, MaybeLink, PageHeader } from '@/ui/bits';
import { ColumnChart, Legend, MeterList, ProgressChart, SegBar } from '@/ui/charts';

/** Enlaces directos: #/estadisticas/juego/<id>, …/grupo/<id>, …/jugador/<id>… */
const KINDS: Record<string, keyof StatsScope> = {
  juego: 'gameId', campana: 'sagaId', aventura: 'adventureId', grupo: 'groupId', master: 'masterId', partida: 'campaignId', jugador: 'playerId',
};
export const statsHref = (kind: keyof typeof KINDS, id: string) => href('estadisticas', kind, id);

export function StatsSection() {
  const r = route.value;
  const key = r.id && KINDS[r.id] && r.rest[0] ? KINDS[r.id] : undefined;
  const initial: StatsScope = key ? { [key]: r.rest[0] } : {};
  return (
    <>
      <PageHeader title={isStaff.value ? 'Estadísticas' : 'Tus estadísticas'}
        sub={isStaff.value ? 'Horas, sesiones, asistencia y ritmo. Elige qué mirar con los filtros.' : 'Tus horas, sesiones y asistencia en las partidas en las que juegas.'} />
      <StatsPanel key={`${r.id ?? ''}/${r.rest[0] ?? ''}`} initial={initial}
        fixed={!isStaff.value && me.value?.playerId ? { playerId: me.value.playerId } : undefined} />
    </>
  );
}

/* Colores de los estados de las fichas (comprobados para daltonismo sobre los paneles). */
const STATUS_COLOR: Record<CharacterStatus, string> = { active: '#338ced', dead: '#e76624', retired: '#9887ef' };

const ready = () => ['campaigns', 'sessions', 'games', 'adventures', 'players', 'groups', 'characters'].every(k => loaded.value[k]);

/** Filtros + resultados. Lo que esté en `fixed` no se puede cambiar (ni se muestra como filtro). */
export function StatsPanel({ fixed = {}, initial = {} }: { fixed?: StatsScope; initial?: StatsScope }) {
  const [sel, setSel] = useState<StatsScope>(initial);
  if (!ready()) return <Loading />;
  const scope: StatsScope = { ...sel, ...fixed };
  const set = (k: keyof StatsScope, v: string) => setSel(s => {
    const next = { ...s, [k]: v || undefined };
    if (k === 'gameId' && v) {
      // al cambiar de juego, fuera la aventura y la partida de otro juego
      if (next.sagaId && sagaById(next.sagaId)?.gameId !== v) next.sagaId = undefined;
      if (next.adventureId && adventureById(next.adventureId)?.gameId !== v) next.adventureId = undefined;
      if (next.campaignId && campaignById(next.campaignId)?.gameId !== v) next.campaignId = undefined;
    }
    if (k === 'sagaId' && v && next.adventureId && adventureById(next.adventureId)?.sagaId !== v) next.adventureId = undefined;
    return next;
  });
  // el jugador no filtra por grupo ni master (y el jugador es él)
  const shown = (k: keyof StatsScope) => !fixed[k] && (isStaff.value || (k !== 'groupId' && k !== 'masterId'));

  // opciones de los filtros, acotadas por lo ya elegido
  const cs = campaigns.value.filter(c => (!scope.gameId || c.gameId === scope.gameId) && (!scope.groupId || c.groupId === scope.groupId));
  const sgs = sagas.value.filter(s => !scope.gameId || s.gameId === scope.gameId).sort(byName);
  const advs = adventures.value.filter(a => (!scope.gameId || a.gameId === scope.gameId) && (!scope.sagaId || a.sagaId === scope.sagaId)).sort(byName);
  const masterIds = [...new Set(campaigns.value.map(c => c.masterId).filter(Boolean))];
  const masters = players.value.filter(p => masterIds.includes(p.id) || p.isMaster).sort(byName);
  const years = yearsOf(sessions.value.filter(s => cs.some(c => c.id === s.campaignId)));
  const sel2 = (k: keyof StatsScope, label: string, all: string, opts: { id: string; name: string }[]) => shown(k) && (
    <select class="input" aria-label={label} value={scope[k] ?? ''} onChange={e => set(k, (e.currentTarget as HTMLSelectElement).value)}>
      <option value="">{all}</option>
      {opts.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  const anySel = Object.entries(sel).some(([k, v]) => v && !fixed[k as keyof StatsScope]);

  return (
    <>
      <div class="row wrap filters">
        {sel2('year', 'Periodo', 'Desde el principio', years.map(y => ({ id: y, name: y })))}
        {sel2('gameId', 'Juego', 'Todos los juegos', games.value)}
        {sgs.length > 0 && sel2('sagaId', 'Campaña', 'Todas las campañas', sgs)}
        {sel2('adventureId', 'Aventura', 'Todas las aventuras', advs)}
        {sel2('groupId', 'Grupo', 'Todos los grupos', groups.value)}
        {sel2('masterId', 'Master', 'Todos los masters', masters)}
        {sel2('campaignId', 'Partida', 'Todas las partidas', [...cs].sort(byName))}
        {sel2('playerId', 'Jugador', 'Todos los jugadores', [...players.value].sort(byName))}
        {anySel && <button class="btn btn-ghost" onClick={() => setSel({})}><Icon name="close" size={16} />Quitar filtros</button>}
      </div>
      <StatsView scope={scope} />
    </>
  );
}

function StatsView({ scope }: { scope: StatsScope }) {
  const { campaigns: cs, sessions: ss } = applyScope(scope, campaigns.value, sessions.value, adventures.value);
  if (!cs.length) {
    return <div class="panel"><Empty icon="stats" title={isEmptyScope(scope) ? 'Todavía no hay partidas' : 'Nada coincide con los filtros'}>
      {isEmptyScope(scope) ? 'Las estadísticas salen de las partidas y sus sesiones.' : 'Prueba a quitar algún filtro.'}</Empty></div>;
  }
  const now = today();
  const sum = summarize(ss, now);
  const one = cs.length === 1 && scope.campaignId ? cs[0]! : null;
  const cmap = new Map(campaigns.value.map(c => [c.id, c]));
  const allNums = numberSessions(sessions.value);
  const next = sum.upcoming.find(s => s.date >= now);
  const missing = sum.played - sum.withReal;

  return (
    <>
      <div class="stats-tiles">
        {one ? <Tile label="Partida" value={campaignStatusLabel(one.status)} sub={`${plural(one.members.length, 'jugador', 'jugadores')} · ${periodText(campaignPeriod(one, sum))}`} />
          : <Tile label="Partidas" value={cs.length} sub={CAMPAIGN_STATUS.map(st => [st, cs.filter(c => c.status === st.id).length] as const).filter(([, n]) => n).map(([st, n]) => `${n} ${st.label.toLowerCase()}`).join(' · ')} />}
        <Tile label="Sesiones jugadas" value={sum.played} sub={[sum.cancelled && plural(sum.cancelled, 'cancelada', 'canceladas'), sum.upcoming.length && plural(sum.upcoming.length, 'planificada', 'planificadas')].filter(Boolean).join(' · ') || ' '} />
        <Tile label="Horas jugadas" value={fmtHours(sum.withReal ? sum.real : null)} sub={sum.avgReal != null ? `media ${fmtDuration(sum.avgReal)} por sesión` : 'sin datos'} />
        <Tile label="Asistencia" value={fmtPct(sum.attendance)} sub={sum.convocations ? `${sum.presences} de ${sum.convocations} convocados` : 'sin datos'} />
        <Tile label="Periodicidad" value={sum.medInterval != null ? `${fmtNum(sum.medInterval, 0)} días` : '—'}
          sub={[one ? `prevista: ${frequencyLabel(one.frequencyDays).toLowerCase()}` : sum.medInterval != null ? 'mediana entre sesiones' : '', sum.maxInterval != null && `hueco máx. ${sum.maxInterval} días`].filter(Boolean).join(' · ') || ' '} />
        <Tile label="Última sesión" value={sum.last ? fmtDay(sum.last, now) : '—'} sub={[sum.last && fmtRelativeDay(sum.last, now), next && `próxima ${fmtDay(next.date, now)}`].filter(Boolean).join(' · ') || ' '} />
      </div>
      {missing > 0 && <p class="muted small" style={{ marginTop: '0' }}>{missing === 1 ? 'Una sesión jugada no tiene' : `${missing} sesiones jugadas no tienen`} horario de juego y no cuenta{missing === 1 ? '' : 'n'} en las horas.</p>}

      {one && <OneProgress c={one} />}

      <div class="stats-grid">
        <SessionsChart ss={ss} one={!!one} />
        <MonthsChart ss={ss} />
      </div>

      <div class="stats-grid">
        <AttendancePanel ss={ss} />
        <CharactersPanel scope={scope} cs={cs} ss={ss} />
      </div>

      {cs.length > 1 && <CampaignTable cs={cs} ss={ss} />}
      {!scope.gameId && <Breakdown title="Por juego" icon="games" rows={breakdown(cs, ss, c => c.gameId)} name={k => gameById(k)?.name ?? '(juego borrado)'} link={k => statsHref('juego', k)} />}
      {!scope.sagaId && !one && cs.some(c => adventureById(c.adventureId)?.sagaId) && <Breakdown title="Por campaña" icon="book" rows={breakdown(cs, ss, c => adventureById(c.adventureId)?.sagaId ?? '')} name={k => (k ? sagaById(k)?.name ?? '(campaña borrada)' : 'Aventuras independientes')} link={k => (k ? statsHref('campana', k) : undefined)} />}
      {!scope.adventureId && !one && <Breakdown title="Por aventura" icon="campaigns" rows={breakdown(cs, ss, c => c.adventureId)} name={k => adventureById(k)?.name ?? '(aventura borrada)'} link={k => statsHref('aventura', k)} />}
      {!scope.groupId && !one && <Breakdown title="Por grupo" icon="groups" rows={breakdown(cs, ss, c => c.groupId)} name={k => (k ? groupById(k)?.name ?? '(grupo borrado)' : 'Sin grupo')} link={k => (k && isStaff.value ? statsHref('grupo', k) : undefined)} />}
      {!one && <MastersTable cs={cs} ss={ss} />}
      <PlayersTable ss={ss} highlight={scope.playerId} />
      <PlayerGameTable ss={ss} cmap={cmap} />
      <SessionsTable ss={ss} one={!!one} nums={allNums} cmap={cmap} />
    </>
  );
}

function Tile({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return <div class="panel kpi"><small>{label}</small><b>{value}</b><span class="muted small">{sub}</span></div>;
}

/* ---------- avance de una partida ---------- */

function OneProgress({ c }: { c: WithId<Campaign> }) {
  const adv = adventureById(c.adventureId);
  const all = sessions.value.filter(s => s.campaignId === c.id);
  const ps = progressSeries(c, adv, all);
  const pr = ps.pr;
  return (
    <section class="panel stats-panel">
      <h2><Icon name="campaigns" />Avance de la aventura <span class="muted small">(toda la partida)</span></h2>
      {ps.target == null ? (
        <p class="muted">La aventura no tiene horas previstas. Ponlas en <a href={href('partidas', c.id, 'datos')}>los datos de la partida</a> para ver el avance.</p>
      ) : (
        <>
          <Legend items={[
            { key: 'j', label: 'Horas jugadas (acumuladas)', color: 'var(--c-gold)', kind: 'line' },
            ...(ps.estimate ? [{ key: 'e', label: 'Al ritmo actual', color: 'var(--c-muted)', kind: 'line' as const }] : []),
            { key: 'p', label: `Previstas (${fmtNum(ps.target)} h)`, kind: 'ref' as const },
          ]} />
          <ProgressChart points={ps.points} target={ps.target} estimate={ps.estimate} start={ps.start} end={ps.end}
            label={`Horas acumuladas de ${c.name}: ${fmtHours(pr.real)} de ${fmtNum(ps.target)} h previstas`} />
          <p class="muted small" style={{ margin: 'var(--sp-2) 0 0' }}>
            {fmtHours(pr.real)} de {fmtNum(ps.target)} h ({fmtPct(pr.pct)})
            {pr.done ? ' · horas previstas cumplidas' : <>
              {pr.estEnd && <> · al ritmo actual acaba el <b class="text">{fmtDate(pr.estEnd)}</b></>}
              {pr.plannedEnd && <> · con la periodicidad prevista, el {fmtDate(pr.plannedEnd)}</>}
            </>}
          </p>
        </>
      )}
    </section>
  );
}

/* ---------- gráficos ---------- */

function SessionsChart({ ss, one }: { ss: WithId<Session>[]; one: boolean }) {
  const pts = sessionSeries(ss, sessions.value);
  const items = pts.map(p => ({
    key: p.id,
    label: one ? `${p.num ?? ''}` : fmtDate(p.date, { day: 'numeric', month: 'numeric' }),
    value: (p.real ?? 0) / 60,
    tip: [p.real != null ? fmtDuration(p.real) : 'Sin horario', `Sesión ${p.num ?? ''} · ${fmtDate(p.date)}`,
      one ? p.title : campaignById(p.campaignId)?.name ?? '', `Asistencia ${p.present}/${p.convoked}`].filter(Boolean),
  }));
  return (
    <section class="panel">
      <h2><Icon name="campaigns" />Horas por sesión</h2>
      {items.length ? <ColumnChart items={items} yFmt={v => `${fmtNum(v)} h`} label={`Horas de cada una de las ${items.length} sesiones jugadas`} />
        : <p class="muted">Sin sesiones jugadas.</p>}
    </section>
  );
}

function MonthsChart({ ss }: { ss: Session[] }) {
  const months = byMonth(ss);
  const name = (k: string, long = false) => fmtDate(`${k}-15`, long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
  return (
    <section class="panel">
      <h2><Icon name="stats" />Horas por mes</h2>
      {months.length ? (
        <>
          <ColumnChart items={months.map(m => ({
            key: m.key, label: name(m.key), value: m.real / 60,
            tip: [fmtHours(m.real), name(m.key, true), plural(m.sessions, 'sesión', 'sesiones')],
          }))} yFmt={v => `${fmtNum(v)} h`} height={200} label="Horas jugadas cada mes, incluidos los meses sin sesiones" />
          <details class="chart-data">
            <summary>Ver los datos</summary>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>Mes</th><th class="num">Sesiones</th><th class="num">Horas</th></tr></thead>
                <tbody>{[...months].reverse().map(m => <tr key={m.key}><td>{name(m.key, true)}</td><td class="num">{m.sessions}</td><td class="num">{fmtHours(m.real)}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>
      ) : <p class="muted">Sin sesiones jugadas.</p>}
    </section>
  );
}

function AttendancePanel({ ss }: { ss: Session[] }) {
  const rows = byPlayer(ss).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0) || b.pres - a.pres || playerName(a.playerId).localeCompare(playerName(b.playerId), 'es'));
  return (
    <section class="panel">
      <h2><Icon name="players" />Asistencia por jugador</h2>
      <p class="muted small" style={{ marginTop: '0' }}>Sesiones a las que vino, sobre las que estaba convocado.</p>
      {rows.length ? <MeterList rows={rows.map(e => ({
        key: e.playerId, label: <MaybeLink to={isStaff.value ? href('jugadores', e.playerId) : null}>{playerName(e.playerId)}</MaybeLink>, value: e.pct,
        text: `${fmtPct(e.pct)} · ${e.pres}/${e.conv}`, title: `${fmtHours(e.real)} jugadas`,
      }))} /> : <p class="muted">Sin sesiones jugadas.</p>}
    </section>
  );
}

/** Fichas por estado de los juegos que entran en el ámbito (con jugador: las suyas; con partida o grupo: las de sus jugadores). */
function CharactersPanel({ scope, cs, ss }: { scope: StatsScope; cs: WithId<Campaign>[]; ss: Session[] }) {
  const gameIds = new Set(cs.map(c => c.gameId));
  const narrow = scope.campaignId || scope.groupId || scope.masterId || scope.adventureId;
  const used = new Set<string>();
  if (narrow) {
    for (const c of cs) for (const m of c.members) if (m.characterId) used.add(m.characterId);
    for (const s of ss) for (const a of Object.values(s.attendance ?? {})) if (a.characterId) used.add(a.characterId);
  }
  const chars = characters.value.filter(ch => gameIds.has(ch.gameId)
    && (!scope.playerId || ch.playerId === scope.playerId) && (!narrow || used.has(ch.id)));
  const rows = charactersByStatus(chars, ch => ch.gameId);
  const total = charactersByStatus(chars, () => 'total')[0];
  return (
    <section class="panel">
      <h2><Icon name="sheets" />Fichas por estado</h2>
      {!rows.length ? <p class="muted">No hay fichas.</p> : (
        <>
          <Legend items={STATUS.map(s => ({ key: s.id, label: `${s.label}s`, color: STATUS_COLOR[s.id] }))} />
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Juego</th><th class="cell-meter" /><th class="num">Activas</th><th class="num">Muertas</th><th class="num">Retiradas</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key}>
                    <td>{gameById(r.key)?.name ?? '(juego borrado)'}</td>
                    <td class="cell-meter"><SegBar label={`Fichas de ${gameById(r.key)?.name ?? ''}`} parts={STATUS.map(s => ({ key: s.id, value: r[s.id], color: STATUS_COLOR[s.id], label: s.label }))} /></td>
                    <td class="num">{r.active}</td><td class="num">{r.dead}</td><td class="num">{r.retired}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && total && <tfoot><tr><td>Total</td><td /><td class="num">{total.active}</td><td class="num">{total.dead}</td><td class="num">{total.retired}</td></tr></tfoot>}
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- tablas ---------- */

function CampaignTable({ cs, ss }: { cs: WithId<Campaign>[]; ss: Session[] }) {
  const rows = cs.map(c => ({ c, s: summarize(ss.filter(x => x.campaignId === c.id)), pr: progress(c, adventureById(c.adventureId), sessions.value.filter(x => x.campaignId === c.id)) }))
    .sort((a, b) => (b.s.last || '').localeCompare(a.s.last || '') || a.c.name.localeCompare(b.c.name, 'es'));
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name="campaigns" />Por partida</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Partida</th><th>Estado</th><th class="num">Sesiones</th><th class="num">Horas</th><th class="num">Asistencia</th><th class="num hide-sm">Cada</th><th class="hide-sm">Última</th><th title="Horas jugadas de toda la partida frente a las previstas de su aventura">Avance</th></tr></thead>
          <tbody>
            {rows.map(({ c, s, pr }) => (
              <tr key={c.id}>
                <td><a href={statsHref('partida', c.id)}><b>{c.name}</b></a></td>
                <td>{campaignStatusLabel(c.status)}</td>
                <td class="num">{s.played}</td>
                <td class="num">{fmtHours(s.withReal ? s.real : null)}</td>
                <td class="num">{fmtPct(s.attendance)}</td>
                <td class="num hide-sm">{s.medInterval != null ? `${fmtNum(s.medInterval, 0)} d` : '—'}</td>
                <td class="hide-sm nowrap">{s.last ? fmtDay(s.last) : '—'}</td>
                <td class="cell-meter">{pr.target != null ? <><span class="meter"><i style={{ width: `${Math.min(1, pr.pct ?? 0) * 100}%` }} /></span><span class="small muted">{fmtPct(pr.pct)} de {fmtHours(pr.target)}</span></> : <span class="muted small">sin horas previstas</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Breakdown({ title, icon, rows, name, link }: {
  title: string; icon: 'games' | 'campaigns' | 'groups' | 'book'; rows: ReturnType<typeof breakdown>; name: (k: string) => string; link: (k: string) => string | undefined;
}) {
  if (rows.length < 2) return null;
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name={icon} />{title}</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th /><th class="num">Partidas</th><th class="num">Sesiones</th><th class="num">Horas</th><th class="num hide-sm">Media</th><th class="num">Asistencia</th><th class="hide-sm">Última</th></tr></thead>
          <tbody>
            {rows.map(r => {
              const l = link(r.key);
              return (
                <tr key={r.key}>
                  <td>{l ? <a href={l}><b>{name(r.key)}</b></a> : <b>{name(r.key)}</b>}</td>
                  <td class="num">{r.campaigns}{r.active ? <span class="muted small"> ({r.active} activa{r.active === 1 ? '' : 's'})</span> : ''}</td>
                  <td class="num">{r.sum.played}</td>
                  <td class="num">{fmtHours(r.sum.withReal ? r.sum.real : null)}</td>
                  <td class="num hide-sm">{r.sum.avgReal != null ? fmtDuration(r.sum.avgReal) : '—'}</td>
                  <td class="num">{fmtPct(r.sum.attendance)}</td>
                  <td class="hide-sm nowrap">{r.sum.last ? fmtDay(r.sum.last) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MastersTable({ cs, ss }: { cs: WithId<Campaign>[]; ss: Session[] }) {
  const rows = masterRanking(cs, ss.filter(s => s.status === 'played'));
  if (!rows.length) return null;
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name="players" />Masters</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>#</th><th>Master</th><th class="num">Partidas</th><th class="num">Terminadas</th><th class="num">Sesiones</th><th class="num">Horas dirigidas</th><th class="num hide-sm">Jugadores</th><th class="hide-sm">Última</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.masterId}>
                <td class="muted">{i + 1}</td>
                <td><MaybeLink to={isStaff.value ? statsHref('master', r.masterId) : null}><b>{playerName(r.masterId)}</b></MaybeLink></td>
                <td class="num">{r.campaigns}{r.active ? <span class="muted small"> ({r.active} activa{r.active === 1 ? '' : 's'})</span> : ''}</td>
                <td class="num">{r.finished}</td>
                <td class="num">{r.played}</td>
                <td class="num">{fmtHours(r.real)}</td>
                <td class="num hide-sm">{r.players}</td>
                <td class="hide-sm nowrap">{r.last ? fmtDay(r.last) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PlayersTable({ ss, highlight }: { ss: Session[]; highlight?: string }) {
  const rows = byPlayer(ss).sort((a, b) => b.real - a.real || b.pres - a.pres);
  if (!rows.length) return null;
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name="players" />Por jugador</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Jugador</th><th class="num">Convocado</th><th class="num">Vino</th><th class="num">Faltas</th><th class="num">Asistencia</th><th class="num">Horas jugadas</th><th class="hide-sm">Última</th></tr></thead>
          <tbody>
            {rows.map(e => (
              <tr key={e.playerId} class={e.playerId === highlight ? 'row-on' : ''}>
                <td><MaybeLink to={isStaff.value ? statsHref('jugador', e.playerId) : null}><b>{playerName(e.playerId)}</b></MaybeLink></td>
                <td class="num">{e.conv}</td><td class="num">{e.pres}</td><td class="num">{e.conv - e.pres}</td>
                <td class="num">{fmtPct(e.pct)}</td><td class="num">{fmtHours(e.real)}</td>
                <td class="hide-sm nowrap">{e.last ? fmtDay(e.last) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PlayerGameTable({ ss, cmap }: { ss: Session[]; cmap: Map<string, WithId<Campaign>> }) {
  const { games: gs, rows } = hoursByPlayerAndGame(ss, id => cmap.get(id)?.gameId);
  if (gs.length < 2 || !rows.length) return null;
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name="games" />Horas por jugador y juego</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Jugador</th>{gs.map(g => <th key={g} class="num">{gameById(g)?.shortName || gameById(g)?.name || '—'}</th>)}<th class="num">Total</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.playerId}>
                <td>{playerName(r.playerId)}</td>
                {gs.map(g => <td key={g} class={`num ${r.byGame[g] ? '' : 'muted'}`}>{r.byGame[g] ? fmtHours(r.byGame[g]) : '—'}</td>)}
                <td class="num"><b>{fmtHours(r.total)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const PAGE = 25;

function SessionsTable({ ss, one, nums, cmap }: { ss: WithId<Session>[]; one: boolean; nums: Map<string, number>; cmap: Map<string, WithId<Campaign>> }) {
  const [all, setAll] = useState(false);
  const list = [...ss].sort(bySessionDate).reverse();
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, PAGE);
  return (
    <section class="panel stats-panel table-panel">
      <h2><Icon name="campaigns" />Sesiones <span class="muted small">({list.length})</span></h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Fecha</th>{!one && <th>Partida</th>}<th>Nº</th><th>Sesión</th><th class="num">Horas</th><th class="hide-sm">Vinieron</th></tr></thead>
          <tbody>
            {shown.map(s => {
              const r = realMin(s), pres = attendanceList(s).filter(a => a.present).map(a => playerName(a.playerId));
              return (
                <tr key={s.id} class={`st-${s.status}`}>
                  <td class="nowrap">{fmtDay(s.date)}</td>
                  {!one && <td><a href={href('partidas', s.campaignId)}>{cmap.get(s.campaignId)?.name ?? '—'}</a></td>}
                  <td class="muted">{nums.get(s.id) ?? '—'}</td>
                  <td>{s.title || <span class="muted">{s.status === 'played' ? 'Sin título' : ''}</span>}{s.status !== 'played' && <> <Chip tone={s.status === 'cancelled' ? 'danger' : undefined}>{sessionStatusLabel(s.status)}</Chip></>}</td>
                  <td class="num">{s.status === 'played' ? fmtDuration(r) : '—'}</td>
                  <td class="hide-sm small">{pres.join(', ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > PAGE && <button class="btn btn-ghost" style={{ marginTop: 'var(--sp-3)' }} onClick={() => setAll(a => !a)}>{all ? 'Ver menos' : `Ver las ${list.length}`}</button>}
    </section>
  );
}

/** «del 15 nov 2026 al 29 nov 2026», «desde el 15 nov 2026» o «sin sesiones jugadas». */
export function periodText(p: { start: string | null; end: string | null }): string {
  if (!p.start) return 'sin sesiones jugadas';
  return p.end ? `del ${fmtDate(p.start)} al ${fmtDate(p.end)}` : `desde el ${fmtDate(p.start)}`;
}
