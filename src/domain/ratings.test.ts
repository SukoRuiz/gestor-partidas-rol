import { describe, expect, it } from 'vitest';
import type { Campaign, WithId } from './types';
import { newCampaign } from './campaigns';
import { average, canRate, nextTotals, pendingRatings, ratingId, unreadComments, validScore } from './ratings';

const camp = (id: string, extra: Partial<Campaign> = {}): WithId<Campaign> => ({
  id, ...newCampaign({ name: id, gameId: 'g', adventureId: 'a', groupId: '', masterId: 'm', members: [] }), ...extra,
});

describe('valoración de partidas (D67)', () => {
  it('vota quien vino a alguna sesión, con la partida terminada', () => {
    expect(canRate({ status: 'finished', attendedIds: ['p1'] }, 'p1')).toBe(true);
    expect(canRate({ status: 'active', attendedIds: ['p1'] }, 'p1')).toBe(false);
    expect(canRate({ status: 'finished', attendedIds: ['p2'] }, 'p1')).toBe(false);
    expect(canRate({ status: 'finished' }, 'p1')).toBe(false);
    expect(canRate({ status: 'finished', attendedIds: ['p1'] }, undefined)).toBe(false);
  });

  it('notas válidas: enteros de 0 a 10', () => {
    expect([0, 1, 10].every(validScore)).toBe(true);
    expect([-1, 11, 5.5].some(validScore)).toBe(false);
  });

  it('la suma y el número de votos cuadran con cada cambio', () => {
    let t = nextTotals(null, 0, 8);
    expect(t).toEqual({ sum: 8, count: 1 });
    t = nextTotals(t, 0, 6);
    expect(t).toEqual({ sum: 14, count: 2 });
    t = nextTotals(t, 8, 9); // cambia su nota
    expect(t).toEqual({ sum: 15, count: 2 });
    t = nextTotals(t, 6, 0); // la quita
    expect(t).toEqual({ sum: 9, count: 1 });
    expect(average(t)).toBe(9);
    expect(average({ sum: 0, count: 0 })).toBeNull();
    expect(ratingId('k1', 'p1')).toBe('k1__p1');
  });

  it('pendientes: terminadas en las que vino, sin nota ni «otro momento»', () => {
    const cs = [
      camp('k1', { status: 'finished', attendedIds: ['p1'] }),
      camp('k2', { status: 'finished', attendedIds: ['p1'] }),
      camp('k3', { status: 'finished', attendedIds: ['p1'] }),
      camp('k4', { status: 'active', attendedIds: ['p1'] }),
      camp('k5', { status: 'finished', attendedIds: ['p2'] }),
      camp('k6', { status: 'finished', attendedIds: ['p1'] }),
    ];
    const mine = [
      { campaignId: 'k2', score: 7, dismissed: false },
      { campaignId: 'k3', score: 0, dismissed: true },
      { campaignId: 'k6', score: 0, dismissed: false },
    ];
    expect(pendingRatings(cs, mine, 'p1').map(c => c.id)).toEqual(['k1', 'k6']);
    expect(pendingRatings(cs, mine, undefined)).toEqual([]);
  });

  it('comentarios sin leer: con texto y sin marcar', () => {
    const l = [{ comment: 'Genial', read: false }, { comment: 'Visto', read: true }, { comment: ' ', read: false }];
    expect(unreadComments(l)).toEqual([{ comment: 'Genial', read: false }]);
  });
});
