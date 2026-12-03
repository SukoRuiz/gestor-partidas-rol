/* Jugadores: lista con buscador y ficha del jugador (grupos y datos privados). */
import { useEffect, useState } from 'preact/hooks';
import { characters, db, groups, isAdmin, isStaff, loaded, playerById, players, users } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { Player, PlayerNotes, WithId } from '@/domain/types';
import { matches } from '@/domain/text';
import type { BatchOp } from '@/data';
import { Icon } from '@/ui/Icon';
import { Avatar, Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Field, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, done, errorText, run } from '@/ui/feedback';
import { ROLE_LABEL } from '@/domain/roles';
import { PlayerCampaigns } from '@/features/campaigns/PlayerCampaigns';
import { campaignsOfPlayer, campaignsWithCharacter, sessionsWithPlayer } from '@/features/campaigns/ops';
import { CharacterRow } from '@/features/characters/CharactersSection';
import { STATUS } from '@/domain/characters';

/** Crea un jugador y devuelve su id. */
export async function createPlayer(name: string): Promise<string | undefined> {
  return run(() => db().repos.players.create({ name: name.trim() || 'Nuevo jugador', active: true }));
}

export function PlayersSection() {
  if (!loaded.value.players) return <Loading />;
  const id = route.value.id;
  return (
    <>
      <PageHeader title="Jugadores" sub="Personas con las que juegas, en cualquier grupo. Un jugador también puede ser master."
        actions={<button class="btn btn-primary" onClick={async () => { const nid = await createPlayer(''); if (nid) navigate('jugadores', nid); }}>
          <Icon name="plus" />Nuevo jugador</button>} />
      <div class={`split ${id ? 'has-detail' : ''}`}>
        <PlayerList selected={id} />
        <div class="split-detail">
          {id ? <PlayerDetail id={id} /> : (
            <div class="panel"><Empty icon="players" title="Elige un jugador">O crea uno nuevo con «Nuevo jugador».</Empty></div>
          )}
        </div>
      </div>
    </>
  );
}

function PlayerList({ selected }: { selected?: string }) {
  const [q, setQ] = useState('');
  const groupNames = (pid: string) => groups.value.filter(g => g.playerIds.includes(pid)).map(g => g.name).join(', ');
  const list = players.value.filter(p => matches(p.name, q));
  const active = list.filter(p => p.active);
  const inactive = list.filter(p => !p.active);
  const row = (p: WithId<Player>) => (
    <a key={p.id} class={`item ${p.id === selected ? 'on' : ''} ${p.active ? '' : 'off'}`} href={href('jugadores', p.id)}>
      <Avatar name={p.name} />
      <span class="item-text"><b>{p.name}</b><span>{[p.isMaster && 'Master', groupNames(p.id) || 'Sin grupo'].filter(Boolean).join(' · ')}</span></span>
    </a>
  );
  return (
    <aside class="panel split-list" aria-label="Lista de jugadores">
      <input class="input" type="search" placeholder="Buscar jugador…" value={q} aria-label="Buscar jugador"
        onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} style={{ marginBottom: 'var(--sp-3)' }} />
      <div class="items">
        {list.length === 0 && <p class="muted small">{players.value.length ? 'Nadie coincide con la búsqueda.' : 'Todavía no hay jugadores.'}</p>}
        {active.map(row)}
        {inactive.length > 0 && <div class="group-head">Inactivos</div>}
        {inactive.map(row)}
      </div>
    </aside>
  );
}

function PlayerDetail({ id }: { id: string }) {
  const p = playerById(id);
  if (!p) return <div class="panel"><Empty icon="players" title="Este jugador no existe" /></div>;
  const save = (patch: Partial<Player>) => run(() => db().repos.players.update(id, patch));
  const linkedUsers = users.value.filter(u => u.playerId === id);
  const memberOf = groups.value.filter(g => g.playerIds.includes(id));

  const toggleGroup = (gid: string, on: boolean) => {
    const g = groups.value.find(x => x.id === gid);
    if (!g) return;
    const playerIds = on ? [...new Set([...g.playerIds, id])] : g.playerIds.filter(x => x !== id);
    void run(() => db().repos.groups.update(gid, { playerIds }));
  };

  const remove = async () => {
    if (isAdmin.value && linkedUsers.length) {
      await confirmDialog({ title: 'No se puede borrar', message: `Este jugador está vinculado al usuario ${linkedUsers.map(u => u.id).join(', ')}. Desvincúlalo antes en Usuarios.`, confirm: 'Entendido' });
      return;
    }
    const inCampaigns = campaignsOfPlayer(id), inSessions = sessionsWithPlayer(id);
    if (inCampaigns.length || inSessions.length) {
      await confirmDialog({
        title: 'No se puede borrar', confirm: 'Entendido',
        message: `${p.name} aparece en ${inCampaigns.length ? `${inCampaigns.length} ${inCampaigns.length === 1 ? 'partida' : 'partidas'}` : `${inSessions.length} sesiones`} y cuenta en sus estadísticas.
Si ya no juega, desmarca «Activo». Para borrarlo de verdad, quítalo antes de las partidas y de la asistencia de las sesiones.`,
      });
      return;
    }
    const ok = await confirmDialog({
      title: `¿Borrar a ${p.name}?`,
      message: `Se borra el jugador y sus datos privados${memberOf.length ? `, y sale de ${memberOf.length === 1 ? 'su grupo' : `sus ${memberOf.length} grupos`}` : ''}. No se puede deshacer.\nSi ya no juega, mejor desmarca «Activo».`,
      confirm: 'Borrar jugador', danger: true,
    });
    if (!ok) return;
    const ops: BatchOp[] = [
      { op: 'delete', col: 'players', id },
      { op: 'delete', col: 'playerNotes', id },
      ...memberOf.map(g => ({ op: 'update' as const, col: 'groups' as const, id: g.id, data: { playerIds: g.playerIds.filter(x => x !== id) } })),
    ];
    if (await done(() => db().batch(ops), 'Jugador borrado')) navigate('jugadores');
  };

  return (
    <div class="stack">
      <section class="panel">
        <div class="row between" style={{ marginBottom: 'var(--sp-4)' }}>
          <div class="row grow">
            <a class="icon-btn" href={href('jugadores')} title="Volver a la lista" aria-label="Volver a la lista"><Icon name="back" size={18} /></a>
            <Avatar name={p.name} size={48} />
            <h2 style={{ margin: '0', fontSize: 'var(--fs-xl)' }} class="grow">{p.name}</h2>
            {p.isMaster && <Chip>Master</Chip>}
            {!p.active && <Chip tone="muted">Inactivo</Chip>}
          </div>
          <IconButton icon="trash" label="Borrar jugador" danger onClick={remove} />
        </div>
        <div class="form">
          <Field label="Nombre"><TextInput value={p.name} required autoFocus={p.name === 'Nuevo jugador'} onCommit={v => save({ name: v })} /></Field>
          <Field label="Estado" hint="Los inactivos no se proponen al crear partidas"><Toggle label="Activo" checked={p.active} onChange={v => save({ active: v })} /></Field>
          <Field label="Master" hint="Los masters se proponen para dirigir partidas y para los usuarios con rol master"><Toggle label="Es master" checked={!!p.isMaster} onChange={v => save({ isMaster: v })} /></Field>
        </div>
      </section>

      <section class="panel">
        <h2><Icon name="groups" />Grupos</h2>
        {groups.value.length === 0 ? <p class="muted">No hay grupos. Créalos en <a href={href('grupos')}>Grupos</a>.</p> : (
          <div class="row wrap" style={{ gap: 'var(--sp-4)' }}>
            {groups.value.map(g => (
              <Toggle key={g.id} label={g.name} checked={g.playerIds.includes(id)} onChange={v => toggleGroup(g.id, v)} />
            ))}
          </div>
        )}
      </section>

      <PlayerSheets playerId={id} />

      <PlayerCampaigns playerId={id} />

      <PrivateNotes id={id} />

      {isAdmin.value && (
        <section class="panel">
          <h2><Icon name="users" />Acceso a la web</h2>
          {linkedUsers.length
            ? linkedUsers.map(u => <div key={u.id}>{u.id} · {ROLE_LABEL[u.role]}{u.active ? '' : ' (inactivo)'}</div>)
            : <p class="muted">Ningún usuario vinculado. Se vincula en <a href={href('usuarios')}>Usuarios</a>.</p>}
        </section>
      )}
    </div>
  );
}

/** Fichas del jugador, de todos los juegos (las activas primero). */
function PlayerSheets({ playerId }: { playerId: string }) {
  if (!loaded.value.characters) return null;
  const order = (s: string) => STATUS.findIndex(x => x.id === s);
  const mine = characters.value.filter(c => c.playerId === playerId)
    .sort((a, b) => order(a.status) - order(b.status) || a.name.localeCompare(b.name, 'es'));
  return (
    <section class="panel">
      <h2><Icon name="sheets" />Fichas <span class="muted small">({mine.length})</span></h2>
      {mine.length === 0 ? (
        <p class="muted">No tiene fichas.{isStaff.value && <> Se crean en <a href={href('fichas')}>Fichas</a> o desde una partida.</>}</p>
      ) : (
        <div class="clist">
          {mine.map(c => {
            const inCampaigns = campaignsWithCharacter(c.id);
            return <CharacterRow key={c.id} c={c} showGame sub={inCampaigns.length ? inCampaigns.map(x => x.name).join(', ') : 'Sin partida'} />;
          })}
        </div>
      )}
    </section>
  );
}

/** Contacto y notas: documento aparte que solo ven admin y master. */
function PrivateNotes({ id }: { id: string }) {
  const [notes, setNotes] = useState<PlayerNotes | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setNotes(null);
    return db().repos.playerNotes.watchOne(id, d => setNotes(d ?? { contact: '', notes: '' }), e => setError(errorText(e)));
  }, [id]);
  const save = (patch: Partial<PlayerNotes>) => {
    const cur = notes ?? { contact: '', notes: '' };
    return run(() => db().repos.playerNotes.set(id, { contact: cur.contact, notes: cur.notes, ...patch }));
  };
  return (
    <section class="panel panel-secret">
      <h2><Icon name="lock" />Datos privados</h2>
      <p class="muted small" style={{ marginTop: '0' }}>Solo los ven el admin y los masters, nunca el propio jugador.</p>
      {error ? <p class="muted">{error}</p> : !notes ? <p class="muted">Cargando…</p> : (
        <div class="form">
          <Field label="Contacto"><TextInput value={notes.contact} placeholder="Correo, teléfono…" onCommit={v => save({ contact: v })} /></Field>
          <Field label="Notas" wide><TextInput multiline rows={3} value={notes.notes} placeholder="Preferencias, disponibilidad…" onCommit={v => save({ notes: v })} /></Field>
        </div>
      )}
    </section>
  );
}
