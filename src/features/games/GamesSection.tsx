/* Juegos: lista y ficha de cada juego (datos generales + campos de ficha). */
import { db, gameById, games, loaded } from '@/app/state';
import { href, navigate, route } from '@/app/router';
import type { Game } from '@/domain/types';
import type { BatchOp, Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Tabs } from '@/ui/Tabs';
import { ColorPicker, Field, SWATCHES, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, done, run, toast } from '@/ui/feedback';
import { FieldEditor } from './FieldEditor';
import { LayoutsTab } from '@/features/layouts/LayoutsTab';
import { LayoutEditor } from '@/features/layouts/LayoutEditor';
import { CharacterList } from '@/features/characters/CharactersSection';
import { StyleEditor } from '@/features/styles/StyleEditor';
import { DEFAULT_TEXT_STYLE } from '@/domain/textStyle';
import { nameField } from '@/domain/characters';
import { adventures, characters, layoutsOf } from '@/app/state';
import { AdventuresTab } from '@/features/adventures/AdventuresTab';
import { CampaignList } from '@/features/campaigns/CampaignsSection';
import { StatsPanel } from '@/features/stats/StatsSection';
import { campaignsOfGame } from '@/features/campaigns/ops';
import { imageKey } from '@/domain/layouts';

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
  if (id) navigate('juegos', id, 'datos'); // un juego nuevo empieza por su nombre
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

/** Pestañas del juego (la primera es la que se abre por defecto). */
const TABS: { id: string; label: string; soon?: string }[] = [
  { id: 'datos', label: 'Datos' },
  { id: 'aventuras', label: 'Aventuras' },
  { id: 'partidas', label: 'Partidas' },
  { id: 'fichas', label: 'Fichas' },
  { id: 'estadisticas', label: 'Estadísticas' },
  { id: 'layouts', label: 'Layouts' },
  { id: 'campos', label: 'Campos' },
  { id: 'estilo', label: 'Estilos' },
];

function GamePage({ id }: { id: string }) {
  if (!loaded.value.games) return <Loading />;
  const g = gameById(id);
  if (!g) {
    return <div class="panel"><Empty icon="games" title="Este juego no existe"><a href={href('juegos')}>Volver a los juegos</a></Empty></div>;
  }
  const tab = route.value.rest[0] || TABS[0]!.id;
  const save = (patch: Partial<Data<Game>>) => run(() => db().repos.games.update(id, patch));
  // el editor de un layout ocupa toda la pantalla
  if (tab === 'layouts' && route.value.rest[1]) return <LayoutEditor game={g} id={route.value.rest[1]} pageId={route.value.rest[2]} />;
  const nf = nameField(g);
  const nameCandidates = g.fields.filter(f => f.kind === 'text');
  const nChars = characters.value.filter(c => c.gameId === id).length;
  const gameAdvs = adventures.value.filter(a => a.gameId === id);
  const nCamps = campaignsOfGame(id).length;
  const counts: Record<string, number> = { fichas: nChars, aventuras: gameAdvs.length, partidas: nCamps };
  /** Cambia el campo nombre y rehace la copia del nombre en las fichas del juego. */
  const setNameField = async (key: string) => {
    const next = { ...g, nameFieldKey: key || undefined };
    const k = nameField(next)?.key;
    const ops: BatchOp[] = [{ op: 'update', col: 'games', id, data: { nameFieldKey: key || undefined } }];
    for (const c of characters.value.filter(x => x.gameId === id)) {
      const v = k ? c.values[k] : undefined;
      const name = typeof v === 'string' ? v.trim() : '';
      if (name && name !== c.name) ops.push({ op: 'update', col: 'characters', id: c.id, data: { name } });
    }
    await run(() => db().batch(ops));
  };

  const remove = async () => {
    if (nChars > 0 || nCamps > 0) {
      const what = [nChars && `${nChars} ${nChars === 1 ? 'ficha' : 'fichas'}`, nCamps && `${nCamps} ${nCamps === 1 ? 'partida' : 'partidas'}`].filter(Boolean).join(' y ');
      toast(`No se puede borrar: el juego tiene ${what}. Bórralas antes (o desmarca «Activo» para ocultarlo).`, 'error');
      return;
    }
    const gl = layoutsOf(id);
    const ok = await confirmDialog({
      title: `¿Borrar «${g.name}»?`,
      message: `Se borra el juego con su definición de campos${gl.length ? `, sus ${gl.length} layouts (con sus imágenes)` : ''}${gameAdvs.length ? ` y sus ${gameAdvs.length} aventuras` : ''}. Esta acción no se puede deshacer.
Si solo quieres ocultarlo, desmarca «Activo».`,
      confirm: 'Borrar juego', danger: true,
    });
    if (!ok) return;
    const ops: BatchOp[] = gl.flatMap(l => [
      ...l.pages.filter(p => p.hasImage).map(p => ({ op: 'delete' as const, col: 'layoutImages' as const, id: imageKey(l.id, p.id) })),
      { op: 'delete' as const, col: 'layouts' as const, id: l.id },
    ]);
    for (const a of gameAdvs) {
      ops.push({ op: 'delete', col: 'adventures', id: a.id });
      ops.push({ op: 'delete', col: 'adventureNotes', id: a.id });
    }
    ops.push({ op: 'delete', col: 'games', id });
    if (await done(() => db().batch(ops), 'Juego borrado')) navigate('juegos');
  };

  return (
    <>
      <PageHeader back={href('juegos')} title={g.name}
        chips={<><Chip color={g.color}>{g.shortName || g.name}</Chip>{!g.active && <Chip tone="muted">Inactivo</Chip>}</>}
        actions={<IconButton icon="trash" label="Borrar juego" danger onClick={remove} />} />

      <Tabs label="Apartados del juego">
        {TABS.map(t => (
          <a key={t.id} class={`tab ${tab === t.id ? 'on' : ''}`} href={href('juegos', id, t.id)}>
            {t.label}{(counts[t.id] ?? 0) > 0 && <span class="soon-tag">{counts[t.id]}</span>}{t.soon && <span class="soon-tag">pronto</span>}
          </a>
        ))}
      </Tabs>

      {tab === 'datos' && (
      <section class="panel">
        <div class="form">
          <Field label="Nombre"><TextInput value={g.name} required autoFocus={g.name === 'Nuevo juego'} onCommit={v => save({ name: v })} /></Field>
          <Field label="Nombre corto" hint="Para etiquetas y listas"><TextInput value={g.shortName} placeholder="p. ej. Cthulhu" onCommit={v => save({ shortName: v })} /></Field>
          <Field label="Color"><ColorPicker value={g.color} onChange={v => save({ color: v })} /></Field>
          <Field label="Estado"><Toggle label="Activo" checked={g.active} onChange={v => save({ active: v })} /></Field>
          <Field label="Nombre del personaje" hint="El campo de la ficha que es su nombre (para listas y búsquedas)">
            <select class="input" value={g.nameFieldKey ?? ''} onChange={e => void setNameField((e.currentTarget as HTMLSelectElement).value)}>
              <option value="">{nameCandidates.length ? `Automático${nf ? ` («${nf.label}»)` : ''}` : 'Crea antes un campo de texto'}</option>
              {nameCandidates.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </Field>
          <Field label="Descripción" wide><TextInput multiline rows={2} value={g.description} placeholder="Editorial, edición, ambientación…" onCommit={v => save({ description: v })} /></Field>
        </div>
      </section>
      )}

      {tab === 'campos' && <FieldEditor game={g} />}
      {tab === 'layouts' && <LayoutsTab game={g} />}
      {tab === 'fichas' && <CharacterList game={g} />}
      {tab === 'aventuras' && <AdventuresTab game={g} />}
      {tab === 'partidas' && <CampaignList gameId={g.id} />}
      {tab === 'estadisticas' && <StatsPanel key={g.id} fixed={{ gameId: g.id }} />}
      {tab === 'estilo' && (
        <section class="panel">
          <p class="muted">
            Cómo se ven los textos de las fichas de este juego: tipografía, tamaños y colores de títulos, negritas, listas…
            Cada layout puede cambiar lo que quiera desde su editor.
          </p>
          <StyleEditor value={g.textStyle} inherited={DEFAULT_TEXT_STYLE} inheritFrom="del estilo por defecto de la app"
            onChange={v => save({ textStyle: v })} />
        </section>
      )}
      {TABS.filter(t => t.soon && t.id === tab).map(t => (
        <div key={t.id} class="panel"><Empty icon="sheets" title={`${t.label}: próximamente`}>Llega en la {t.soon}.</Empty></div>
      ))}
    </>
  );
}
