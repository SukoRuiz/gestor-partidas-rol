import { authUser, games, groups, isStaff, players } from '@/app/state';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip } from '@/ui/bits';

export function HomePage() {
  const name = authUser.value?.name.split(' ')[0] ?? '';
  if (!isStaff.value) return <PlayerHome name={name} />;

  const activeGames = games.value.filter(g => g.active);
  const activePlayers = players.value.filter(p => p.active);
  return (
    <div class="stack">
      <section class="panel row wrap" style={{ gap: 'var(--sp-5)', background: 'linear-gradient(120deg, var(--c-panel-2), var(--c-panel))' }}>
        <img src="./icons/icon.svg" alt="" width={84} height={84} />
        <div class="grow">
          <h1>Hola, {name}</h1>
          <div class="muted">Partidas, sesiones, fichas y estadísticas irán apareciendo aquí en las próximas fases.</div>
        </div>
        <div class="row wrap">
          <a class="btn" href={href('jugadores')}><Icon name="players" />Jugadores</a>
          <a class="btn btn-primary" href={href('juegos')}><Icon name="games" />Juegos</a>
        </div>
      </section>

      <div class="grid">
        <a class="panel kpi c4" href={href('juegos')}><small>Juegos</small><b>{activeGames.length}</b><span class="muted">{games.value.length - activeGames.length ? `y ${games.value.length - activeGames.length} inactivos` : 'activos'}</span></a>
        <a class="panel kpi c4" href={href('jugadores')}><small>Jugadores</small><b>{activePlayers.length}</b><span class="muted">activos</span></a>
        <a class="panel kpi c4" href={href('grupos')}><small>Grupos</small><b>{groups.value.length}</b><span class="muted">de jugadores</span></a>
      </div>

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
