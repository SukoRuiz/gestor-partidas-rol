/* Datos de ejemplo y piezas comunes de las maquetas (no es código de la app). */
window.DATOS = {
  usuario: { nombre: 'Àlex', rol: 'Master' },
  juegos: [
    { id: 'og', nombre: 'Old Gods of Appalachia', corto: 'OGOA', tono: '#c0392b', aventuras: 3, partidas: 2, fichas: 9, horas: 58 },
    { id: 'co', nombre: 'La Llamada de Cthulhu', corto: 'Cthulhu', tono: '#2e8b57', aventuras: 4, partidas: 1, fichas: 5, horas: 14 },
    { id: 'va', nombre: 'Vampiro: La Mascarada', corto: 'Vampiro', tono: '#8e44ad', aventuras: 1, partidas: 1, fichas: 4, horas: 7.5 },
  ],
  partidas: [
    { id: 'p1', nombre: 'Las Cinco Muertes', juego: 'og', aventura: 'Las Cinco Muertes', duracion: 'Campaña', origen: 'Publicada',
      grupo: 'Los del jueves', master: 'Àlex', estado: 'Activa', sesiones: 9, horas: 31.5, objetivo: 40, asistencia: 0.92,
      ultima: '26 nov', proxima: 'jue 3 dic · 18:00', ritmo: '7 días', media: '3,5 h' },
    { id: 'p2', nombre: 'Las máscaras de Nyarlathotep', juego: 'co', aventura: 'Las máscaras de Nyarlathotep', duracion: 'Campaña', origen: 'Publicada',
      grupo: 'Club Mimic', master: 'Marta', estado: 'Activa', sesiones: 4, horas: 14, objetivo: 60, asistencia: 0.85,
      ultima: '22 nov', proxima: 'sáb 6 dic · 17:00', ritmo: '14 días', media: '3,5 h' },
    { id: 'p3', nombre: 'Sangre en el Raval', juego: 'va', aventura: 'Sangre en el Raval', duracion: 'Aventura corta', origen: 'Homebrew',
      grupo: 'Los del jueves', master: 'Jordi', estado: 'En pausa', sesiones: 2, horas: 7.5, objetivo: 12, asistencia: 1,
      ultima: '4 oct', proxima: '—', ritmo: '21 días', media: '3,75 h' },
  ],
  miembros: [
    { jugador: 'Marta', personaje: 'Jasper Stonehill', estado: 'Activa' },
    { jugador: 'Jordi', personaje: 'Gideon Whitmore', estado: 'Activa' },
    { jugador: 'Laia', personaje: 'Helen House', estado: 'Activa' },
    { jugador: 'Pau', personaje: 'Isaac Branson', estado: 'Muerta' },
    { jugador: 'Nil', personaje: 'Silas Bane', estado: 'Activa', fuera: 'Club Mimic' },
  ],
  sesiones: [
    { n: 9, fecha: '26 nov', titulo: 'Rescate nocturno en las Cinco Muertes', real: 4, prevista: 3.5, asis: '5/5' },
    { n: 8, fecha: '19 nov', titulo: 'El entierro en la pradera salvaje', real: 3.25, prevista: 3.5, asis: '4/5' },
    { n: 7, fecha: '12 nov', titulo: 'La mina abandonada', real: 3.5, prevista: 3.5, asis: '5/5' },
    { n: 6, fecha: '5 nov', titulo: 'Cantos en el pantano', real: 4.25, prevista: 3.5, asis: '5/5' },
    { n: 5, fecha: '29 oct', titulo: 'El predicador ciego', real: 3, prevista: 3.5, asis: '4/5' },
    { n: 4, fecha: '22 oct', titulo: 'Humo sobre Harlan', real: 3.5, prevista: 3.5, asis: '5/5' },
  ],
  horasMes: [['jul', 7], ['ago', 3.5], ['sep', 10.5], ['oct', 17], ['nov', 18.5], ['dic', 0]],
  ficha: {
    nombre: 'Jasper Stonehill', jugador: 'Marta', juego: 'og', estado: 'Activa', layout: 'Periódico A3',
    descriptor: 'Tenaz', tipo: 'Explorador', foco: 'Conoce lo incognoscible', grado: 2, esfuerzo: 1, px: 4,
    reservas: [['Vigor', 14, '10 · +4', 1], ['Velocidad', 12, '10 · +2', 0], ['Intelecto', 9, '9', 1]],
    habilidades: [['Rastrear', 'E'], ['Escalar', 'E'], ['Supervivencia', 'E'], ['Saber oculto', 'E'], ['Mentir', 'I']],
    notas: 'Perdió a su hermano en la mina de Harlan. **Busca al predicador ciego.** Lleva una biblia con hojas arrancadas.',
  },
};

window.ICON = (() => {
  const p = {
    inicio: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    juegos: 'M12 2l9 5v10l-9 5-9-5V7zM12 2v20M3 7l9 5 9-5',
    partidas: 'M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4zM8 9h8M8 13h6',
    grupos: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 20a5 5 0 0 0-5-5',
    jugadores: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM3 22a9 9 0 0 1 18 0',
    fichas: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h6',
    stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    layouts: 'M3 3h18v18H3zM3 9h18M9 9v12',
    buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.5-4.5',
    mas: 'M12 5v14M5 12h14',
    imprimir: 'M6 9V2h12v7M6 18H3v-7h18v7h-3M6 14h12v8H6z',
    reloj: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    dado: 'M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01',
  };
  return (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p[n]}"/></svg>`;
})();

window.UTIL = {
  juego: id => DATOS.juegos.find(j => j.id === id),
  h: n => String(n).replace('.', ',') + ' h',
  pct: n => Math.round(n * 100) + ' %',
  /** Barras simples en SVG: valores [[etiqueta, valor]] */
  barras(vals, { color = 'currentColor', alto = 120, eje = 'currentColor' } = {}) {
    const max = Math.max(...vals.map(v => v[1]), 1), w = 44, g = 14, W = vals.length * (w + g);
    const bars = vals.map(([e, v], i) => {
      const h = Math.max(v / max * (alto - 26), v ? 2 : 0), x = i * (w + g);
      return `<rect x="${x}" y="${alto - 20 - h}" width="${w}" height="${h}" rx="4" fill="${color}"/>
        <text x="${x + w / 2}" y="${alto - 4}" text-anchor="middle" font-size="12" fill="${eje}">${e}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${alto}" width="100%" height="${alto}" preserveAspectRatio="xMidYMax meet">${bars}</svg>`;
  },
  /** Hoja de ficha de ejemplo (siempre igual: representa la plantilla del juego, no el estilo de la app). */
  hoja() {
    const f = DATOS.ficha;
    return `<div class="hoja">
      <div class="h-cab"><div class="h-ret">retrato</div>
        <div><div class="h-nom">${f.nombre}</div>
        <div class="h-frase">Soy un <b>${f.descriptor}</b> <b>${f.tipo}</b> que <b>${f.foco}</b></div>
        <div class="h-mini"><span>Grado <b>${f.grado}</b></span><span>Esfuerzo <b>${f.esfuerzo}</b></span><span>PX <b>${f.px}</b></span></div></div></div>
      <div class="h-res">${f.reservas.map(([n, v, m, e]) => `<div><small>${n}</small><b>${v}</b><span>${m}</span><em>Ventaja ${e}</em></div>`).join('')}</div>
      <div class="h-cols"><table><tr><th>Habilidad</th><th>E</th><th>I</th></tr>
        ${f.habilidades.map(([n, t]) => `<tr><td>${n}</td><td>${t === 'E' ? '●' : ''}</td><td>${t === 'I' ? '●' : ''}</td></tr>`).join('')}
        <tr class="lapiz"><td>(a lápiz)</td><td></td><td></td></tr></table>
        <div class="h-notas"><small>Notas</small><p>${f.notas.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p></div></div>
    </div>`;
  },
};

/* Estilo de la hoja de ejemplo, común a las tres maquetas */
document.head.insertAdjacentHTML('beforeend', `<style>
.hoja{background:#f4ecd8;color:#2a2118;font-family:Georgia,serif;aspect-ratio:1/1.3;max-width:560px;width:100%;margin:auto;padding:5%;box-sizing:border-box;
  box-shadow:0 10px 30px rgba(0,0,0,.35);border:1px solid #d8c9a6;display:flex;flex-direction:column;gap:4%;font-size:clamp(10px,1.6vw,14px)}
.hoja .h-cab{display:grid;grid-template-columns:28% 1fr;gap:4%}
.hoja .h-ret{aspect-ratio:3/4;border:2px solid #2a2118;display:grid;place-items:center;color:#8a7a60;font-style:italic;background:repeating-linear-gradient(45deg,#eadfc6 0 6px,#f4ecd8 6px 12px)}
.hoja .h-nom{font-size:1.9em;font-weight:bold;border-bottom:2px solid #2a2118;padding-bottom:.2em}
.hoja .h-frase{margin:.6em 0}
.hoja .h-mini{display:flex;gap:1em;flex-wrap:wrap}.hoja .h-mini span{border:1px solid #2a2118;padding:.2em .5em}
.hoja .h-res{display:grid;grid-template-columns:repeat(3,1fr);gap:3%}
.hoja .h-res div{border:2px solid #2a2118;text-align:center;padding:.4em;display:flex;flex-direction:column}
.hoja .h-res b{font-size:2.2em;line-height:1.1}.hoja .h-res em{font-size:.85em}
.hoja .h-cols{display:grid;grid-template-columns:1.1fr 1fr;gap:4%;flex:1}
.hoja table{border-collapse:collapse;width:100%;align-self:start}.hoja td,.hoja th{border-bottom:1px solid #8a7a60;padding:.25em .3em;text-align:left}
.hoja td+td,.hoja th+th{text-align:center;width:2em}
.hoja .lapiz td{color:#b33;font-style:italic;font-size:.85em;border-bottom-style:dashed}
.hoja .h-notas{border:2px solid #2a2118;padding:.5em}.hoja .h-notas p{margin:.3em 0 0;line-height:1.4}
</style>`);
