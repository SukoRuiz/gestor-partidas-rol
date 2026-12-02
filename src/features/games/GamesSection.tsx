/* Juegos: lista y ficha de cada juego (datos generales + campos de ficha). */
import { db, gameById, games, loaded } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { Game } from '@/domain/types';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { ColorPicker, Field, SWATCHES, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, done, run } from '@/ui/feedback';
import { FieldEditor } from './FieldEditor';

export function GamesSection() {
  const id = route.value.id;
  return id ? <GamePage id={id} /> : <GamesList />;
}

async function createGame() {
  const data: Data<Game> = {
    name: 'Nuevo juego', shortName: '', description: '', color: SWATCHES[games.value.length % SWATCHES.length]!,
    active: true, fields: [], playerEditableKeys: [],
  };
  const id = await run(() => db().repos.games.create(data));
  if (id) navigate('juegos', id);
}

function GamesList() {
  if (!loaded.value.games) return <Loading />;
  const list = games.value;
  return (
    <>
      <PageHeader title="Juegos" sub="Cada juego define los campos de sus fichas, sus layouts y sus aventuras."
        actions={<button class="btn btn-primary" onClick={createGame}><Icon name="plus" />Nuevo juego</button>} />
      {list.length === 0 ? (
        <div class="panel"><Empty icon="games" title="Todavía no hay juegos">Crea el primero con «Nuevo juego».</Empty></div>
      ) : (
        <div class="cards">
          {list.map(g => (
            <a key={g.id} class="card" href={href('juegos', g.id)} style={{ opacity: g.active ? 1 : 0.6 }}>
              <span class="card-bar" style={{ background: g.color }} />
              <div class="row wrap">
                <Chip color={g.color}>{g.shortName || g.name}</Chip>
                {!g.active && <Chip tone="muted">Inactivo</Chip>}
              </div>
              <h3>{g.name}</h3>
              <div class="muted small">{g.fields.length} campos de ficha · {g.playerEditableKeys.length} editables por el jugador</div>
            </a>
          ))}
        </div>
      )}
    </>
  );
}

const TABS = [
  { id: '', label: 'Campos de ficha' },
  { id: 'layouts', label: 'Layouts', soon: 'fase 4' },
  { id: 'aventuras', label: 'Aventuras', soon: 'fase 5' },
  { id: 'fichas', label: 'Fichas', soon: 'fase 4' },
];

function GamePage({ id }: { id: string }) {
  if (!loaded.value.games) return <Loading />;
  const g = gameById(id);
  if (!g) {
    return <div class="panel"><Empty icon="games" title="Este juego no existe"><a href={href('juegos')}>Volver a los juegos</a></Empty></div>;
  }
  const tab = route.value.rest[0] ?? '';
  const save = (patch: Partial<Data<Game>>) => run(() => db().repos.games.update(id, patch));

  const remove = async () => {
    const ok = await confirmDialog({
      title: `¿Borrar «${g.name}»?`,
      message: 'Se borra el juego con su definición de campos. Esta acción no se puede deshacer.\nSi solo quieres ocultarlo, desmarca «Activo».',
      confirm: 'Borrar juego', danger: true,
    });
    if (ok && await done(() => db().repos.games.remove(id), 'Juego borrado')) navigate('juegos');
  };

  return (
    <>
      <PageHeader back={href('juegos')} title={g.name}
        chips={<><Chip color={g.color}>{g.shortName || g.name}</Chip>{!g.active && <Chip tone="muted">Inactivo</Chip>}</>}
        actions={<IconButton icon="trash" label="Borrar juego" danger onClick={remove} />} />

      <section class="panel">
        <div class="form">
          <Field label="Nombre"><TextInput value={g.name} required autoFocus={g.name === 'Nuevo juego'} onCommit={v => save({ name: v })} /></Field>
          <Field label="Nombre corto" hint="Para etiquetas y listas"><TextInput value={g.shortName} placeholder="p. ej. Cthulhu" onCommit={v => save({ shortName: v })} /></Field>
          <Field label="Color"><ColorPicker value={g.color} onChange={v => save({ color: v })} /></Field>
          <Field label="Estado"><Toggle label="Activo" checked={g.active} onChange={v => save({ active: v })} /></Field>
          <Field label="Descripción" wide><TextInput multiline rows={2} value={g.description} placeholder="Editorial, edición, ambientación…" onCommit={v => save({ description: v })} /></Field>
        </div>
      </section>

      <nav class="tabs" aria-label="Apartados del juego">
        {TABS.map(t => (
          <a key={t.id} class={`tab ${tab === t.id ? 'on' : ''}`} href={href('juegos', id, t.id || undefined)}>
            {t.label}{t.soon && <span class="soon-tag">pronto</span>}
          </a>
        ))}
      </nav>

      {tab === '' && <FieldEditor game={g} />}
      {TABS.filter(t => t.soon && t.id === tab).map(t => (
        <div key={t.id} class="panel"><Empty icon="sheets" title={`${t.label}: próximamente`}>Llega en la {t.soon}.</Empty></div>
      ))}
    </>
  );
}
