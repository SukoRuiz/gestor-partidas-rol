/* Prueba de humo: recorre la app como un usuario, con el backend en memoria (datos de ejemplo).
 *
 * Uso:
 *   1. VITE_BACKEND=memory npx vite --port 5199      (en otra terminal)
 *   2. node scripts/smoke.mjs [http://localhost:5199]
 *
 * Usa el Microsoft Edge instalado en el PC (no descarga navegadores). Falla si algún paso no sale
 * como se espera o si la página escribe errores en la consola.
 */
import { chromium } from 'playwright-core';

const BASE = process.argv[2] ?? 'http://localhost:5199';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

let step = 0;
async function check(name, fn) {
  step++;
  try {
    await fn();
    console.log(`  ✓ ${step}. ${name}`);
  } catch (e) {
    console.log(`  ✗ ${step}. ${name}\n    ${String(e.message ?? e).split('\n')[0]}`);
    await page.screenshot({ path: `smoke-fallo-${step}.png` });
    await browser.close();
    process.exit(1);
  }
}
const go = async hash => { await page.goto(`${BASE}/#/${hash}`); await page.waitForTimeout(150); };
const expectText = (t, opts) => page.getByText(t, opts).first().waitFor({ timeout: 3000 });
const expectGone = (t) => page.getByText(t, { exact: true }).first().waitFor({ state: 'detached', timeout: 3000 });
async function fill(label, value, { enter = true } = {}) {
  const el = page.getByLabel(label, { exact: true }).first();
  await el.fill(value);
  if (enter) await el.press('Enter');
}

console.log(`Prueba de humo contra ${BASE}`);

if (process.argv.includes('--login')) {
  await check('entra con Google (emulador) como admin', async () => {
    await page.goto(BASE);
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Entrar con Google' }).click(),
    ]);
    await popup.waitForLoadState();
    try {
      await popup.getByText('Add new account').click();
      await popup.getByLabel('Email').fill('admin@demo.local');
      await popup.getByLabel('Display name').fill('Demo Admin');
      await popup.getByRole('button', { name: /Sign in with Google/ }).click();
    } catch (e) {
      await popup.screenshot({ path: 'smoke-popup.png' });
      throw e;
    }
  });
}

await check('arranca y saluda', async () => {
  await go('');
  await expectText('Hola, Demo');
});

await check('crea un juego y le cambia el nombre', async () => {
  await go('juegos');
  await page.getByRole('button', { name: 'Nuevo juego' }).click();
  await page.waitForURL(/#\/juegos\/.+/);
  await fill('Nombre', 'Juego de prueba');
  await page.getByRole('heading', { name: 'Juego de prueba' }).waitFor();
});

await check('añadir varios: avisa de un tipo desconocido', async () => {
  await page.getByRole('button', { name: 'Añadir varios' }).click();
  await page.getByRole('dialog').getByRole('textbox').last().fill('Fuerza | número\nDestreza\nSuerte | rarísimo');
  await expectText('Tipo desconocido');
  const btn = page.getByRole('dialog').getByRole('button', { name: /Añadir 2 campos/ });
  if (!(await btn.isDisabled())) throw new Error('el botón debería estar desactivado');
});

await check('añadir varios: crea los campos', async () => {
  await page.getByRole('dialog').getByRole('textbox').last().fill('Fuerza | número\nDestreza\nSuerte\nMitad de fuerza | fórmula | abajo({fuerza} / 2)');
  await page.getByRole('dialog').getByRole('button', { name: /Añadir 4 campos/ }).click();
  await expectText('4 campos · 0 editables por el jugador');
  await page.locator('.frow-key', { hasText: 'destreza' }).waitFor({ timeout: 3000 });
});

await check('marca un campo como editable por el jugador', async () => {
  await page.locator('.frow').first().getByText('Jugador').click();
  await expectText('4 campos · 1 editables por el jugador');
});

await check('campo de fórmula: avisa de los errores', async () => {
  const input = page.getByLabel('Fórmula de Mitad de fuerza');
  await expectText('Fórmula correcta');
  await input.fill('{nada} / 2');
  await input.press('Enter');
  await expectText('No hay ningún campo con la clave «nada»');
  await input.fill('abajo({fuerza} / 2)');
  await input.press('Enter');
  await expectText('Fórmula correcta');
});

await check('añade un campo de tabla y su editor de columnas', async () => {
  await page.getByRole('button', { name: 'Añadir campo' }).click();
  const form = page.locator('form.panel');
  await form.getByLabel('Nombre del campo', { exact: true }).fill('Habilidades');
  await form.locator('select').first().selectOption('table');
  await form.getByRole('button', { name: 'Añadir', exact: true }).click();
  await expectText('Añadir columna');
  await page.getByRole('button', { name: 'Añadir columna' }).click();
  await page.getByLabel('Nombre de la columna').nth(1).waitFor();
  await expectText('5 campos');
});

await check('quita un campo tras confirmar', async () => {
  await page.locator('.frow', { hasText: 'suerte' }).getByRole('button', { name: 'Quitar campo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar campo' }).click();
  await expectText('4 campos');
});

await check('Escape deshace la edición sin guardar', async () => {
  const el = page.getByLabel('Nombre', { exact: true }).first();
  await el.fill('No debería guardarse');
  await el.press('Escape');
  await page.waitForTimeout(150);
  await page.getByRole('heading', { name: 'Juego de prueba' }).waitFor();
  if (await el.inputValue() !== 'Juego de prueba') throw new Error(`valor: ${await el.inputValue()}`);
});

await check('crea un grupo con un jugador existente y uno nuevo', async () => {
  await go('grupos');
  await page.getByRole('button', { name: 'Nuevo grupo' }).click();
  await page.waitForURL(/#\/grupos\/.+/);
  await fill('Nombre', 'Grupo de prueba');
  await page.getByLabel('Añadir un jugador existente').selectOption({ label: 'Laia Demo' });
  await expectText('(1)');
  await page.getByPlaceholder('Nombre del jugador').fill('Nuevo Prueba');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expectText('(2)');
  await expectText('Nuevo Prueba');
});

await check('quita un jugador del grupo', async () => {
  await page.getByRole('button', { name: 'Quitar a Laia Demo del grupo' }).click();
  await expectText('(1)');
});

await check('guarda los datos privados de un jugador', async () => {
  await go('jugadores/demo-p2');
  await fill('Contacto', '600 000 000');
  await go('jugadores/demo-p3');
  await go('jugadores/demo-p2');
  const v = await page.getByLabel('Contacto').inputValue();
  if (v !== '600 000 000') throw new Error(`contacto: ${v}`);
});

await check('jugadores: ve sus fichas y se marca como master', async () => {
  await go('jugadores/demo-p1');
  await page.getByRole('heading', { name: /^Fichas/ }).waitFor();
  await page.locator('.clist a[href$="/fichas/demo-c1"]').waitFor();
  const master = page.locator('label.toggle', { hasText: 'Es master' });
  await master.click();
  await page.locator('.split-list .item', { hasText: 'Marta Ejemplo' }).getByText(/Master/).waitFor();
  await master.click();
  await page.locator('.split-list .item', { hasText: 'Marta Ejemplo' }).getByText(/Master/).waitFor({ state: 'detached' });
});

await check('busca jugadores sin distinguir acentos', async () => {
  await page.getByLabel('Buscar jugador').fill('MARTA');
  await expectText('Marta Ejemplo');
  if (await page.locator('.split-list .item', { hasText: 'Jordi' }).count()) throw new Error('debería filtrar');
});

await check('usuarios: valida antes de dar acceso', async () => {
  await go('usuarios');
  const form = page.locator('form.panel');
  const btn = form.getByRole('button', { name: 'Dar acceso' });
  await form.getByLabel('Correo de Google', { exact: true }).fill('no-es-un-correo');
  if (!(await btn.isDisabled())) throw new Error('correo inválido aceptado');
  await form.getByLabel('Correo de Google', { exact: true }).fill('Nueva.Persona@Example.com');
  await form.getByRole('combobox', { name: /^Rol/ }).selectOption('player');
  if (!(await btn.isDisabled())) throw new Error('jugador sin vincular aceptado');
  await form.getByRole('combobox', { name: /^Jugador/ }).selectOption({ label: 'Laia Demo' });
  await btn.click();
  await expectText('nueva.persona@example.com');
  // el formulario se vacía cuando el servidor confirma el alta
  for (let i = 0; await form.getByLabel('Correo de Google', { exact: true }).inputValue() !== ''; i++) {
    if (i > 30) throw new Error('el formulario no se ha vaciado');
    await page.waitForTimeout(100);
  }
});

await check('ajustes: añade, renombra y quita opciones', async () => {
  await go('ajustes');
  const list = page.locator('section.panel').first();
  await list.getByLabel('Nueva opción').fill('Megacampaña');
  await list.getByRole('button', { name: 'Añadir' }).click();
  const row = list.locator('.item').nth(4);
  const input = row.getByLabel('Nombre de la opción');
  if (await input.inputValue() !== 'Megacampaña') throw new Error('no se ha añadido');
  await input.fill('Megacampaña épica');
  await input.press('Enter');
  await page.waitForTimeout(150);
  if (await list.locator('.item').nth(4).getByLabel('Nombre de la opción').inputValue() !== 'Megacampaña épica') throw new Error('no se ha renombrado');
  await row.getByRole('button', { name: 'Quitar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar' }).click();
  await page.waitForTimeout(150);
  if (await list.locator('.item').count() !== 4) throw new Error('no se ha quitado');
});

/* ---------- layouts y fichas (con el juego de prueba: campos Fuerza, Destreza y Habilidades) ---------- */
let gameUrl = '';
await check('layouts: crea un layout con una página en blanco', async () => {
  await go('juegos');
  await page.getByRole('link', { name: /Juego de prueba/ }).click();
  await page.waitForURL(/#\/juegos\/[^/]+$/);
  gameUrl = page.url();
  await page.getByRole('link', { name: 'Layouts' }).click();
  await page.getByRole('button', { name: 'Nuevo layout' }).click();
  await page.waitForURL(/\/layouts\/.+/);
  await page.getByRole('button', { name: 'Página', exact: true }).click();
  await page.getByRole('button', { name: 'En blanco, vertical' }).click();
  await expectText('1000 × 1414 px');
});

await check('layouts: dibuja una zona y le asigna un campo', async () => {
  const box = await page.locator('.lc-inner').boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await page.locator('.zone-panel select').first().selectOption({ label: 'Fuerza' });
  await page.locator('.lz .lz-label', { hasText: 'Fuerza' }).waitFor();
});

await check('layouts: zona no imprimible y deshacer', async () => {
  const toggle = page.getByLabel('Se imprime');
  await page.getByText('Se imprime').click();
  if (await toggle.isChecked()) throw new Error('debería estar desmarcado');
  await page.locator('.lz.lz-np').waitFor();
  await page.locator('.lc-inner').press('Control+z');
  await page.locator('.lz.lz-np').waitFor({ state: 'detached' });
});

await check('layouts: añade una página con imagen de plantilla', async () => {
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800; c.height = 600;
    const g = c.getContext('2d');
    g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, 800, 600);
    g.strokeStyle = '#333'; g.strokeRect(40, 40, 720, 520);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('button', { name: 'Página', exact: true }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Con imagen de plantilla/ }).click(),
  ]);
  await chooser.setFiles({ name: 'plantilla.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expectText('800 × 600 px · horizontal');
  await page.locator('.lc-inner img.sheet-bg').waitFor();
});

let sheetUrl = '';
await check('fichas: crea una ficha y la rellena sobre el layout', async () => {
  await go('fichas');
  await page.getByRole('button', { name: 'Nueva ficha' }).click();
  const d = page.getByRole('dialog');
  await d.locator('select').first().selectOption({ label: 'Juego de prueba' });
  await d.getByLabel('Nombre del personaje').fill('Heroína de prueba');
  await d.getByRole('button', { name: 'Crear ficha' }).click();
  await page.waitForURL(/#\/fichas\/.+/);
  sheetUrl = page.url();
  await page.locator('.sheet-page').getByLabel('Fuerza').fill('14');
  // los campos que el layout no dibuja, en su ventana (botón con el número de campos)
  await page.getByRole('button', { name: 'Datos que no están en este layout (3)' }).click();
  await page.getByRole('dialog').locator('.ff').getByLabel('Destreza').fill('ágil');
  // la fórmula se calcula sola con la fuerza y no se puede escribir
  const mitad = page.getByRole('dialog').locator('.ff').getByLabel('Mitad de fuerza');
  if (await mitad.inputValue() !== '7' || !(await mitad.isDisabled())) throw new Error(`Mitad de fuerza = «${await mitad.inputValue()}»`);
  await page.getByRole('dialog').getByRole('button', { name: 'Hecho' }).click();
  await page.waitForTimeout(1200); // se guarda poco después de escribir
  // salir y volver (con el backend en memoria no se puede recargar: vuelve a los datos de ejemplo)
  await go('fichas');
  await page.goto(sheetUrl);
  await page.locator('.sheet-page').getByLabel('Fuerza').waitFor();
  const v = await page.locator('.sheet-page').getByLabel('Fuerza').inputValue();
  if (v !== '14') throw new Error(`Fuerza = «${v}»`);
});

await check('fichas: exporta a PDF y a imágenes', async () => {
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Descargar PDF', exact: true }).click()]);
  if (!pdf.suggestedFilename().endsWith('.pdf')) throw new Error(pdf.suggestedFilename());
  const [zip] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Descargar imagen', exact: true }).click()]);
  if (!zip.suggestedFilename().endsWith('.zip')) throw new Error(zip.suggestedFilename());
});

await check('fichas: una página cada vez, con paso de páginas y zoom', async () => {
  await expectText('A4 · 2 páginas');
  const pager = (t) => page.locator('.seg-label', { hasText: t }).first().waitFor({ timeout: 3000 });
  await pager('1 de 2');
  if (await page.locator('.sheet-page').count() !== 1) throw new Error('debería verse una sola página');
  await page.getByRole('button', { name: 'Página siguiente' }).click();
  await pager('2 de 2');
  await page.getByRole('button', { name: /^\d+ %$/ }).click(); // tamaño real
  await page.getByRole('button', { name: '100 %' }).waitFor();
  await page.getByRole('button', { name: 'Ampliar' }).click();
  await page.getByRole('button', { name: '110 %' }).waitFor();
  await page.getByRole('button', { name: 'Ajustar', exact: true }).click();
  await page.getByRole('button', { name: 'Página anterior' }).click();
  await pager('1 de 2');
});

await check('fichas: jugador y estado en una ventana', async () => {
  await page.locator('.page-header .link-plain').click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Estado').selectOption({ label: 'Retirada' });
  await expectText('Estado cambiado');
  await d.getByLabel('Estado').selectOption({ label: 'Activa' });
  await d.getByRole('button', { name: 'Hecho' }).click();
  await d.waitFor({ state: 'detached', timeout: 3000 });
});

await check('fichas: notas solo master en ventana, con aviso si hay nota', async () => {
  await page.getByRole('button', { name: 'Notas solo master', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Notas solo master').fill('Secreto de prueba');
  await d.getByRole('button', { name: 'Cerrar' }).click(); // la X también guarda
  await page.waitForTimeout(300);
  await go('fichas');
  await page.goto(sheetUrl);
  await page.getByRole('button', { name: 'Notas solo master (tiene notas)' }).click();
  if (await page.getByRole('dialog').getByLabel('Notas solo master').inputValue() !== 'Secreto de prueba') throw new Error('no se han guardado');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
});

/* ---------- aventuras, partidas y sesiones ---------- */
await check('aventuras: crea una aventura del juego', async () => {
  await page.goto(`${gameUrl}/aventuras`);
  await page.getByRole('button', { name: 'Nueva aventura' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Nombre').fill('Aventura de prueba');
  await d.getByRole('button', { name: 'Crear aventura' }).click();
  await page.getByRole('heading', { name: 'Aventura de prueba' }).waitFor();
});

let campaignUrl = '';
await check('partidas: crea una partida con los jugadores del grupo', async () => {
  await go('partidas');
  await page.getByRole('button', { name: 'Nueva partida' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Nombre de la partida').fill('Partida de prueba');
  await d.getByLabel('Juego').selectOption({ label: 'Juego de prueba' });
  await d.getByLabel('Aventura').selectOption({ label: 'Aventura de prueba' });
  await d.getByLabel('Grupo').selectOption({ label: 'Grupo de prueba' });
  await d.getByLabel('Master').selectOption({ label: 'Laia Demo' });
  if (await d.getByLabel('Master').locator('option', { hasText: 'Nuevo Prueba' }).count()) throw new Error('propone de master a quien no lo es');
  if (!(await d.getByRole('checkbox', { name: /Nuevo Prueba/ }).isChecked())) throw new Error('no marca a los del grupo');
  await d.getByText('no tiene ficha activa de este juego').waitFor();
  await d.getByRole('button', { name: 'Crear partida' }).click();
  await page.waitForURL(/#\/partidas\/.+/);
  campaignUrl = page.url();
  await page.getByRole('heading', { name: 'Partida de prueba' }).waitFor();
  await expectText('Un jugador no tiene ficha asignada');
});

await check('partidas: registra una sesión con su horario de juego', async () => {
  await page.getByRole('button', { name: 'Nueva sesión' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Título').fill('Primera sesión');
  await d.getByLabel('Estado').selectOption({ label: 'Jugada' });
  if (await d.getByText('Horario previsto').count()) throw new Error('la sesión aún tiene horario previsto');
  await d.getByLabel('Hora de inicio').fill('18:00');
  await d.getByLabel('Hora de fin').fill('21:30');
  await d.getByLabel('Pausas en minutos').fill('15');
  await expectText('3 h 15 min');
  await d.getByRole('button', { name: 'Guardar' }).click();
  await page.locator('tr', { hasText: 'Primera sesión' }).getByText('3 h 15 min').waitFor();
});

let partySheetUrl = '';
await check('partidas: crea la ficha de un jugador y pone las horas previstas de la aventura', async () => {
  await page.getByRole('link', { name: /^Jugadores y fichas/ }).click();
  await page.getByLabel('Personaje de Nuevo Prueba').selectOption({ label: '+ Nueva ficha…' });
  const open = page.getByRole('link', { name: /Abrir la ficha de Personaje de Nuevo Prueba/ });
  await open.waitFor();
  partySheetUrl = `${BASE}/${await open.getAttribute('href')}`;
  if (!partySheetUrl.includes('/partida/')) throw new Error('la ficha no se abre con el layout de la partida');
  await page.locator('.notice', { hasText: 'ficha asignada' }).waitFor({ state: 'detached' });
  await page.getByRole('link', { name: 'Datos de la partida' }).click();
  await fill('Horas previstas de la aventura', '40');
  await page.getByRole('link', { name: /Sesiones/ }).click();
  await expectText('de 40 h');
  await expectText('8 %'); // 3 h 15 min de 40 h
});

await check('partidas: PDF con las fichas de la partida (en «Jugadores y fichas»)', async () => {
  await page.getByRole('link', { name: /^Jugadores y fichas/ }).click();
  await page.getByRole('heading', { name: 'Opciones de las fichas' }).waitFor();
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  if (!pdf.suggestedFilename().endsWith('.pdf')) throw new Error(pdf.suggestedFilename());
});

await check('estadísticas: de la partida, filtradas por juego y del grupo', async () => {
  await page.goto(campaignUrl);
  await page.getByRole('link', { name: /^Estadísticas/ }).click();
  await page.getByRole('heading', { name: /Avance de la aventura/ }).waitFor();
  await page.locator('.chart svg').first().waitFor();
  await go('estadisticas');
  await page.getByRole('heading', { name: 'Horas por sesión' }).waitFor();
  await page.getByLabel('Juego', { exact: true }).selectOption({ label: 'Juego de prueba' });
  await page.locator('.stats-tiles').getByText('3,3 h').waitFor(); // la sesión de 3 h 15 min
  if (await page.locator('.stats-panel', { hasText: 'Sesiones' }).getByText('Partida de prueba').count() !== 1) throw new Error('falta la sesión de la partida');
  await go('grupos');
  await page.getByRole('link', { name: /Grupo de prueba/ }).click();
  await page.getByRole('link', { name: 'Estadísticas del grupo' }).click();
  await page.waitForURL(/#\/estadisticas\/grupo\/.+/);
  await page.locator('.stats-tiles').getByText('3,3 h').waitFor();
});

await check('partidas: el jugador y el grupo no se borran mientras tengan partidas', async () => {
  await go('grupos');
  await page.getByRole('link', { name: /Grupo de prueba/ }).click();
  await page.getByRole('button', { name: 'Borrar grupo' }).click();
  await expectText('No se puede borrar');
  await page.getByRole('button', { name: 'Entendido' }).click();
});

await check('partidas: borra la partida con sus sesiones y la ficha creada', async () => {
  await page.goto(campaignUrl);
  await page.getByRole('button', { name: 'Borrar partida' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar partida' }).click();
  await page.waitForURL(/#\/partidas$/);
  await expectGone('Partida de prueba');
  await page.goto(partySheetUrl);
  await page.getByRole('button', { name: 'Borrar ficha' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar ficha' }).click();
  await page.waitForURL(/#\/fichas$/);
});

await check('no deja borrar un juego con fichas; borra la ficha', async () => {
  await page.goto(gameUrl);
  await page.getByRole('button', { name: 'Borrar juego' }).click();
  await expectText('No se puede borrar');
  await page.goto(sheetUrl);
  await page.getByRole('button', { name: 'Borrar ficha' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar ficha' }).click();
  await page.waitForURL(/#\/fichas$/);
});

await check('borra el juego de prueba', async () => {
  await go('juegos');
  await page.getByRole('link', { name: /Juego de prueba/ }).click();
  await page.getByRole('button', { name: 'Borrar juego' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar juego' }).click();
  await page.waitForURL(/#\/juegos$/);
  await expectGone('Juego de prueba');
});

await check('copia de seguridad: descarga e importación (sin vaciar)', async () => {
  await go('ajustes');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar copia' }).click();
  const file = await (await dl).createReadStream();
  let text = '';
  for await (const chunk of file) text += chunk;
  const b = JSON.parse(text);
  if (b.app !== 'gestor-partidas-rol' || !Object.keys(b.data.players ?? {}).length) throw new Error('la copia descargada no es válida');
  const copy = {
    app: 'gestor-partidas-rol', version: 1, createdAt: new Date().toISOString(),
    data: {
      players: { 'imp-p1': { name: 'Importado Prueba', active: true } },
      adventures: { 'imp-a1': { gameId: 'demo-g1', name: 'Aventura importada', duration: 'nueva-duracion', origin: 'publicada', source: '', description: '', notes: '' } },
    },
  };
  const fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importar copia…' }).click();
  await (await fc).setFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copy)) });
  const dialog = page.getByRole('dialog');
  await dialog.locator('label.toggle', { hasText: 'Vaciar la web antes de importar' }).click();
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await dialog.getByText('Hecho.').waitFor({ timeout: 10000 });
  await dialog.locator('.row.end').getByRole('button', { name: 'Cerrar' }).click();
  // la opción que usa la aventura y faltaba se añade a la lista
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'nueva-duracion'), null, { timeout: 3000 });
  await go('jugadores');
  await expectText('Importado Prueba');
});

await check('móvil: barra inferior y menú «Más»', async () => {
  await page.setViewportSize({ width: 400, height: 800 });
  await go('');
  await page.getByRole('button', { name: 'Más' }).click();
  await page.locator('.rail-more-pop').getByRole('link', { name: 'Jugadores' }).click();
  await page.waitForURL(/#\/jugadores$/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 0) throw new Error(`la página se sale ${overflow}px de ancho`);
});

/* ---------- como jugadora (solo con los emuladores: hacen falta las reglas y otro usuario) ---------- */
if (process.argv.includes('--player')) {
  await check('jugadora: entra con su cuenta', async () => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await go('');
    await page.locator('.user-btn').click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Entrar con Google' }).click(),
    ]);
    await popup.waitForLoadState();
    await popup.getByText('Add new account').click();
    await popup.getByLabel('Email').fill('jugadora@demo.local');
    await popup.getByLabel('Display name').fill('Jugadora Demo');
    await popup.getByRole('button', { name: /Sign in with Google/ }).click();
    // arriba sale el nombre de su jugador, no el de la cuenta de Google
    await page.locator('.user-btn', { hasText: 'Marta Ejemplo' }).waitFor();
  });

  await check('jugadora: su inicio con sesiones, fichas, partidas y cifras', async () => {
    await expectText('Hola, Marta');
    await page.getByRole('heading', { name: 'Tus fichas' }).waitFor();
    await page.getByRole('heading', { name: 'Tus partidas activas' }).waitFor();
    await page.locator('.clist').getByRole('link', { name: /Heroína/ }).waitFor();
    await expectText('Sesiones jugadas');
  });

  await check('jugadora: solo ve su ficha', async () => {
    await go('fichas');
    await page.getByRole('link', { name: /Heroína/ }).waitFor();
    if (await page.getByText('Otro personaje').count()) throw new Error('ve una ficha ajena');
    await page.getByRole('link', { name: /Heroína/ }).click();
    await page.waitForURL(/#\/fichas\/demo-c1$/);
    await page.locator('.sheet-page').waitFor();
  });

  await check('jugadora: ve solo sus partidas (consulta con las reglas)', async () => {
    await expectText('Partida de ejemplo');
    if (await page.getByText('Partida ajena').count()) throw new Error('ve una partida ajena');
  });

  await check('jugadora: solo cambia los campos del jugador y no ve las notas del master', async () => {
    if (await page.locator('.sheet-page input').count()) throw new Error('puede escribir en campos que no son suyos');
    if (await page.getByRole('button', { name: /Notas solo master/ }).count()) throw new Error('ve las notas del master');
    await page.locator('.sheet-page [data-ph="Equipo"]').click();
    await page.getByRole('dialog').locator('textarea').fill('- Cuerda\n- Antorcha');
    await page.getByRole('button', { name: 'Hecho' }).click();
    await page.waitForTimeout(1200);
    await go('fichas');
    await page.goto(`${BASE}/#/fichas/demo-c1`);
    await page.locator('.sheet-page li', { hasText: 'Antorcha' }).waitFor();
  });

  await check('jugadora: no ve las secciones de admin y master', async () => {
    for (const name of ['Juegos', 'Grupos', 'Jugadores', 'Usuarios', 'Ajustes']) {
      if (await page.locator('.rail').getByRole('link', { name, exact: true }).count()) throw new Error(`ve «${name}»`);
    }
  });

  await check('jugadora: ve su partida con los personajes de los demás (sin abrir sus fichas)', async () => {
    await page.locator('.rail').getByRole('link', { name: 'Partidas', exact: true }).click();
    await page.getByRole('link', { name: /Partida de ejemplo/ }).click();
    await page.waitForURL(/#\/partidas\/demo-cp1$/);
    const mesa = page.locator('.items-one');
    await mesa.getByText('Otro personaje').waitFor();
    await mesa.getByText('Jordi Prueba').first().waitFor();
    if (await mesa.locator('a.item', { hasText: 'Otro personaje' }).count()) throw new Error('enlaza la ficha de otro');
    await mesa.locator('a.item', { hasText: 'Heroína' }).waitFor();
    if (await page.getByRole('button', { name: 'Nueva sesión' }).count()) throw new Error('puede crear sesiones');
  });

  await check('jugadora: sus estadísticas', async () => {
    await page.locator('.rail').getByRole('link', { name: 'Datos', exact: true }).click();
    await expectText('Tus estadísticas');
    await expectText('Sesiones jugadas');
    if (await page.getByLabel('Grupo', { exact: true }).count()) throw new Error('filtra por grupo');
  });
}

await check('sin errores en la consola', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
console.log('Todo correcto.');
