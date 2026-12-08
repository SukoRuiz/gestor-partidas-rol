/* Pantalla de una aventura (D71): sus cifras, sus datos (se guardan solos), dónde está (campaña y arco), los
 * enlaces y notas privados del master y sus partidas, con buscador y filtros. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Adventure, AdventureLink, AdventureNotes, Campaign, CampaignStatus, WithId } from '@/domain/types';
import { CAMPAIGN_STATUS, campaignStatusLabel, lastAndNext, newAdventure, progress, summarize } from '@/domain/campaigns';
import { placePatch, nextOrder } from '@/domain/sagas';
import { fmtDay, fmtHours, fmtNum, fmtPct, fmtRelativeDay, plural } from '@/domain/time';
import { matches } from '@/domain/text';
import { cleanLinks, cleanUrl, linkTitle } from '@/domain/privacy';
import {
  adventureById, adventures, db, gameById, games, groupById, hasMasterData, loaded, playerName, sagaById, sagas, sessions, sessionsOf,
} from '@/app/state';
import { href, navigate } from '@/app/router';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Kpi, KpiRow, Loading, PageHeader } from '@/ui/bits';
import { Field, NumberInput, TextInput } from '@/ui/form';
import { confirmDialog, done, errorText, run, toast } from '@/ui/feedback';
import { campaignsOfAdventure } from '@/features/campaigns/ops';
import { campaignsSorted, NewCampaignDialog } from '@/features/campaigns/CampaignsSection';
import { statsHref } from '@/features/stats/StatsSection';

export const NEW_ADVENTURE_NAME = 'Nueva aventura';

/** Dirección de la pantalla de una aventura. `fromGame`: se abre desde la pestaña Aventuras de su juego. */
export const adventureHref = (id: string, fromGame?: boolean) => href('aventuras', 'aventura', id, fromGame ? 'juego' : undefined);

/**
 * Crea una aventura (en una campaña y arco, si se dan: al final) y abre su pantalla para completarla,
 * con el nombre listo para escribir.
 */
export async function createAdventure(gameId: string, place?: { sagaId: string; arcId?: string }, fromGame?: boolean) {
  const saga = place ? sagaById(place.sagaId) : null;
  const block = saga ? adventures.value.filter(a => a.sagaId === saga.id && (!saga.hasArcs || a.arcId === place?.arcId)) : [];
  const data = newAdventure(gameId, NEW_ADVENTURE_NAME, undefined, saga ? { sagaId: saga.id, arcId: saga.hasArcs ? place?.arcId : undefined, order: nextOrder(block) } : {});
  const id = await run(() => db().repos.adventures.create(data));
  if (id) navigate('aventuras', 'aventura', id, fromGame ? 'juego' : undefined);
}

/** Partidas de una aventura y el resumen de sus sesiones. */
export function adventureStats(adventureId: string) {
  const cs = campaignsOfAdventure(adventureId);
  const ids = new Set(cs.map(c => c.id));
  const sum = summarize(sessions.value.filter(s => ids.has(s.campaignId)));
  return { cs, sum, groups: new Set(cs.map(c => c.groupId || '')).size };
}

export function AdventurePage({ id, fromGame }: { id: string; fromGame?: boolean }) {
  const [playing, setPlaying] = useState(false);
  if (!loaded.value.adventures || !loaded.value.sagas || !loaded.value.campaigns || !loaded.value.sessions) return <Loading />;
  const a = adventureById(id);
  if (!a) return <div class="panel"><Empty icon="campaigns" title="Esta aventura no existe"><a href={href('aventuras')}>Volver a las aventuras</a></Empty></div>;
  const g = gameById(a.gameId);
  const saga = a.sagaId ? sagaById(a.sagaId) : null;
  const arc = saga?.hasArcs && a.arcId ? saga.arcs.find(x => x.id === a.arcId) ?? null : null;
  const back = fromGame ? href('juegos', a.gameId, 'aventuras') : saga ? href('aventuras', 'campana', saga.id) : href('aventuras');
  const { cs, sum, groups } = adventureStats(a.id);

  const remove = async () => {
    if (cs.length) {
      await confirmDialog({ title: 'No se puede borrar', message: `La ${cs.length === 1 ? 'usa la partida' : 'usan las partidas'} ${cs.map(c => `«${c.name}»`).join(', ')}.`, confirm: 'Entendido' });
      return;
    }
    const ok = await confirmDialog({ title: `¿Borrar «${a.name}»?`, message: 'Se borran también sus enlaces y notas de master. No se puede deshacer.', confirm: 'Borrar aventura', danger: true });
    if (ok && await done(() => db().batch([
      { op: 'delete', col: 'adventures', id: a.id },
      { op: 'delete', col: 'adventureNotes', id: a.id },
    ]), 'Aventura borrada')) location.hash = back;
  };

  return (
    <>
      <PageHeader back={back} title={a.name}
        chips={<>
          {g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}
          {saga
            ? <a class="chip" href={href('aventuras', 'campana', saga.id)} title="Abrir la campaña"><Icon name="book" size={14} />{saga.name}{arc ? ` › ${arc.name}` : ''}</a>
            : <Chip tone="muted">Aventura independiente</Chip>}
        </>}
        sub={a.source || undefined}
        actions={<>
          {cs.length > 0 && <a class="btn btn-ghost" href={statsHref('aventura', a.id)}><Icon name="stats" size={16} />Estadísticas</a>}
          <button class="btn btn-primary" onClick={() => setPlaying(true)}><Icon name="plus" />Nueva partida</button>
          <IconButton icon="trash" label="Borrar aventura" danger onClick={() => void remove()} />
        </>} />

      <KpiRow>
        <Kpi label="Partidas" value={cs.length}
          sub={CAMPAIGN_STATUS.map(st => [st, cs.filter(c => c.status === st.id).length] as const).filter(([, n]) => n).map(([st, n]) => `${n} ${st.label.toLowerCase()}`).join(' · ') || 'ninguna todavía'} />
        <Kpi label="Grupos" value={groups} sub={groups ? (groups === 1 ? 'la juega' : 'la juegan') : '—'} />
        <Kpi label="Sesiones jugadas" value={sum.played} sub={sum.upcoming.length ? plural(sum.upcoming.length, 'planificada', 'planificadas') : undefined} />
        <Kpi label="Horas jugadas" value={fmtHours(sum.withReal ? sum.real : null)} sub={a.plannedHours ? `previstas ${fmtNum(a.plannedHours)} h por partida` : 'sin horas previstas'} />
        <Kpi label="Asistencia" value={fmtPct(sum.attendance)} />
        <Kpi label="Última sesión" value={sum.last ? fmtDay(sum.last) : '—'} sub={sum.last ? fmtRelativeDay(sum.last) : undefined} />
      </KpiRow>

      <div class="grid">
        <DataPanel a={a} hasCampaigns={cs.length > 0} />
        <PrivatePanel id={a.id} />
      </div>

      <CampaignsPanel cs={cs} onNew={() => setPlaying(true)} />

      {playing && <NewCampaignDialog gameId={a.gameId} groupId="" adventureId={a.id} onClose={() => setPlaying(false)} />}
    </>
  );
}

/** Datos de la aventura: se guardan al salir de cada campo. */
function DataPanel({ a, hasCampaigns }: { a: WithId<Adventure>; hasCampaigns: boolean }) {
  const save = (patch: Partial<Data<Adventure>>) => run(() => db().repos.adventures.update(a.id, patch));
  const gameSagas = sagas.value.filter(s => s.gameId === a.gameId);
  const saga = a.sagaId ? sagaById(a.sagaId) : null;
  const setSaga = (sagaId: string) => {
    const s = sagaId ? sagaById(sagaId) : null;
    void save(placePatch(a, s, s?.hasArcs ? s.arcs.at(-1)?.id : undefined, adventures.value));
  };
  return (
    <section class="panel c6">
      <h2>Datos de la aventura</h2>
      <div class="form">
        <Field label="Nombre" wide>
          <TextInput value={a.name} required autoFocus={a.name === NEW_ADVENTURE_NAME} ariaLabel="Nombre" onCommit={v => save({ name: v })} />
        </Field>
        <Field label="Juego" hint={hasCampaigns ? 'Tiene partidas: ya no se puede cambiar de juego' : undefined}>
          <select class="input" value={a.gameId} disabled={hasCampaigns}
            onChange={e => void save({ gameId: (e.currentTarget as HTMLSelectElement).value, sagaId: undefined, arcId: undefined, order: undefined })}>
            {games.value.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="Horas previstas" hint="Las de una partida entera: con ellas se mide su avance">
          <NumberInput value={a.plannedHours} placeholder="p. ej. 40" ariaLabel="Horas previstas" onCommit={v => save({ plannedHours: v })} />
        </Field>
        <Field label="Campaña">
          <div class="row">
            <select class="input" value={a.sagaId ?? ''} onChange={e => setSaga((e.currentTarget as HTMLSelectElement).value)}>
              <option value="">— Aventura independiente —</option>
              {gameSagas.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {saga && <a class="icon-btn" href={href('aventuras', 'campana', saga.id)} title={`Abrir la campaña ${saga.name}`} aria-label="Abrir la campaña"><Icon name="book" size={18} /></a>}
          </div>
        </Field>
        {saga?.hasArcs && (
          <Field label="Arco narrativo">
            <select class="input" value={a.arcId ?? ''} onChange={e => void save(placePatch(a, saga, (e.currentTarget as HTMLSelectElement).value || undefined, adventures.value))}>
              {!saga.arcs.length && <option value="">La campaña aún no tiene arcos</option>}
              {saga.arcs.length > 0 && !saga.arcs.some(x => x.id === a.arcId) && <option value="">— Sin arco —</option>}
              {saga.arcs.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Fuente" wide><TextInput value={a.source} placeholder="Libro, editorial, autor o enlace" onCommit={v => save({ source: v })} /></Field>
        <Field label="Descripción" wide>
          <TextInput multiline rows={4} value={a.description} placeholder="De qué va, ambientación, gancho…" onCommit={v => save({ description: v })} />
        </Field>
      </div>
    </section>
  );
}

/** Enlaces y notas de la aventura que solo ven los masters (se guardan solos). */
function PrivatePanel({ id }: { id: string }) {
  const can = hasMasterData.value;
  const [n, setN] = useState<AdventureNotes | null>(null);
  // lo último guardado (sin esperar a la base de datos): así dos cambios seguidos no se pisan
  const latest = useRef<AdventureNotes | null>(null);
  useEffect(() => {
    if (!can) return;
    setN(null);
    return db().repos.adventureNotes.watchOne(id, d => {
      const v = { notes: d?.notes ?? '', links: d?.links ?? [] };
      latest.current = v;
      setN(v);
    }, e => toast(errorText(e), 'error'));
  }, [id, can]);
  if (!can) {
    return (
      <section class="panel c6">
        <h2><Icon name="lock" size={18} />Solo masters</h2>
        <p class="muted small" style={{ margin: '0' }}>Los enlaces y las notas de la aventura solo los ven los masters (el admin, si un master le da acceso en Ajustes).</p>
      </section>
    );
  }
  const save = (patch: Partial<AdventureNotes>) => {
    const next = { ...(latest.current ?? { notes: '', links: [] }), ...patch };
    next.links = cleanLinks(next.links);
    latest.current = next;
    setN(next);
    return run(() => db().repos.adventureNotes.set(id, next));
  };
  return (
    <section class="panel panel-secret c6">
      <h2><Icon name="lock" size={18} />Solo masters</h2>
      {!n ? <p class="muted small">Cargando…</p> : (
        <div class="stack">
          <LinksEditor links={n.links} onChange={links => void save({ links })} />
          <Field label="Notas de master" wide>
            <TextInput multiline rows={5} value={n.notes} placeholder="Preparación, cambios, ideas…" ariaLabel="Notas de master" onCommit={v => save({ notes: v })} />
          </Field>
          <p class="muted small" style={{ margin: '0' }}>Ni los jugadores ni el admin los ven (salvo que un master le dé acceso al admin).</p>
        </div>
      )}
    </section>
  );
}

/** Enlaces a los documentos de la aventura: se abren en otra pestaña; se añaden, cambian y quitan. */
function LinksEditor({ links, onChange }: { links: AdventureLink[]; onChange: (l: AdventureLink[]) => void }) {
  const [url, setUrl] = useState('');
  const [desc, setDesc] = useState('');
  const clean = cleanUrl(url);
  const bad = !!url.trim() && !clean;
  const add = () => {
    if (!clean) return;
    onChange([...links, { url: clean, description: desc.trim() }]);
    setUrl(''); setDesc('');
  };
  const patch = (i: number, p: Partial<AdventureLink>) => onChange(links.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  return (
    <div class="links">
      <span class="field-label">Enlaces</span>
      {links.length === 0 && <p class="muted small" style={{ margin: '0' }}>Aún no hay enlaces: documentos donde preparas la partida (Google Docs, webs de preparación…).</p>}
      {links.map((l, i) => {
        const ok = cleanUrl(l.url);
        return (
          <div key={`${i}-${l.url}`} class="link-row">
            {ok
              ? <a class="icon-btn" href={ok} target="_blank" rel="noopener noreferrer" title={`Abrir «${linkTitle(l)}» en otra pestaña`} aria-label={`Abrir ${linkTitle(l)}`}><Icon name="external" size={18} /></a>
              : <span class="icon-btn" title="Enlace no válido"><Icon name="close" size={18} /></span>}
            <TextInput value={l.description} placeholder="Descripción" ariaLabel="Descripción del enlace" onCommit={v => patch(i, { description: v })} />
            <TextInput class="input-mono" value={l.url} placeholder="https://…" ariaLabel="Dirección del enlace" required
              onCommit={v => { const c = cleanUrl(v); if (c) patch(i, { url: c }); else toast('Solo se admiten enlaces web (http o https).', 'error'); }} />
            <IconButton icon="trash" label={`Quitar el enlace ${linkTitle(l)}`} danger onClick={() => onChange(links.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      <div class="link-row link-new">
        <span class="icon-btn" aria-hidden="true"><Icon name="link" size={18} /></span>
        <input class="input" value={desc} placeholder="Descripción (p. ej. Guion de la sesión)" aria-label="Descripción del enlace nuevo"
          onInput={e => setDesc((e.currentTarget as HTMLInputElement).value)} onKeyDown={enter} />
        <input class={`input input-mono${bad ? ' input-bad' : ''}`} value={url} placeholder="https://docs.google.com/…" aria-label="Dirección del enlace nuevo"
          onInput={e => setUrl((e.currentTarget as HTMLInputElement).value)} onKeyDown={enter} />
        <button type="button" class="btn btn-sm" disabled={!clean} onClick={add}><Icon name="plus" size={16} />Añadir</button>
      </div>
      {bad && <span class="form-error">Solo se admiten enlaces web (http o https).</span>}
    </div>
  );
}

/** Partidas de la aventura, en tarjetas pequeñas, con buscador y filtros por grupo y estado. */
function CampaignsPanel({ cs, onNew }: { cs: WithId<Campaign>[]; onNew: () => void }) {
  const [q, setQ] = useState('');
  const [fGroup, setGroup] = useState<string | null>(null);
  const [fStatus, setStatus] = useState<'' | CampaignStatus>('');
  const ids = new Set(cs.map(c => c.id));
  const sorted = campaignsSorted().filter(c => ids.has(c.id));
  const groupIds = [...new Set(cs.map(c => c.groupId || ''))];
  const list = sorted.filter(c => (fGroup == null || (c.groupId || '') === fGroup) && (!fStatus || c.status === fStatus)
    && (!q || matches(`${c.name} ${groupById(c.groupId)?.name ?? ''} ${playerName(c.masterId)}`, q)));
  return (
    <section style={{ marginTop: 'var(--sp-5)' }}>
      <h2 class="section-title"><Icon name="campaigns" />Partidas de la aventura</h2>
      {cs.length === 0 ? (
        <div class="panel"><Empty icon="campaigns" title="Nadie la ha jugado todavía">
          <button class="btn btn-sm" onClick={onNew}><Icon name="plus" size={16} />Crear la primera partida</button>
        </Empty></div>
      ) : (
        <>
          <div class="row wrap filters">
            <input class="input filter-search" type="search" placeholder="Buscar partida, grupo o master" aria-label="Buscar partidas de la aventura" value={q}
              onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
            {groupIds.length > 1 && (
              <select class="input" aria-label="Grupo" value={fGroup ?? '*'} onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; setGroup(v === '*' ? null : v); }}>
                <option value="*">Todos los grupos</option>
                {groupIds.map(k => <option key={k} value={k}>{k ? groupById(k)?.name ?? '(grupo borrado)' : 'Sin grupo'}</option>)}
              </select>
            )}
            <select class="input" aria-label="Estado" value={fStatus} onChange={e => setStatus((e.currentTarget as HTMLSelectElement).value as CampaignStatus)}>
              <option value="">Todos los estados</option>
              {CAMPAIGN_STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          {list.length === 0 ? <div class="panel"><p class="muted" style={{ margin: '0' }}>Ninguna partida coincide.</p></div>
            : <div class="mini-cards">{list.map(c => <CampaignMini key={c.id} c={c} />)}</div>}
        </>
      )}
    </section>
  );
}

/** Tarjeta pequeña de una partida: grupo, master, estado, sesiones, horas y avance. */
export function CampaignMini({ c }: { c: WithId<Campaign> }) {
  const adv = adventureById(c.adventureId);
  const ss = sessionsOf(c.id);
  const pr = progress(c, adv, ss);
  const { last, next } = lastAndNext(ss);
  const tone = CAMPAIGN_STATUS.find(s => s.id === c.status)?.tone;
  const group = groupById(c.groupId);
  return (
    <a class="mini-card" href={href('partidas', c.id)} style={{ borderLeftColor: gameById(c.gameId)?.color }}>
      <div class="row between" style={{ alignItems: 'flex-start' }}>
        <b>{c.name}</b>
        <Chip tone={tone}>{campaignStatusLabel(c.status)}</Chip>
      </div>
      <span class="muted small">{group ? group.name : 'Sin grupo'} · master {playerName(c.masterId)} · {plural(c.members.length, 'jugador', 'jugadores')}</span>
      {pr.target != null && <div class="prog prog-thin" title={`${fmtPct(pr.pct)} de las horas previstas`}><i style={{ width: `${Math.min(1, pr.pct ?? 0) * 100}%` }} /></div>}
      <span class="small">
        {plural(pr.sum.played, 'sesión', 'sesiones')} · {fmtHours(pr.sum.withReal ? pr.real : null)}{pr.target != null ? ` de ${fmtHours(pr.target)}` : ''}
        {next ? <span class="gold"> · próxima {fmtDay(next.date)}</span> : last ? <span class="muted"> · última {fmtRelativeDay(last)}</span> : null}
      </span>
    </a>
  );
}
