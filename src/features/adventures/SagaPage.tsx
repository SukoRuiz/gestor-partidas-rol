/* Página de una campaña (D64): sus datos, las horas (con el aviso si la suma de sus aventuras no cuadra),
 * el avance de cada grupo que la juega y su estructura: arcos narrativos (si tiene) y aventuras en orden,
 * con sus partidas y sus horas, y los botones de cada aventura (nueva partida, subir, bajar, sacar de la
 * campaña). Cada aventura se abre en su pantalla (D71). Todo se guarda solo. */
import { useState } from 'preact/hooks';
import type { Adventure, Saga, WithId } from '@/domain/types';
import { campaignStatusLabel, CAMPAIGN_STATUS, realMin } from '@/domain/campaigns';
import { hoursCheck, moveItem, newArc, nextOrder, placePatch, reorder, sagaOrder, sagaProgress, sagaStructure, type SagaBlock } from '@/domain/sagas';
import { fmtHours, fmtNum, fmtPct, fmtRelativeDay, plural } from '@/domain/time';
import { adventures, campaigns, db, gameById, groupById, loaded, playerName, sagaById, sessions, sessionsOf } from '@/app/state';
import { href } from '@/app/router';
import type { BatchOp, Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Field, NumberInput, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, done, run } from '@/ui/feedback';
import { NewCampaignDialog } from '@/features/campaigns/CampaignsSection';
import { statsHref } from '@/features/stats/StatsSection';
import { adventureHref, adventureStats, createAdventure } from './AdventurePage';

export function SagaPage({ id, fromGame }: { id: string; fromGame?: boolean }) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (!loaded.value.sagas || !loaded.value.adventures || !loaded.value.campaigns || !loaded.value.sessions) return <Loading />;
  const s = sagaById(id);
  if (!s) return <div class="panel"><Empty icon="book" title="Esta campaña no existe"><a href={href('aventuras')}>Volver a las aventuras</a></Empty></div>;
  const g = gameById(s.gameId);
  const back = fromGame ? href('juegos', s.gameId, 'aventuras') : href('aventuras');
  const newAdventure = (arcId?: string) => void createAdventure(s.gameId, { sagaId: s.id, arcId });
  const advs = sagaOrder(s, adventures.value);
  const blocks = sagaStructure(s, adventures.value);
  const save = (patch: Partial<Data<Saga>>) => run(() => db().repos.sagas.update(s.id, patch));

  const toggleArcs = async (on: boolean) => {
    if (on) {
      // con arcos: un primer arco con todas las aventuras que ya tenga (se puede renombrar)
      const arc = newArc('Arco 1', s.arcs);
      const ops: BatchOp[] = [{ op: 'update', col: 'sagas', id: s.id, data: { hasArcs: true, arcs: s.arcs.length ? s.arcs : [arc] } }];
      if (!s.arcs.length) advs.forEach((a, i) => ops.push({ op: 'update', col: 'adventures', id: a.id, data: { arcId: arc.id, order: i + 1 } }));
      await run(() => db().batch(ops));
      return;
    }
    if (s.arcs.length) {
      const ok = await confirmDialog({
        title: 'Quitar los arcos narrativos',
        message: `Se borran ${plural(s.arcs.length, 'el arco', 'los arcos')} (${s.arcs.map(a => `«${a.name}»`).join(', ')}). Las aventuras se quedan en la campaña, en el mismo orden.`,
        confirm: 'Quitar los arcos', danger: true,
      });
      if (!ok) return;
    }
    await run(() => db().batch([
      { op: 'update', col: 'sagas', id: s.id, data: { hasArcs: false, arcs: [] } },
      ...advs.map((a, i) => ({ op: 'update' as const, col: 'adventures' as const, id: a.id, data: { arcId: undefined, order: i + 1 } })),
    ]));
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `¿Borrar la campaña «${s.name}»?`,
      message: advs.length
        ? `Sus ${plural(advs.length, 'aventura pasa', 'aventuras pasan')} a ser ${advs.length === 1 ? 'independiente' : 'independientes'} (no se borran, ni sus partidas). No se puede deshacer.`
        : 'No se puede deshacer.',
      confirm: 'Borrar campaña', danger: true,
    });
    if (!ok) return;
    const ops: BatchOp[] = [
      ...advs.map(a => ({ op: 'update' as const, col: 'adventures' as const, id: a.id, data: { sagaId: undefined, arcId: undefined, order: undefined } })),
      { op: 'delete', col: 'sagas', id: s.id },
    ];
    if (await done(() => db().batch(ops), 'Campaña borrada')) location.hash = back;
  };

  return (
    <>
      <PageHeader back={back} title={s.name}
        chips={<>
          {g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
          <Chip>Campaña</Chip>
          {s.hasArcs && <Chip tone="muted">{plural(s.arcs.length, 'arco', 'arcos')}</Chip>}
        </>}
        sub={plural(advs.length, 'aventura', 'aventuras') + (s.source ? ` · ${s.source}` : '')}
        actions={<>
          <a class="btn btn-ghost" href={statsHref('campana', s.id)}><Icon name="stats" size={16} />Estadísticas</a>
          <button class="btn btn-primary" onClick={() => newAdventure(s.hasArcs ? s.arcs.at(-1)?.id : undefined)}><Icon name="plus" />Nueva aventura</button>
          <IconButton icon="trash" label="Borrar campaña" danger onClick={remove} />
        </>} />

      <div class="grid">
        <section class="panel c6">
          <h2>Datos de la campaña</h2>
          <div class="form form-1">
            <Field label="Nombre"><TextInput value={s.name} required onCommit={v => save({ name: v })} /></Field>
            <Field label="Descripción">
              <TextInput multiline rows={3} value={s.description} placeholder="Universo, personajes, la gran línea argumental…" onCommit={v => save({ description: v })} />
            </Field>
            <Field label="Fuente"><TextInput value={s.source} placeholder="Libro, editorial, autor o enlace" onCommit={v => save({ source: v })} /></Field>
            <Toggle checked={s.hasArcs} onChange={v => void toggleArcs(v)} label="Agrupar las aventuras en arcos narrativos" />
          </div>
        </section>
        <div class="c6 stack">
          <HoursPanel s={s} advs={advs} onSave={v => save({ plannedHours: v })} />
          <GroupsPanel s={s} />
        </div>
      </div>

      <section style={{ marginTop: 'var(--sp-5)' }}>
        <h2 class="section-title"><Icon name="book" />{s.hasArcs ? 'Arcos y aventuras' : 'Aventuras'}</h2>
        {s.hasArcs && !s.arcs.length && <div class="panel"><p class="muted" style={{ margin: '0' }}>Aún no hay arcos: añade el primero abajo.</p></div>}
        <div class="stack">
          {blocks.map((b, i) => (
            <BlockPanel key={b.arc?.id ?? '_'} s={s} b={b} index={i} total={s.arcs.length}
              onNew={newAdventure} onPlay={a => setPlaying(a)} />
          ))}
        </div>
        {s.hasArcs && <NewArc s={s} />}
      </section>

      {playing && <NewCampaignDialog gameId={s.gameId} groupId="" adventureId={playing} onClose={() => setPlaying(null)} />}
    </>
  );
}

/** Horas: total estimado de la campaña frente a la suma de las de sus aventuras (D64). */
function HoursPanel({ s, advs, onSave }: { s: WithId<Saga>; advs: WithId<Adventure>[]; onSave: (v: number | undefined) => void }) {
  const h = hoursCheck(s, advs);
  return (
    <section class="panel">
      <h2>Horas previstas</h2>
      <div class="form">
        <Field label="Total estimado de la campaña" hint="Lo que calculas que durará entera">
          <NumberInput value={s.plannedHours} placeholder="p. ej. 150" ariaLabel="Horas estimadas de la campaña" onCommit={onSave} />
        </Field>
        <Field label="Suma de sus aventuras" hint={h.missing ? `${plural(h.missing, 'aventura no tiene', 'aventuras no tienen')} horas previstas` : 'Las horas previstas de cada aventura'}>
          <span class="input input-static">{fmtNum(h.sum)} h</span>
        </Field>
      </div>
      {h.matches === false && (
        <p class="notice small" role="status" style={{ margin: 'var(--sp-3) 0 0' }}>
          <b>No cuadra:</b> las aventuras suman {fmtNum(h.sum)} h y la campaña tiene {fmtNum(h.total)} h estimadas
          ({h.sum > h.total! ? `${fmtNum(h.sum - h.total!)} h de más` : `faltan ${fmtNum(h.total! - h.sum)} h`}).
          Ajusta las horas de las aventuras o el total.
        </p>
      )}
      {h.matches === true && <p class="ok small" style={{ margin: 'var(--sp-3) 0 0' }}><Icon name="check" size={14} /> Las horas de las aventuras suman el total de la campaña.</p>}
    </section>
  );
}

/** Avance de cada grupo que juega la campaña (varios grupos pueden jugarla a la vez). */
function GroupsPanel({ s }: { s: WithId<Saga> }) {
  const rows = sagaProgress(s, adventures.value, campaigns.value, sessions.value);
  const total = s.plannedHours && s.plannedHours > 0 ? s.plannedHours * 60 : null;
  return (
    <section class="panel">
      <h2><Icon name="groups" />Avance por grupo</h2>
      {rows.length === 0 ? <p class="muted" style={{ margin: '0' }}>Ningún grupo la juega todavía: crea una partida de su primera aventura.</p> : (
        <div class="stack-sm">
          {rows.map(r => {
            const cur = r.currentAdventureId ? adventures.value.find(a => a.id === r.currentAdventureId) : null;
            const pct = total ? r.real / total : null;
            return (
              <div key={r.groupId}>
                <div class="row between wrap">
                  <b>{r.groupId ? groupById(r.groupId)?.name ?? '(grupo borrado)' : 'Sin grupo'}</b>
                  <span class="muted small">{fmtHours(r.real)}{total ? ` de ${fmtHours(total)} · ${fmtPct(pct)}` : ''}</span>
                </div>
                {total && <div class="prog"><i style={{ width: `${Math.min(1, pct ?? 0) * 100}%` }} /></div>}
                <span class="muted small">{plural(r.campaigns.length, 'partida', 'partidas')}{cur ? ` · va por «${cur.name}»` : ''}</span>
              </div>
            );
          })}
        </div>
      )}
      {!total && rows.length > 0 && <p class="muted small" style={{ margin: 'var(--sp-3) 0 0' }}>Pon el total estimado para ver el avance.</p>}
    </section>
  );
}

/** Un arco (o la campaña sin arcos): su nombre y descripción, y sus aventuras en orden con sus partidas. */
function BlockPanel({ s, b, index, total, onNew, onPlay }: {
  s: WithId<Saga>; b: SagaBlock<WithId<Adventure>>; index: number; total: number;
  onNew: (arcId?: string) => void; onPlay: (adventureId: string) => void;
}) {
  const arc = b.arc;
  const saveArc = (patch: { name?: string; description?: string }) =>
    run(() => db().repos.sagas.update(s.id, { arcs: s.arcs.map(a => (a.id === arc?.id ? { ...a, ...patch } : a)) }));
  const moveArc = (dir: -1 | 1) => arc && run(() => db().repos.sagas.update(s.id, { arcs: moveItem(s.arcs, arc.id, dir) }));
  const removeArc = async () => {
    if (!arc) return;
    if (b.adventures.length) {
      await confirmDialog({ title: 'No se puede quitar', message: 'El arco tiene aventuras: muévelas antes a otro arco (en la pantalla de cada aventura) o sácalas de la campaña.', confirm: 'Entendido' });
      return;
    }
    const ok = await confirmDialog({ title: `¿Quitar el arco «${arc.name}»?`, confirm: 'Quitar', danger: true });
    if (ok) void run(() => db().repos.sagas.update(s.id, { arcs: s.arcs.filter(a => a.id !== arc.id) }));
  };
  const move = (a: WithId<Adventure>, dir: -1 | 1) =>
    run(() => db().batch(reorder(b.adventures, a.id, dir).map(x => ({ op: 'update' as const, col: 'adventures' as const, id: x.id, data: { order: x.order } }))));
  /** Saca la aventura de la campaña: pasa a independiente (sus partidas no cambian). */
  const unassign = async (a: WithId<Adventure>) => {
    const ok = await confirmDialog({
      title: `¿Sacar «${a.name}» de la campaña?`,
      message: 'Pasa a ser una aventura independiente. No se borra nada: ni la aventura ni sus partidas.',
      confirm: 'Sacar de la campaña',
    });
    if (ok) void run(() => db().repos.adventures.update(a.id, placePatch(a, null, undefined, adventures.value)), 'Ahora es una aventura independiente');
  };
  // aventuras independientes del mismo juego que se pueden meter aquí
  const loose = adventures.value.filter(a => !a.sagaId && a.gameId === s.gameId);
  const addExisting = (id: string) => run(() => db().repos.adventures.update(id, {
    sagaId: s.id, ...(arc ? { arcId: arc.id } : {}), order: nextOrder(b.adventures),
  }));
  const loose2 = !arc && s.hasArcs; // aventuras cuyo arco ya no existe

  return (
    <section class="panel">
      {arc ? (
        <div class="arc-head">
          <span class="hentry-num" title="Orden del arco">{index + 1}</span>
          <TextInput class="input-title arc-name" value={arc.name} required ariaLabel="Nombre del arco" onCommit={v => saveArc({ name: v })} />
          <TextInput class="arc-desc" value={arc.description} placeholder="Descripción del arco (opcional): planteamiento, desarrollo, resolución…" ariaLabel="Descripción del arco" onCommit={v => saveArc({ description: v })} />
          <div class="row arc-tools">
            <IconButton icon="up" label="Subir el arco" disabled={index === 0} onClick={() => void moveArc(-1)} />
            <IconButton icon="down" label="Bajar el arco" disabled={index >= total - 1} onClick={() => void moveArc(1)} />
            <IconButton icon="trash" label={`Quitar el arco ${arc.name}`} danger onClick={() => void removeArc()} />
          </div>
        </div>
      ) : loose2 ? <h3 class="subhead" style={{ marginTop: '0' }}>Sin arco</h3> : null}

      {b.adventures.length === 0 ? <p class="muted small">Sin aventuras.</p> : (
        <div class="saga-advs">
          {b.adventures.map((a, i) => {
            const { cs, sum } = adventureStats(a.id);
            return (
              <div key={a.id} class="saga-adv">
                <span class="muted saga-num">{i + 1}</span>
                <div class="grow saga-adv-main">
                  <a href={adventureHref(a.id)} title="Abrir la aventura"><b>{a.name}</b></a>
                  <span class="muted small">
                    {[a.plannedHours != null ? `${fmtNum(a.plannedHours)} h previstas` : 'sin horas previstas',
                      cs.length ? plural(cs.length, 'partida', 'partidas') : 'sin partidas',
                      cs.length ? plural(sum.played, 'sesión jugada', 'sesiones jugadas') : '',
                      sum.withReal ? `${fmtHours(sum.real)} jugadas` : '',
                      sum.last ? `última ${fmtRelativeDay(sum.last)}` : ''].filter(Boolean).join(' · ')}
                  </span>
                  {cs.length > 0 && (
                    <div class="row wrap small" style={{ gap: '6px' }}>
                      {cs.map(c => {
                        const ss = sessionsOf(c.id).filter(x => x.status === 'played');
                        const min = ss.reduce((m, x) => m + (realMin(x) ?? 0), 0);
                        return (
                          <a key={c.id} href={href('partidas', c.id)} class={`chip ${CAMPAIGN_STATUS.find(x => x.id === c.status)?.tone === 'ok' ? 'chip-ok' : 'chip-muted'}`}
                            title={`Partida «${c.name}» · master ${playerName(c.masterId)}`}>
                            {c.groupId ? groupById(c.groupId)?.name ?? 'Grupo' : 'Sin grupo'} · {campaignStatusLabel(c.status).toLowerCase()} · {plural(ss.length, 'sesión', 'sesiones')}{min ? ` · ${fmtHours(min)}` : ''}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div class="row saga-adv-tools">
                  <IconButton icon="play" label={`Nueva partida de ${a.name}`} onClick={() => onPlay(a.id)} />
                  <IconButton icon="up" label={`Subir ${a.name}`} disabled={i === 0} onClick={() => void move(a, -1)} />
                  <IconButton icon="down" label={`Bajar ${a.name}`} disabled={i === b.adventures.length - 1} onClick={() => void move(a, 1)} />
                  <IconButton icon="unlink" label={`Sacar ${a.name} de la campaña`} onClick={() => void unassign(a)} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loose2 && (
        <div class="row wrap" style={{ marginTop: 'var(--sp-3)' }}>
          <button type="button" class="btn btn-sm" onClick={() => onNew(arc?.id)}><Icon name="plus" size={16} />Nueva aventura{arc ? ' en este arco' : ''}</button>
          {loose.length > 0 && (
            <select class="input input-sm" style={{ maxWidth: '320px' }} value="" aria-label={`Añadir una aventura independiente${arc ? ` al arco ${arc.name}` : ''}`}
              onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; if (v) void addExisting(v); }}>
              <option value="">Añadir una aventura independiente…</option>
              {loose.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </div>
      )}
    </section>
  );
}

function NewArc({ s }: { s: WithId<Saga> }) {
  const [name, setName] = useState('');
  const add = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    void run(() => db().repos.sagas.update(s.id, { arcs: [...s.arcs, newArc(name, s.arcs)] }), 'Arco añadido');
    setName('');
  };
  return (
    <form class="row wrap" style={{ marginTop: 'var(--sp-4)' }} onSubmit={add}>
      <input class="input" style={{ maxWidth: '420px' }} value={name} placeholder="Nombre del arco nuevo (p. ej. Libro 2 — …)" aria-label="Nombre del arco nuevo"
        onInput={e => setName((e.currentTarget as HTMLInputElement).value)} />
      <button class="btn" disabled={!name.trim()}><Icon name="plus" />Añadir arco</button>
    </form>
  );
}
