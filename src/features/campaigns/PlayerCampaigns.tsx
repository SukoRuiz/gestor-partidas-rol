/* Partidas de un jugador (como jugador o como master), con su asistencia y sus horas. */
import { byPlayer, campaignStatusLabel } from '@/domain/campaigns';
import { fmtDay, fmtHours, fmtPct, fmtRelativeDay } from '@/domain/time';
import { characterLabel } from '@/domain/characters';
import { characterById, gameById, sessions } from '@/app/state';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip } from '@/ui/bits';
import { campaignsSorted } from './CampaignsSection';
import { statsHref } from '@/features/stats/StatsSection';

export function PlayerCampaigns({ playerId }: { playerId: string }) {
  const mine = sessions.value.filter(s => playerId in (s.attendance ?? {}));
  const total = byPlayer(mine).find(e => e.playerId === playerId);
  const list = campaignsSorted().filter(c => c.masterId === playerId || c.members.some(m => m.playerId === playerId) || mine.some(s => s.campaignId === c.id));
  return (
    <section class="panel">
      <div class="row between wrap">
        <h2><Icon name="campaigns" />Partidas</h2>
        {list.length > 0 && <a class="btn btn-ghost" href={statsHref('jugador', playerId)}><Icon name="stats" size={16} />Estadísticas</a>}
      </div>
      <div class="mini-kpis">
        <div><small>Sesiones jugadas</small><b>{total?.pres ?? 0}</b><span class="muted small">{total ? `de ${total.conv} convocadas` : 'ninguna todavía'}</span></div>
        <div><small>Asistencia</small><b>{fmtPct(total?.pct)}</b></div>
        <div><small>Horas jugadas</small><b>{fmtHours(total ? total.real : null)}</b></div>
        <div><small>Última sesión</small><b>{total?.last ? fmtDay(total.last) : '—'}</b>{total?.last && <span class="muted small">{fmtRelativeDay(total.last)}</span>}</div>
      </div>
      {list.length === 0 ? <p class="muted">No juega ni dirige ninguna partida.</p> : (
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Partida</th><th>Papel</th><th>Personaje</th><th class="num">Asistencia</th><th class="num">Horas</th></tr></thead>
            <tbody>
              {list.map(c => {
                const g = gameById(c.gameId);
                const e = byPlayer(mine.filter(s => s.campaignId === c.id)).find(x => x.playerId === playerId);
                const m = c.members.find(x => x.playerId === playerId);
                const ch = m?.characterId ? characterById(m.characterId) : null;
                return (
                  <tr key={c.id}>
                    <td>
                      <a href={href('partidas', c.id)}><b>{c.name}</b></a>{' '}
                      {g && <Chip color={g.color}>{g.shortName || g.name}</Chip>}{' '}
                      {c.status !== 'active' && <span class={`small ${c.status === 'paused' ? 'bad' : 'muted'}`}>{campaignStatusLabel(c.status)}</span>}
                    </td>
                    <td>{c.masterId === playerId ? 'Master' : m ? 'Jugador' : 'Invitado'}</td>
                    <td>{ch ? <a href={href('fichas', ch.id, 'partida', c.id)}>{characterLabel(ch)}</a> : <span class="muted">—</span>}</td>
                    <td class="num">{e ? `${e.pres}/${e.conv} · ${fmtPct(e.pct)}` : '—'}</td>
                    <td class="num">{fmtHours(e ? e.real : null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
