/* Partidas: lista con filtros, tarjeta de cada partida y alta de partidas nuevas. */
import { useState } from 'preact/hooks';
import type { Campaign, CampaignMember, CampaignStatus, WithId } from '@/domain/types';
import { CAMPAIGN_STATUS, campaignStatusLabel, isOngoing, lastAndNext, newAdventure, newCampaign, progress, sortCampaigns, suggestCharacter } from '@/domain/campaigns';
import { adventurePath, sagaOrder } from '@/domain/sagas';
import { fmtDay, fmtHours, fmtNum, fmtPct, fmtRelativeDay, parseNumber, plural } from '@/domain/time';
import { characterLabel } from '@/domain/characters';
import { byName, matches } from '@/domain/text';
import {
  adventureById, adventures, campaigns, characterById, characters, db, gameById, games, groupById, groups, isStaff, loaded, playerName, players, sagaById, sagas, sessionsOf,
} from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { BatchOp } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { done } from '@/ui/feedback';
import { CampaignPage } from './CampaignPage';
import { defaultMaster, masterOptions } from './masters';

export function CampaignsSection() {
  const id = route.value.id;
  if (id) return <CampaignPage id={id} />;
  return (
    <>
      <PageHeader title="Partidas" sub="Una partida es una aventura jugada por un grupo, con su master, sus jugadores y sus sesiones." />
      <CampaignList />
    </>
  );
}

const ready = () => loaded.value.campaigns && loaded.value.sessions && loaded.value.games && loaded.value.adventures;

/** Lista de partidas con filtros. Con `gameId` o `groupId`, solo las de ese juego o grupo. */
export function CampaignList({ gameId, groupId }: { gameId?: string; groupId?: string }) {
  const [q, setQ] = useState('');
  const [fGame, setGame] = useState('');
  const [fGroup, setGroup] = useState('');
  const [fStatus, setStatus] = useState<'' | CampaignStatus>('');
  const [creating, setCreating] = useState(false);
  if (!ready()) return <Loading />;
  const staff = isStaff.value;
  const gid = gameId ?? fGame, kid = groupId ?? fGroup;
  const all = campaignsSorted();
  const list = all.filter(c =>
    (!gid || c.gameId === gid) && (!kid || c.groupId === kid) && (!fStatus || c.status === fStatus)
    && (!q || matches(`${c.name} ${adventureById(c.adventureId)?.name ?? ''} ${sagaById(adventureById(c.adventureId)?.sagaId ?? '')?.name ?? ''} ${playerName(c.masterId)}`, q)));

  return (
    <>
      <div class="row wrap filters">
        <input class="input filter-search" type="search" placeholder="Buscar partida, aventura, campaña o master" aria-label="Buscar partidas" value={q}
          onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
        {!gameId && (
          <select class="input" aria-label="Juego" value={fGame} onChange={e => setGame((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Todos los juegos</option>
            {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        {!groupId && (
          <select class="input" aria-label="Grupo" value={fGroup} onChange={e => setGroup((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Todos los grupos</option>
            {groups.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        <select class="input" aria-label="Estado" value={fStatus} onChange={e => setStatus((e.currentTarget as HTMLSelectElement).value as CampaignStatus)}>
          <option value="">Todos los estados</option>
          {CAMPAIGN_STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span class="grow" />
        {staff && <button class="btn btn-primary" disabled={!games.value.length} onClick={() => setCreating(true)}><Icon name="plus" />Nueva partida</button>}
      </div>
      {list.length === 0 ? (
        <div class="panel">
          <Empty icon="campaigns" title={all.length ? 'Ninguna partida coincide' : 'Todavía no hay partidas'}>
            {staff && !all.length && (games.value.length ? 'Crea la primera con «Nueva partida».' : 'Primero crea un juego.')}
          </Empty>
        </div>
      ) : (
        <>
          {list.some(isOngoing) && (
            <section class="stack">
              <h2 class="section-title"><Icon name="campaigns" />En curso <span class="muted small">· {list.filter(isOngoing).length}</span></h2>
              <div class="cards cards-wide">{list.filter(isOngoing).map(c => <CampaignCard key={c.id} c={c} />)}</div>
            </section>
          )}
          {list.some(c => !isOngoing(c)) && (
            <section class="stack">
              <h2 class="section-title"><Icon name="check" />Terminadas <span class="muted small">· {list.filter(c => !isOngoing(c)).length}</span></h2>
              <div class="cards cards-wide">{list.filter(c => !isOngoing(c)).map(c => <CampaignCard key={c.id} c={c} />)}</div>
            </section>
          )}
        </>
      )}
      {creating && <NewCampaignDialog gameId={gid} groupId={kid} onClose={() => setCreating(false)} />}
    </>
  );
}

/** Todas las partidas en orden (activas primero; dentro, la jugada más recientemente). */
export const campaignsSorted = () => sortCampaigns(campaigns.value, c => lastAndNext(sessionsOf(c.id)).last);

export function CampaignCard({ c }: { c: WithId<Campaign> }) {
  const g = gameById(c.gameId);
  const adv = adventureById(c.adventureId);
  const { saga } = adventurePath(adv, sagaById);
  const group = groupById(c.groupId);
  const ss = sessionsOf(c.id);
  const { last, next } = lastAndNext(ss);
  const pr = progress(c, adv, ss);
  // el jugador no lee las fichas de los demás: el aviso es solo para admin y master
  const noSheet = isStaff.value ? c.members.filter(m => !m.characterId || !characterById(m.characterId)).length : 0;
  const played = pr.sum.played;
  const tone = CAMPAIGN_STATUS.find(s => s.id === c.status)?.tone;
  return (
    <a class={`card ${c.status === 'paused' ? 'card-paused' : ''}`} href={href('partidas', c.id)} style={{ opacity: c.status === 'finished' ? 0.75 : 1 }}>
      <span class="card-bar" style={{ background: g?.color }} />
      <div class="row wrap">
        {g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
        <Chip tone={tone}>{campaignStatusLabel(c.status)}</Chip>
      </div>
      <h3>{c.name}</h3>
      {saga && <div class="small gold"><Icon name="book" size={14} /> {saga.name}</div>}
      <div class="muted small">
        {[adv && adv.name !== c.name ? adv.name : '', group?.name, `master ${playerName(c.masterId)}`, plural(c.members.length, 'jugador', 'jugadores')].filter(Boolean).join(' · ')}
        {noSheet > 0 && c.status !== 'finished' && <span class="gold"> · {noSheet} sin ficha</span>}
      </div>
      {pr.target != null && (
        <div class="card-prog">
          <div class="prog"><i style={{ width: `${Math.min(1, pr.pct ?? 0) * 100}%` }} /></div>
          <span class="muted small">{fmtHours(pr.real)} de {fmtHours(pr.target)} · {fmtPct(pr.pct)}</span>
        </div>
      )}
      <div class="small card-foot">
        <span>{plural(played, 'sesión', 'sesiones')}{pr.sum.withReal ? ` · ${fmtHours(pr.sum.real)}` : ''}</span>
        {next ? <span class="gold">Próxima: {fmtDay(next.date)}{next.actualStart ? ` · ${next.actualStart}` : ''}</span>
          : last ? <span class="muted">Última: {fmtRelativeDay(last)}</span> : <span class="muted">Sin sesiones</span>}
      </div>
    </a>
  );
}

/* ---------- partida nueva ---------- */

const NEW_ADV = '__new__';

/** Opciones de aventura de un juego: las independientes y, aparte, las de cada campaña en su orden (con su arco). */
export function AdventureOptions({ gameId }: { gameId: string }) {
  const singles = adventures.value.filter(a => a.gameId === gameId && !a.sagaId);
  const gs = sagas.value.filter(s => s.gameId === gameId);
  return (
    <>
      {singles.length > 0 && <optgroup label="Aventuras independientes">{singles.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>}
      {gs.map(s => {
        const list = sagaOrder(s, adventures.value);
        return list.length > 0 && (
          <optgroup key={s.id} label={`Campaña: ${s.name}`}>
            {list.map(a => {
              const arc = s.hasArcs ? s.arcs.find(x => x.id === a.arcId) : undefined;
              return <option key={a.id} value={a.id}>{arc ? `${arc.name} › ${a.name}` : a.name}</option>;
            })}
          </optgroup>
        );
      })}
    </>
  );
}

export function NewCampaignDialog({ gameId, groupId, adventureId, onClose }: { gameId: string; groupId: string; adventureId?: string; onClose: () => void }) {
  const firstGame = gameId || games.value.find(g => g.active)?.id || games.value[0]?.id || '';
  const [gid, setGid] = useState(firstGame);
  const preset = adventureId ? adventureById(adventureId) : null;
  const [name, setName] = useState(preset?.name ?? '');
  const gameAdvs = adventures.value.filter(a => a.gameId === gid);
  const [advId, setAdvId] = useState(adventureId ?? gameAdvs[0]?.id ?? NEW_ADV);
  const [advName, setAdvName] = useState('');
  const [advHours, setAdvHours] = useState('');
  const [masterId, setMasterId] = useState(defaultMaster);
  const firstGroup = groupId || groups.value.find(g => g.active)?.id || '';
  const [kid, setKid] = useState(firstGroup);
  const groupMembers = (id: string) => (groupById(id)?.playerIds ?? []).filter(p => players.value.some(x => x.id === p && x.active));
  const [picked, setPicked] = useState<string[]>(() => groupMembers(firstGroup).filter(p => p !== masterId));
  const [extra, setExtra] = useState<string[]>([]);

  const changeGame = (id: string) => {
    setGid(id);
    setAdvId(adventures.value.find(a => a.gameId === id)?.id ?? NEW_ADV);
  };
  const changeGroup = (id: string) => {
    setKid(id);
    setPicked(groupMembers(id).filter(p => p !== masterId));
    setExtra([]);
  };
  const changeMaster = (id: string) => {
    setMasterId(id);
    setPicked(p => p.filter(x => x !== id));
  };
  const toggle = (pid: string, on: boolean) => setPicked(p => (on ? [...p, pid] : p.filter(x => x !== pid)));
  const inGroup = groupMembers(kid);
  const shownPlayers = [...inGroup, ...extra.filter(p => !inGroup.includes(p))];
  const others = players.value.filter(p => p.active && !shownPlayers.includes(p.id)).sort(byName);
  const newAdv = advId === NEW_ADV;
  const chosenAdv = newAdv ? null : adventureById(advId);
  const sheetOf = (pid: string) => suggestCharacter(pid, gid, characters.value);
  const withoutSheet = picked.filter(pid => !sheetOf(pid));
  const valid = !!gid && !!name.trim() && !!masterId && (!newAdv || !!(advName.trim() || name.trim()));

  const create = async (e: Event) => {
    e.preventDefault();
    if (!valid) return;
    const r = db().repos;
    const ops: BatchOp[] = [];
    let adventureId = advId;
    if (newAdv) {
      adventureId = r.adventures.newId();
      ops.push({ op: 'set', col: 'adventures', id: adventureId, data: newAdventure(gid, advName.trim() || name.trim(), parseNumber(advHours)) });
    }
    const members: CampaignMember[] = picked.map(pid => {
      const ch = sheetOf(pid);
      return ch ? { playerId: pid, characterId: ch } : { playerId: pid };
    }).sort((a, b) => playerName(a.playerId).localeCompare(playerName(b.playerId), 'es'));
    const id = r.campaigns.newId();
    ops.push({ op: 'set', col: 'campaigns', id, data: newCampaign({ name, gameId: gid, adventureId, groupId: kid, masterId, members }) });
    if (await done(() => db().batch(ops), 'Partida creada')) { onClose(); navigate('partidas', id); }
  };

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="ncp-title">
        <ModalClose onClick={onClose} />
        <form class="stack" onSubmit={create}>
          <h2 id="ncp-title">Nueva partida</h2>
          <div class="form">
            <label class="field-main field-wide">
              <span class="field-label">Nombre de la partida</span>
              <input class="input" value={name} required autoFocus placeholder="p. ej. La Cripta Hundida (jueves)"
                onInput={e => setName((e.currentTarget as HTMLInputElement).value)} />
            </label>
            <label class="field-main">
              <span class="field-label">Juego</span>
              <select class="input" value={gid} onChange={e => changeGame((e.currentTarget as HTMLSelectElement).value)}>
                {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label class="field-main">
              <span class="field-label">Aventura</span>
              <select class="input" value={advId} onChange={e => {
                const v = (e.currentTarget as HTMLSelectElement).value;
                // el nombre de la partida sigue al de la aventura mientras no se haya escrito otro
                const prev = adventureById(advId)?.name ?? '';
                if (v !== NEW_ADV && (!name.trim() || name === prev)) setName(adventureById(v)?.name ?? name);
                setAdvId(v);
              }}>
                <AdventureOptions gameId={gid} />
                <option value={NEW_ADV}>+ Nueva aventura independiente…</option>
              </select>
            </label>
            {newAdv && (
              <div class="field-wide subform">
                <div class="form">
                  <label class="field-main">
                    <span class="field-label">Nombre de la aventura</span>
                    <input class="input" value={advName} placeholder={name.trim() || 'Como la partida'} onInput={e => setAdvName((e.currentTarget as HTMLInputElement).value)} />
                  </label>
                  <label class="field-main">
                    <span class="field-label">Horas previstas</span>
                    <input class="input" inputMode="decimal" value={advHours} placeholder="p. ej. 40" onInput={e => setAdvHours((e.currentTarget as HTMLInputElement).value)} />
                  </label>
                </div>
              </div>
            )}
            {chosenAdv && (
              <p class="field-wide muted small" style={{ margin: '0' }}>
                {chosenAdv.plannedHours ? `Aventura prevista para ${fmtNum(chosenAdv.plannedHours)} h de juego.` : 'La aventura no tiene horas previstas: se pueden poner después, en los datos de la partida.'}
              </p>
            )}
            <label class="field-main">
              <span class="field-label">Grupo</span>
              <select class="input" value={kid} onChange={e => changeGroup((e.currentTarget as HTMLSelectElement).value)}>
                <option value="">Sin grupo</option>
                {groups.value.filter(g => g.active || g.id === kid).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label class="field-main">
              <span class="field-label">Master</span>
              <select class="input" value={masterId} required onChange={e => changeMaster((e.currentTarget as HTMLSelectElement).value)}>
                <option value="">{masterOptions().length ? 'Elige quién dirige…' : 'No hay jugadores marcados como master'}</option>
                {masterOptions(masterId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {!masterOptions().length && <span class="field-hint">Márcalo en <a href={href('jugadores')}>Jugadores</a> («Es master»).</span>}
            </label>
          </div>

          <fieldset class="subform">
            <legend class="field-label">Jugadores ({picked.length})</legend>
            {shownPlayers.length === 0 && <p class="muted small">{kid ? 'El grupo no tiene jugadores activos.' : 'Añade jugadores abajo.'}</p>}
            <div class="check-grid">
              {shownPlayers.filter(p => p !== masterId).map(pid => {
                const ch = sheetOf(pid) ? characterById(sheetOf(pid)!) : null;
                return (
                  <label key={pid} class="check-row">
                    <input type="checkbox" checked={picked.includes(pid)} onChange={e => toggle(pid, (e.currentTarget as HTMLInputElement).checked)} />
                    <span>
                      {playerName(pid)}{!inGroup.includes(pid) && <span class="muted small"> · de fuera</span>}
                      <span class={`small ${ch ? 'muted' : 'gold'}`}> · {ch ? characterLabel(ch) : 'sin ficha'}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <select class="input input-sm" style={{ marginTop: 'var(--sp-3)', maxWidth: '320px' }} value="" disabled={!others.length}
              onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) { setExtra(x => [...x, v]); toggle(v, true); } }}>
              <option value="">{others.length ? 'Añadir un jugador de otro grupo…' : 'No hay más jugadores'}</option>
              {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {withoutSheet.length > 0 ? (
              <p class="notice small" style={{ margin: 'var(--sp-3) 0 0' }} role="status">
                {withoutSheet.length === 1 ? `${playerName(withoutSheet[0]!)} no tiene` : `${withoutSheet.map(playerName).join(', ')} no tienen`} ficha activa de este juego.
                Se puede crear o asignar después, en «Jugadores y fichas».
              </p>
            ) : (
              <p class="muted small" style={{ marginTop: 'var(--sp-2)' }}>A cada jugador se le asigna su ficha activa de este juego.</p>
            )}
          </fieldset>

          <div class="row end">
            <button type="button" class="btn" onClick={onClose}>Cancelar</button>
            <button class="btn btn-primary" disabled={!valid}>Crear partida</button>
          </div>
        </form>
      </div>
    </div>
  );
}
