/* Grupos de jugadores: lista y ficha del grupo con sus miembros. */
import { useState } from 'preact/hooks';
import { characters, db, groupById, groups, loaded, playerById, players } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { Group, WithId } from '@/domain/types';
import { byName, hitLabel, matches } from '@/domain/text';
import { plural } from '@/domain/time';
import { Icon } from '@/ui/Icon';
import { Avatar, Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Field, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, done, run } from '@/ui/feedback';
import { createPlayer } from '@/features/players/PlayersSection';
import { CampaignList } from '@/features/campaigns/CampaignsSection';
import { campaignsOfGroup } from '@/features/campaigns/ops';
import { statsHref } from '@/features/stats/StatsSection';

/** Qué coincide con la búsqueda dentro de un grupo: sus jugadores, sus fichas y sus partidas. */
function groupHit(g: WithId<Group>, q: string): string | null {
  return hitLabel('jugador', g.playerIds.map(p => playerById(p)?.name ?? ''), q)
    ?? hitLabel('personaje', characters.value.filter(c => !!c.playerId && g.playerIds.includes(c.playerId)).map(c => c.name), q)
    ?? hitLabel('partida', campaignsOfGroup(g.id).map(c => c.name), q);
}

export function GroupsSection() {
  const [q, setQ] = useState('');
  const [fState, setState] = useState<'' | 'active' | 'inactive'>('');
  if (!loaded.value.groups || !loaded.value.players) return <Loading />;
  const id = route.value.id;
  const create = async () => {
    const nid = await run(() => db().repos.groups.create({ name: 'Nuevo grupo', description: '', active: true, playerIds: [] }));
    if (nid) navigate('grupos', nid);
  };
  const rows = groups.value
    .filter(g => !fState || (fState === 'active') === g.active)
    .map(g => ({ g, own: !q || matches(`${g.name} ${g.description}`, q), hit: q ? groupHit(g, q) : null }))
    .filter(r => r.own || r.hit);
  return (
    <>
      <PageHeader title="Grupos" sub="Grupos de amigos con los que juegas. Al crear una partida se elige el grupo y sus jugadores."
        actions={<button class="btn btn-primary" onClick={create}><Icon name="plus" />Nuevo grupo</button>} />
      <div class={`row wrap filters split-filters ${id ? 'has-detail' : ''}`}>
        <input class="input filter-search" type="search" placeholder="Buscar grupo, jugador, personaje o partida" aria-label="Buscar grupos" value={q}
          onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
        <select class="input" aria-label="Estado del grupo" value={fState} onChange={e => setState((e.currentTarget as HTMLSelectElement).value as '' | 'active' | 'inactive')}>
          <option value="">Activos e inactivos</option>
          <option value="active">Solo activos</option>
          <option value="inactive">Solo inactivos</option>
        </select>
      </div>
      <div class={`split ${id ? 'has-detail' : ''}`}>
        <aside class="panel split-list" aria-label="Lista de grupos">
          <div class="items">
            {groups.value.length === 0 ? <p class="muted small">Todavía no hay grupos.</p>
              : rows.length === 0 && <p class="muted small">Ningún grupo coincide con la búsqueda.</p>}
            {rows.map(({ g, own, hit }) => (
              <a key={g.id} class={`item ${g.id === id ? 'on' : ''} ${g.active ? '' : 'off'}`} href={href('grupos', g.id)}>
                <Avatar name={g.name} color="var(--c-panel-2)" />
                <span class="item-text">
                  <b>{g.name}</b>
                  <span>{[plural(g.playerIds.length, 'jugador', 'jugadores'), plural(campaignsOfGroup(g.id).length, 'partida', 'partidas'), g.active ? '' : 'inactivo'].filter(Boolean).join(' · ')}</span>
                  {!own && hit && <span class="item-hit">Coincide: {hit}</span>}
                </span>
              </a>
            ))}
          </div>
        </aside>
        <div class="split-detail">
          {id ? <GroupDetail id={id} /> : (
            <div class="panel"><Empty icon="groups" title="Elige un grupo">O crea uno nuevo con «Nuevo grupo».</Empty></div>
          )}
        </div>
      </div>
    </>
  );
}

function GroupDetail({ id }: { id: string }) {
  const g = groupById(id);
  const [newName, setNewName] = useState('');
  if (!g) return <div class="panel"><Empty icon="groups" title="Este grupo no existe" /></div>;
  const save = (patch: Partial<Group>) => run(() => db().repos.groups.update(id, patch));
  const members = g.playerIds.map(pid => playerById(pid)).filter(p => !!p).sort(byName);
  const others = players.value.filter(p => p.active && !g.playerIds.includes(p.id));

  const remove = async () => {
    const used = campaignsOfGroup(id);
    if (used.length) {
      await confirmDialog({
        title: 'No se puede borrar', confirm: 'Entendido',
        message: `El grupo tiene ${used.length === 1 ? 'la partida' : `${used.length} partidas:`} ${used.slice(0, 5).map(c => `«${c.name}»`).join(', ')}. Sus estadísticas dependen de él.
Si ya no jugáis juntos, desmarca «Activo».`,
      });
      return;
    }
    const ok = await confirmDialog({
      title: `¿Borrar el grupo «${g.name}»?`,
      message: 'Los jugadores no se borran: solo dejan de estar en este grupo. No se puede deshacer.\nSi ya no jugáis juntos, mejor desmarca «Activo».',
      confirm: 'Borrar grupo', danger: true,
    });
    if (ok && await done(() => db().repos.groups.remove(id), 'Grupo borrado')) navigate('grupos');
  };

  const addNew = async (e: Event) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const pid = await createPlayer(name);
    if (pid) { await save({ playerIds: [...g.playerIds, pid] }); setNewName(''); }
  };

  return (
    <div class="stack">
      <section class="panel">
        <div class="row between" style={{ marginBottom: 'var(--sp-4)' }}>
          <div class="row grow">
            <a class="icon-btn" href={href('grupos')} title="Volver a la lista" aria-label="Volver a la lista"><Icon name="back" size={18} /></a>
            <h2 style={{ margin: '0', fontSize: 'var(--fs-xl)' }} class="grow">{g.name}</h2>
            {!g.active && <Chip tone="muted">Inactivo</Chip>}
          </div>
          <IconButton icon="trash" label="Borrar grupo" danger onClick={remove} />
        </div>
        <div class="form">
          <Field label="Nombre"><TextInput value={g.name} required autoFocus={g.name === 'Nuevo grupo'} onCommit={v => save({ name: v })} /></Field>
          <Field label="Estado"><Toggle label="Activo" checked={g.active} onChange={v => save({ active: v })} /></Field>
          <Field label="Descripción" wide><TextInput multiline rows={2} value={g.description} placeholder="Dónde y cuándo jugáis, quién organiza…" onCommit={v => save({ description: v })} /></Field>
        </div>
      </section>

      <section class="panel">
        <h2><Icon name="players" />Jugadores del grupo <span class="muted small">({members.length})</span></h2>
        {members.length === 0 && <p class="muted">Todavía no hay nadie. Añade jugadores existentes o crea uno nuevo.</p>}
        <div class="items">
          {members.map(p => (
            <div key={p.id} class={`item ${p.active ? '' : 'off'}`}>
              <Avatar name={p.name} />
              <a class="item-text" href={href('jugadores', p.id)}><b>{p.name}</b>{!p.active && <span>Inactivo</span>}</a>
              <IconButton icon="close" label={`Quitar a ${p.name} del grupo`} onClick={() => save({ playerIds: g.playerIds.filter(x => x !== p.id) })} />
            </div>
          ))}
        </div>
        <div class="add-players">
          <Field label="Añadir un jugador existente">
            <select class="input" value="" disabled={others.length === 0}
              onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) void save({ playerIds: [...g.playerIds, v] }); }}>
              <option value="">{others.length ? 'Elige…' : 'Ya están todos'}</option>
              {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Crear un jugador nuevo y añadirlo">
            <form class="row" onSubmit={addNew}>
              <input class="input grow" value={newName} placeholder="Nombre del jugador" aria-label="Nombre del jugador nuevo" onInput={e => setNewName((e.currentTarget as HTMLInputElement).value)} />
              <button class="btn" type="submit" disabled={!newName.trim()}><Icon name="plus" />Crear</button>
            </form>
          </Field>
        </div>
      </section>

      <section class="panel">
        <div class="row between wrap">
          <h2><Icon name="campaigns" />Partidas del grupo <span class="muted small">({campaignsOfGroup(id).length})</span></h2>
          {campaignsOfGroup(id).length > 0 && <a class="btn btn-ghost" href={statsHref('grupo', id)}><Icon name="stats" size={16} />Estadísticas del grupo</a>}
        </div>
        <CampaignList groupId={id} />
      </section>
    </div>
  );
}
