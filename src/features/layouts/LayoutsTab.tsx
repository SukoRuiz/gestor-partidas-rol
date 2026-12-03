/* Pestaña «Layouts» de un juego: sus layouts de ficha (cada uno solo vale para este juego). */
import type { Game, WithId } from '@/domain/types';
import { PAPERS, ORIENTATION_LABEL, orientationOf, orphanZones, paperOf } from '@/domain/layouts';
import { db, layoutsOf, loaded } from '@/app/state';
import { href, navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading } from '@/ui/bits';
import { confirmDialog, done, run } from '@/ui/feedback';
import { createLayout, deleteLayout, duplicateLayout } from './ops';

export function LayoutsTab({ game }: { game: WithId<Game> }) {
  if (!loaded.value.layouts) return <Loading />;
  const list = layoutsOf(game.id);

  const add = async () => {
    const id = await run(() => createLayout(game));
    if (id) navigate('juegos', game.id, 'layouts', id);
  };

  return (
    <>
      <div class="row between wrap section-head">
        <p class="muted grow">
          Un layout es el dibujo de la ficha: las imágenes de sus páginas (la plantilla) y, encima, dónde va cada dato.
          El de por defecto se usa en las fichas que no están en ninguna partida.
        </p>
        <button class="btn btn-primary" onClick={add}><Icon name="plus" />Nuevo layout</button>
      </div>
      {list.length === 0 ? (
        <div class="panel">
          <Empty icon="image" title="Este juego todavía no tiene layouts">
            Crea uno, sube la imagen de cada página de la ficha y dibuja encima las zonas de datos.
          </Empty>
        </div>
      ) : (
        <div class="cards">
          {list.map(l => {
            const isDefault = game.defaultLayoutId === l.id;
            const orient = [...new Set(l.pages.map(p => ORIENTATION_LABEL[orientationOf(p)]))].join(' y ');
            const orphans = orphanZones(l, game.fields).length;
            return (
              <div key={l.id} class="card card-actions">
                <a class="card-link" href={href('juegos', game.id, 'layouts', l.id)} aria-label={`Abrir ${l.name}`} />
                <div class="row wrap">
                  {isDefault && <Chip tone="ok"><Icon name="star" size={12} />Por defecto</Chip>}
                  <Chip>{PAPERS[paperOf(l)].label}</Chip>
                  {orphans > 0 && <Chip tone="danger">{orphans} zonas sin campo</Chip>}
                </div>
                <h3>{l.name}</h3>
                <div class="muted small">
                  {l.pages.length} {l.pages.length === 1 ? 'página' : 'páginas'}{orient && ` · ${orient}`}
                  {' · '}{l.pages.reduce((n, p) => n + p.zones.length, 0)} zonas
                </div>
                <div class="row card-tools">
                  {!isDefault && (
                    <button class="btn btn-sm btn-ghost" onClick={() => run(() => db().repos.games.update(game.id, { defaultLayoutId: l.id }), 'Layout por defecto cambiado')}>
                      <Icon name="star" size={16} />Usar por defecto
                    </button>
                  )}
                  <span class="grow" />
                  <IconButton icon="copy" label="Duplicar" onClick={async () => {
                    const id = await run(() => duplicateLayout(l), 'Layout duplicado');
                    if (id) navigate('juegos', game.id, 'layouts', id);
                  }} />
                  <IconButton icon="trash" label="Borrar layout" danger onClick={async () => {
                    const ok = await confirmDialog({
                      title: `¿Borrar «${l.name}»?`,
                      message: `Se borra el layout con las imágenes de sus páginas. Las fichas no se tocan: sus datos se conservan y se pueden ver con otro layout.${isDefault ? '\nEs el layout por defecto del juego: el juego se quedará sin layout por defecto.' : ''}`,
                      confirm: 'Borrar layout', danger: true,
                    });
                    if (ok) await done(() => deleteLayout(l, game), 'Layout borrado');
                  }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
