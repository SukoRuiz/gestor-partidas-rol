import { authUser, campaignById, campaigns, gameById, games, groupById, groups, isStaff, playerName, players, sessions } from '@/app/state';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip } from '@/ui/bits';
import { bySessionDate, summarize } from '@/domain/campaigns';
import { fmtDate, fmtHours, fmtPct, fmtRelativeDay, today } from '@/domain/time';
import { CampaignCard, campaignsSorted } from '@/features/campaigns/CampaignsSection';

export function HomePage() {
  const name = authUser.value?.name.split(' ')[0] ?? '';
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

      {upcoming.length > 0 && (
        <section class="panel">
          <h2><Icon name="campaigns" />Próximas sesiones</h2>
          <div class="items">
            {upcoming.map(s => {
              const c = campaignById(s.campaignId);
              const g = c ? gameById(c.gameId) : null;
              return (
                <a key={s.id} class="item" href={href('partidas', s.campaignId)}>
                  <span class="date-box" style={{ background: g?.color }}><small>{fmtDate(s.date, { weekday: 'short' })}</small>{fmtDate(s.date, { day: 'numeric', month: 'short' })}</span>
                  <span class="item-text">
                    <b>{c?.name ?? 'Partida'}</b>
                    <span>{[fmtRelativeDay(s.date, now), s.actualStart || c?.defaultStartTime, c && groupById(c.groupId)?.name, c && `master ${playerName(c.masterId)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                </a>
              );
            })}
          </div>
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

function PlayerHome({ name }: { name: string }) {
  return (
    <section class="panel stack" style={{ alignItems: 'center', textAlign: 'center', padding: 'var(--sp-7)' }}>
      <img src="./icons/icon.svg" alt="" width={96} height={96} />
      <h1>Hola, {name}</h1>
      <p class="muted">Aquí verás tus fichas, tus partidas y tus sesiones.<br />Esta parte de la web todavía se está preparando.</p>
    </section>
  );
}
