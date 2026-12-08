/* Aventuras (solo admin y master, D64): campañas y aventuras independientes, con filtros.
 * Una campaña se abre en su pantalla (#/aventuras/campana/<id>) y una aventura en la suya
 * (#/aventuras/aventura/<id>, D71). Con «/juego» al final, se han abierto desde la pestaña de su juego. */
import { useState } from 'preact/hooks';
import type { Adventure, WithId } from '@/domain/types';
import { newSaga, sagaOrder } from '@/domain/sagas';
import { fmtHours, fmtNum, plural } from '@/domain/time';
import { matches } from '@/domain/text';
import { adventures, campaigns, db, gameById, games, isStaff, loaded, sagas } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { Toggle } from '@/ui/form';
import { done } from '@/ui/feedback';
import { AdventurePage, adventureHref, adventureStats, createAdventure } from './AdventurePage';
import { SagaPage } from './SagaPage';

export function AdventuresSection() {
  const r = route.value;
  if (!isStaff.value) return <div class="panel"><Empty icon="lock" title="Solo para admin y masters" /></div>;
  if (r.id === 'campana' && r.rest[0]) return <SagaPage key={r.rest[0]} id={r.rest[0]} fromGame={r.rest[1] === 'juego'} />;
  if (r.id === 'aventura' && r.rest[0]) return <AdventurePage key={r.rest[0]} id={r.rest[0]} fromGame={r.rest[1] === 'juego'} />;
  return (
    <>
      <PageHeader title="Aventuras" sub="Cada aventura se juega en partidas (un grupo jugando esa aventura). Puede ser independiente o formar parte de una campaña, con arcos narrativos o sin ellos." />
      <AdventureList />
    </>
  );
}

type Kind = '' | 'sagas' | 'single';

/** Campañas y aventuras independientes. Con `gameId`, solo las de ese juego (pestaña del juego). */
export function AdventureList({ gameId }: { gameId?: string }) {
  const [q, setQ] = useState('');
  const [fGame, setGame] = useState('');
  const [kind, setKind] = useState<Kind>('');
  const [creating, setCreating] = useState(false);
  if (!loaded.value.adventures || !loaded.value.sagas || !loaded.value.games) return <Loading />;
  const gid = gameId ?? fGame;
  const sagaList = sagas.value.filter(s => (!gid || s.gameId === gid)
    && (!q || matches(`${s.name} ${adventures.value.filter(a => a.sagaId === s.id).map(a => a.name).join(' ')}`, q)));
  const singles = adventures.value.filter(a => !a.sagaId && (!gid || a.gameId === gid) && (!q || matches(`${a.name} ${a.source}`, q)));
  const showSagas = kind !== 'single', showSingles = kind !== 'sagas';
  const firstGame = gid || games.value.find(g => g.active)?.id || games.value[0]?.id || '';
  const game = gameById(firstGame);

  return (
    <>
      <div class="row wrap filters">
        <input class="input filter-search" type="search" placeholder="Buscar campaña o aventura" aria-label="Buscar aventuras" value={q}
          onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
        {!gameId && (
          <select class="input" aria-label="Juego" value={fGame} onChange={e => setGame((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Todos los juegos</option>
            {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        <select class="input" aria-label="Tipo" value={kind} onChange={e => setKind((e.currentTarget as HTMLSelectElement).value as Kind)}>
          <option value="">Campañas y aventuras</option>
          <option value="sagas">Solo campañas</option>
          <option value="single">Solo aventuras independientes</option>
        </select>
        <span class="grow" />
        <button class="btn" disabled={!game} onClick={() => setCreating(true)}><Icon name="book" />Nueva campaña</button>
        <button class="btn btn-primary" disabled={!game} onClick={() => game && void createAdventure(game.id, undefined, !!gameId)}><Icon name="plus" />Nueva aventura</button>
      </div>

      {showSagas && (
        <section style={{ marginBottom: 'var(--sp-5)' }}>
          <h2 class="section-title"><Icon name="book" />Campañas</h2>
          {sagaList.length === 0 ? (
            <div class="panel"><p class="muted" style={{ margin: '0' }}>{q ? 'Ninguna campaña coincide.' : 'Todavía no hay campañas. Una campaña agrupa aventuras que comparten universo, personajes o una gran línea argumental.'}</p></div>
          ) : (
            <div class="cards cards-wide">
              {sagaList.map(s => {
                const g = gameById(s.gameId);
                const advs = sagaOrder(s, adventures.value);
                const used = new Set(campaigns.value.filter(c => advs.some(a => a.id === c.adventureId)).map(c => c.groupId || ''));
                return (
                  <a key={s.id} class="card" href={href('aventuras', 'campana', s.id, gameId ? 'juego' : undefined)}>
                    <span class="card-bar" style={{ background: g?.color }} />
                    <div class="row wrap">
                      {!gameId && g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
                      <Chip>Campaña</Chip>
                      {s.hasArcs && <Chip tone="muted">{plural(s.arcs.length, 'arco', 'arcos')}</Chip>}
                      {s.plannedHours != null && <Chip tone="muted">{fmtNum(s.plannedHours)} h previstas</Chip>}
                    </div>
                    <h3>{s.name}</h3>
                    <div class="muted small">
                      {[plural(advs.length, 'aventura', 'aventuras'), used.size ? plural(used.size, 'grupo la juega', 'grupos la juegan') : 'sin partidas', s.source].filter(Boolean).join(' · ')}
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showSingles && (
        <section>
          <h2 class="section-title"><Icon name="campaigns" />Aventuras independientes</h2>
          {singles.length === 0 ? (
            <div class="panel"><Empty icon="campaigns" title={q ? 'Ninguna aventura coincide' : 'No hay aventuras independientes'}>
              {!q && 'Crea una con «Nueva aventura» (también se pueden crear al empezar una partida).'}</Empty></div>
          ) : (
            <div class="cards">{singles.map(a => <AdventureCard key={a.id} a={a} showGame={!gameId} fromGame={!!gameId} />)}</div>
          )}
        </section>
      )}

      {creating && <NewSagaDialog gameId={firstGame} chooseGame={!gameId} fromGame={!!gameId} onClose={() => setCreating(false)} />}
    </>
  );
}

export function AdventureCard({ a, showGame, fromGame }: { a: WithId<Adventure>; showGame?: boolean; fromGame?: boolean }) {
  const g = gameById(a.gameId);
  const { cs, sum } = adventureStats(a.id);
  return (
    <a class="card" href={adventureHref(a.id, fromGame)}>
      <span class="card-bar" style={{ background: g?.color }} />
      <div class="row wrap">
        {showGame && g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
        {a.plannedHours != null && <Chip tone="muted">{fmtNum(a.plannedHours)} h previstas</Chip>}
      </div>
      <h3>{a.name}</h3>
      <div class="muted small">
        {cs.length ? [plural(cs.length, 'partida', 'partidas'), plural(sum.played, 'sesión', 'sesiones'), sum.withReal ? `${fmtHours(sum.real)} jugadas` : ''].filter(Boolean).join(' · ') : 'Sin partidas'}
        {a.source ? ` · ${a.source}` : ''}
      </div>
    </a>
  );
}

/** Crear una campaña (nombre, juego y si tiene arcos); después se completa en su página. */
function NewSagaDialog({ gameId, chooseGame, fromGame, onClose }: { gameId: string; chooseGame: boolean; fromGame: boolean; onClose: () => void }) {
  const [gid, setGid] = useState(gameId);
  const [name, setName] = useState('');
  const [arcs, setArcs] = useState(true);
  const create = async (e: Event) => {
    e.preventDefault();
    if (!name.trim() || !gid) return;
    const id = db().repos.sagas.newId();
    if (await done(() => db().repos.sagas.create(newSaga(gid, name, arcs), id), 'Campaña creada')) {
      onClose();
      navigate('aventuras', 'campana', id, fromGame ? 'juego' : undefined);
    }
  };
  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="ns-title">
        <ModalClose onClick={onClose} />
        <form class="stack" onSubmit={create}>
          <h2 id="ns-title">Nueva campaña</h2>
          <label class="field-main">
            <span class="field-label">Nombre</span>
            <input class="input" value={name} required autoFocus placeholder="p. ej. La gran campaña de los jueves"
              onInput={e => setName((e.currentTarget as HTMLInputElement).value)} />
          </label>
          {chooseGame && (
            <label class="field-main">
              <span class="field-label">Juego</span>
              <select class="input" value={gid} onChange={e => setGid((e.currentTarget as HTMLSelectElement).value)}>
                {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          )}
          <Toggle checked={arcs} onChange={setArcs} label="Con arcos narrativos (las aventuras se agrupan en arcos)" />
          <p class="muted small" style={{ margin: '0' }}>Las aventuras, los arcos y las horas estimadas se añaden después, en la página de la campaña.</p>
          <div class="row end">
            <button type="button" class="btn" onClick={onClose}>Cancelar</button>
            <button class="btn btn-primary" disabled={!name.trim() || !gid}>Crear campaña</button>
          </div>
        </form>
      </div>
    </div>
  );
}
