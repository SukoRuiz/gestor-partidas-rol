import { campaignById, campaigns, characters, gameById, games, groupById, groups, hasMasterData, isStaff, loaded, me, myName, myRatings, playerName, players, ratingComments, sessions } from '@/app/state';
import { pendingRatings, unreadComments } from '@/domain/ratings';
import { later } from '@/features/ratings/Ratings';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip } from '@/ui/bits';
import { byPlayer, bySessionDate, summarize } from '@/domain/campaigns';
import { characterLabel } from '@/domain/characters';
import type { Session, WithId } from '@/domain/types';
import { fmtDate, fmtDay, fmtHours, fmtPct, fmtRelativeDay, plural, today } from '@/domain/time';
import { CampaignCard, campaignsSorted } from '@/features/campaigns/CampaignsSection';
import { CharacterRow } from '@/features/characters/CharactersSection';
import { campaignsWithCharacter } from '@/features/campaigns/ops';

export function HomePage() {
  const name = myName.value.split(' ')[0] ?? '';
  if (!isStaff.value) return <PlayerHome name={name} />;

  const activeGames = games.value.filter(g => g.active);
  const activePlayers = players.value.filter(p => p.active);
  const now = today();
  const upcoming = sessions.value.filter(s => s.status === 'planned' && s.date >= now).sort(bySessionDate).slice(0, 6);
  const active = campaignsSorted().filter(c => c.status === 'active');
  const year = now.slice(0, 4);
  const yearSum = summarize(sessions.value.filter(s => s.date.startsWith(year)));
  const nextOne = upcoming[0];
  const nextCampaign = nextOne ? campaignById(nextOne.campaignId) : null;
  return (
    <div class="stack">
      <section class="panel row wrap" style={{ gap: 'var(--sp-5)', background: 'linear-gradient(120deg, var(--c-panel-2), var(--c-panel))' }}>
        <img src="./icons/icon.svg" alt="" width={84} height={84} />
        <div class="grow">
          <h1>Hola, {name}</h1>
          <div class="muted">
            {nextOne && nextCampaign
              ? <>Próxima sesión: <b class="text">{nextCampaign.name}</b>, {fmtRelativeDay(nextOne.date, now)}{nextOne.actualStart || nextCampaign.defaultStartTime ? ` a las ${nextOne.actualStart || nextCampaign.defaultStartTime}` : ''}.</>
              : active.length ? `${active.length} ${active.length === 1 ? 'partida activa' : 'partidas activas'}, sin sesiones planificadas.` : 'Sin partidas activas.'}
          </div>
        </div>
        <div class="row wrap">
          <a class="btn" href={href('fichas')}><Icon name="sheets" />Fichas</a>
          <a class="btn btn-primary" href={href('partidas')}><Icon name="campaigns" />Partidas</a>
        </div>
      </section>

      <div class="grid">
        <a class="panel kpi c3" href={href('partidas')}><small>Partidas</small><b>{active.length}</b><span class="muted">activas de {campaigns.value.length}</span></a>
        <div class="panel kpi c3"><small>Horas en {year}</small><b>{fmtHours(yearSum.real)}</b><span class="muted">{yearSum.played} {yearSum.played === 1 ? 'sesión' : 'sesiones'}</span></div>
        <div class="panel kpi c3"><small>Asistencia en {year}</small><b>{fmtPct(yearSum.attendance)}</b><span class="muted">{yearSum.convocations ? `${yearSum.presences} de ${yearSum.convocations}` : 'sin datos'}</span></div>
        <a class="panel kpi c3" href={href('jugadores')}><small>Jugadores</small><b>{activePlayers.length}</b><span class="muted">activos · {groups.value.length} {groups.value.length === 1 ? 'grupo' : 'grupos'}</span></a>
      </div>

      <UnreadComments />

      {upcoming.length > 0 && (
        <section class="panel">
          <h2><Icon name="campaigns" />Próximas sesiones</h2>
          <UpcomingList list={upcoming} now={now} />
        </section>
      )}

      {active.length > 0 && (
        <section>
          <h2 class="section-title"><Icon name="campaigns" />Partidas activas</h2>
          <div class="cards cards-wide">{active.map(c => <CampaignCard key={c.id} c={c} />)}</div>
        </section>
      )}

      {activeGames.length > 0 && (
        <section class="panel">
          <h2><Icon name="games" />Juegos</h2>
          <div class="items">
            {activeGames.map(g => (
              <a key={g.id} class="item" href={href('juegos', g.id)}>
                <span class="avatar" style={{ width: '40px', height: '40px', background: g.color }}>{(g.shortName || g.name)[0]}</span>
                <span class="item-text"><b>{g.name}</b><span>{g.fields.length} campos de ficha</span></span>
                <Chip color={g.color}>{g.shortName || g.name}</Chip>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Próximas sesiones (comunes al inicio del admin/master y del jugador). */
function UpcomingList({ list, now, playerId }: { list: WithId<Session>[]; now: string; playerId?: string }) {
  return (
    <div class="items">
      {list.map(s => {
        const c = campaignById(s.campaignId);
        const g = c ? gameById(c.gameId) : null;
        const mine = playerId ? c?.members.find(m => m.playerId === playerId) : undefined;
        return (
          <a key={s.id} class="item" href={href('partidas', s.campaignId)}>
            <span class="date-box" style={{ background: g?.color }}><small>{fmtDate(s.date, { weekday: 'short' })}</small>{fmtDate(s.date, { day: 'numeric', month: 'short' })}</span>
            <span class="item-text">
              <b>{c?.name ?? 'Partida'}</b>
              <span>{[fmtRelativeDay(s.date, now), s.actualStart || c?.defaultStartTime, mine?.characterName && `con ${mine.characterName}`,
                !playerId && c && groupById(c.groupId)?.name, c && `master ${playerName(c.masterId)}`].filter(Boolean).join(' · ')}</span>
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** Inicio del jugador: lo suyo (las reglas ya solo le dejan leer sus fichas, partidas y sesiones). */
function PlayerHome({ name }: { name: string }) {
  const pid = me.value?.playerId ?? '';
  const now = today();
  const year = now.slice(0, 4);
  const upcoming = sessions.value.filter(s => s.status === 'planned' && s.date >= now).sort(bySessionDate).slice(0, 6);
  const nextOne = upcoming[0];
  const nextCampaign = nextOne ? campaignById(nextOne.campaignId) : null;
  const all = campaignsSorted();
  const active = all.filter(c => c.status === 'active');
  const order = (st: string) => (st === 'active' ? 0 : 1);
  const mine = characters.value.filter(ch => ch.playerId === pid)
    .sort((a, b) => order(a.status) - order(b.status) || characterLabel(a).localeCompare(characterLabel(b), 'es'));
  const total = byPlayer(sessions.value).find(e => e.playerId === pid);
  const inYear = byPlayer(sessions.value.filter(s => s.date.startsWith(year))).find(e => e.playerId === pid);
  return (
    <div class="stack">
      <section class="panel row wrap" style={{ gap: 'var(--sp-5)', background: 'linear-gradient(120deg, var(--c-panel-2), var(--c-panel))' }}>
        <img src="./icons/icon.svg" alt="" width={84} height={84} />
        <div class="grow">
          <h1>Hola, {name}</h1>
          <div class="muted">
            {nextOne && nextCampaign
              ? <>Próxima sesión: <b class="text">{nextCampaign.name}</b>, {fmtRelativeDay(nextOne.date, now)}{nextOne.actualStart || nextCampaign.defaultStartTime ? ` a las ${nextOne.actualStart || nextCampaign.defaultStartTime}` : ''}.</>
              : active.length ? `Juegas en ${plural(active.length, 'partida activa', 'partidas activas')}, sin sesiones planificadas.` : 'Ahora mismo no juegas en ninguna partida activa.'}
          </div>
        </div>
        <div class="row wrap">
          <a class="btn" href={href('fichas')}><Icon name="sheets" />Mis fichas</a>
          <a class="btn btn-primary" href={href('partidas')}><Icon name="campaigns" />Mis partidas</a>
        </div>
      </section>

      <PendingRatings playerId={pid} />

      <div class="grid">
        <a class="panel kpi c3" href={href('estadisticas')}><small>Sesiones jugadas</small><b>{total?.pres ?? 0}</b><span class="muted">{total ? `de ${total.conv} convocadas` : 'ninguna todavía'}</span></a>
        <a class="panel kpi c3" href={href('estadisticas')}><small>Horas jugadas</small><b>{fmtHours(total ? total.real : null)}</b><span class="muted">{inYear ? `${fmtHours(inYear.real)} en ${year}` : `ninguna en ${year}`}</span></a>
        <a class="panel kpi c3" href={href('estadisticas')}><small>Asistencia</small><b>{fmtPct(total?.pct)}</b><span class="muted">{total?.last ? `última: ${fmtDay(total.last)}` : 'sin sesiones'}</span></a>
        <a class="panel kpi c3" href={href('fichas')}><small>Fichas</small><b>{mine.filter(ch => ch.status === 'active').length}</b><span class="muted">{mine.length === 1 ? 'activa · 1 en total' : `activas · ${mine.length} en total`}</span></a>
      </div>

      {upcoming.length > 0 && (
        <section class="panel">
          <h2><Icon name="campaigns" />Próximas sesiones</h2>
          <UpcomingList list={upcoming} now={now} playerId={pid} />
        </section>
      )}

      <section class="panel">
        <h2><Icon name="sheets" />Tus fichas</h2>
        {mine.length === 0 ? <p class="muted">Todavía no tienes fichas. Te las crea el master.</p> : (
          <div class="clist">
            {mine.map(ch => {
              const cs = campaignsWithCharacter(ch.id);
              return <CharacterRow key={ch.id} c={ch} showGame sub={cs.length ? cs.map(x => x.name).join(', ') : 'Sin partida'} />;
            })}
          </div>
        )}
      </section>

      <section>
        <h2 class="section-title"><Icon name="campaigns" />Tus partidas activas</h2>
        {active.length === 0
          ? <div class="panel"><p class="muted">{all.length ? <>Ninguna activa. <a href={href('partidas')}>Ver todas tus partidas</a></> : 'Todavía no juegas en ninguna partida.'}</p></div>
          : <div class="cards cards-wide">{active.map(c => <CampaignCard key={c.id} c={c} />)}</div>}
      </section>
    </div>
  );
}

/** Inicio del jugador: partidas terminadas que aún puede valorar (D67). */
function PendingRatings({ playerId }: { playerId: string }) {
  if (!loaded.value.ratings) return null;
  const list = pendingRatings(campaignsSorted(), myRatings.value, playerId);
  if (!list.length) return null;
  return (
    <section class="panel">
      <h2><Icon name="star" />Partidas por valorar</h2>
      <p class="muted small">Tu nota es anónima. Es opcional: si lo dejas para otro momento, lo puedes hacer después desde la partida.</p>
      <div class="items">
        {list.map(c => (
          <div key={c.id} class="item">
            <span class="item-text"><b>{c.name}</b><span>Terminada · master {playerName(c.masterId)}</span></span>
            <a class="btn btn-sm btn-primary" href={href('partidas', c.id, 'valoracion')}>Valorar</a>
            <button class="btn btn-sm" onClick={() => void later(c)}>Votar en otro momento</button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Inicio del master: comentarios de valoración sin leer (D67). */
function UnreadComments() {
  if (!hasMasterData.value) return null;
  const unread = unreadComments(ratingComments.value);
  if (!unread.length) return null;
  const byCampaign = new Map<string, number>();
  for (const x of unread) byCampaign.set(x.campaignId, (byCampaign.get(x.campaignId) ?? 0) + 1);
  return (
    <section class="panel">
      <h2><Icon name="chat" />Comentarios sin leer</h2>
      <div class="items">
        {[...byCampaign].map(([cid, n]) => (
          <a key={cid} class="item" href={href('partidas', cid, 'valoracion')}>
            <span class="item-text"><b>{campaignById(cid)?.name ?? 'Partida'}</b><span>{plural(n, 'comentario nuevo', 'comentarios nuevos')} de valoración</span></span>
            <Icon name="right" />
          </a>
        ))}
      </div>
    </section>
  );
}
