/* Fichas: lista (todas o las de un juego) y alta de fichas nuevas. */
import { useState } from 'preact/hooks';
import type { Character, CharacterStatus, Game, WithId } from '@/domain/types';
import { STATUS, characterLabel, newCharacter, statusLabel } from '@/domain/characters';
import { matches } from '@/domain/text';
import { characters, db, gameById, games, isStaff, loaded, playerName, players } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Chip, Empty, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { run } from '@/ui/feedback';
import { CharacterPage } from './CharacterPage';

export function CharactersSection() {
  const { id, rest } = route.value;
  // #/fichas/<id>/partida/<partida>: abierta desde una partida (con el layout de la partida); …/historia: su historia
  if (id) {
    const campaignId = rest[0] === 'partida' ? rest[1] : undefined;
    return <CharacterPage id={id} campaignId={campaignId} history={rest[campaignId ? 2 : 0] === 'historia'} />;
  }
  return (
    <>
      <PageHeader title="Fichas" sub={isStaff.value ? 'Las fichas de personaje de todos los juegos.' : 'Tus fichas de personaje.'} />
      <CharacterList />
    </>
  );
}

const UNASSIGNED = '__none__';
const tone = (s: CharacterStatus) => STATUS.find(x => x.id === s)?.tone;

/** Lista de fichas con filtros. Con `game`, solo las de ese juego (y la asignación rápida de las que no tienen jugador). */
export function CharacterList({ game }: { game?: WithId<Game> }) {
  const [q, setQ] = useState('');
  const [gameId, setGameId] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [status, setStatus] = useState<'' | CharacterStatus>('');
  const [creating, setCreating] = useState(false);
  if (!loaded.value.characters || !loaded.value.games) return <Loading />;
  const staff = isStaff.value;
  const gid = game?.id ?? gameId;

  const list = characters.value.filter(c =>
    (!gid || c.gameId === gid)
    && (!playerId || (playerId === UNASSIGNED ? !c.playerId : c.playerId === playerId))
    && (!status || c.status === status)
    && (!q || matches(`${c.name} ${c.playerId ? playerName(c.playerId) : ''}`, q)));
  const unassigned = game ? list.filter(c => !c.playerId) : [];
  const shown = game ? list.filter(c => c.playerId) : list;

  return (
    <>
      <div class="row wrap filters">
        <input class="input filter-search" type="search" placeholder="Buscar por nombre o jugador" aria-label="Buscar fichas" value={q}
          onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
        {!game && (
          <select class="input" aria-label="Juego" value={gameId} onChange={e => setGameId((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Todos los juegos</option>
            {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        {staff && (
          <select class="input" aria-label="Jugador" value={playerId} onChange={e => setPlayerId((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Todos los jugadores</option>
            {!game && <option value={UNASSIGNED}>Sin asignar</option>}
            {players.value.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <select class="input" aria-label="Estado" value={status} onChange={e => setStatus((e.currentTarget as HTMLSelectElement).value as CharacterStatus)}>
          <option value="">Todos los estados</option>
          {STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span class="grow" />
        {staff && games.value.length > 0 && <button class="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />Nueva ficha</button>}
      </div>

      {game && unassigned.length > 0 && (
        <section class="panel">
          <h2>Sin asignar <span class="muted small">({unassigned.length})</span></h2>
          <div class="clist">
            {unassigned.map(c => <CharacterRow key={c.id} c={c} showGame={false} assign />)}
          </div>
        </section>
      )}

      {shown.length === 0 && unassigned.length === 0 ? (
        <div class="panel">
          <Empty icon="sheets" title={characters.value.length ? 'Ninguna ficha coincide' : 'Todavía no hay fichas'}>
            {staff && !characters.value.length && (games.value.length ? 'Crea la primera con «Nueva ficha».' : 'Primero crea un juego con sus campos.')}
          </Empty>
        </div>
      ) : shown.length > 0 && (
        <section class={game ? 'panel' : ''}>
          {game && <h2>Asignadas <span class="muted small">({shown.length})</span></h2>}
          <div class="clist">
            {shown.map(c => <CharacterRow key={c.id} c={c} showGame={!game} />)}
          </div>
        </section>
      )}

      {creating && <NewCharacterDialog gameId={gid} onClose={() => setCreating(false)} />}
    </>
  );
}

/** Una ficha en una lista. `sub` sustituye a la línea del jugador (p. ej. en la página del propio jugador). */
export function CharacterRow({ c, showGame, assign, sub }: { c: WithId<Character>; showGame: boolean; assign?: boolean; sub?: string }) {
  const g = gameById(c.gameId);
  return (
    <div class="crow">
      <a class="crow-main" href={href('fichas', c.id)}>
        <Avatar name={characterLabel(c)} color={g?.color} size={38} />
        <span class="grow">
          <b>{characterLabel(c)}</b>
          <span class="muted small">{sub ?? (c.playerId ? playerName(c.playerId) : 'Sin asignar')}</span>
        </span>
      </a>
      <div class="row wrap crow-tags">
        {showGame && g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
        {c.status !== 'active' && <Chip tone={tone(c.status)}>{statusLabel(c.status)}</Chip>}
        {assign && (
          <select class="input input-sm" aria-label={`Asignar ${characterLabel(c)} a un jugador`} value=""
            onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) void run(() => db().repos.characters.update(c.id, { playerId: v }), 'Ficha asignada'); }}>
            <option value="">Asignar a…</option>
            {players.value.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

function NewCharacterDialog({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const [gid, setGid] = useState(gameId || games.value.find(g => g.active)?.id || games.value[0]?.id || '');
  const [name, setName] = useState('');
  const [pid, setPid] = useState('');
  const game = gameById(gid);
  const create = async (e: Event) => {
    e.preventDefault();
    if (!game || !name.trim()) return;
    const id = await run(() => db().repos.characters.create(newCharacter(game, name.trim(), pid)), 'Ficha creada');
    if (id) { onClose(); navigate('fichas', id); }
  };
  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="nc-title">
        <ModalClose onClick={onClose} />
      <form class="stack" onSubmit={create}>
        <h2 id="nc-title">Nueva ficha</h2>
        <label class="field-main">
          <span class="field-label">Juego</span>
          <select class="input" value={gid} onChange={e => setGid((e.currentTarget as HTMLSelectElement).value)}>
            {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label class="field-main">
          <span class="field-label">Nombre del personaje</span>
          <input class="input" value={name} autoFocus required onInput={e => setName((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label class="field-main">
          <span class="field-label">Jugador</span>
          <select class="input" value={pid} onChange={e => setPid((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Sin asignar</option>
            {players.value.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div class="row end">
          <button type="button" class="btn" onClick={onClose}>Cancelar</button>
          <button class="btn btn-primary" disabled={!game || !name.trim()}>Crear ficha</button>
        </div>
      </form>
      </div>
    </div>
  );
}
