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
/** Imágenes PNG dibujadas en el navegador, para subirlas con el selector de archivos. */
async function pngs(n) {
  const list = await page.evaluate(n => Array.from({ length: n }, (_, i) => {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 480;
    const g = c.getContext('2d');
    g.fillStyle = `hsl(${i * 90}, 55%, 45%)`; g.fillRect(0, 0, 640, 480);
    g.fillStyle = '#fff'; g.font = '60px sans-serif'; g.fillText(`Foto ${i + 1}`, 40, 120);
    return c.toDataURL('image/png').split(',')[1];
  }), n);
  return list.map((b, i) => ({ name: `foto${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));
}
async function fill(label, value, { enter = true } = {}) {
  const el = page.getByLabel(label, { exact: true }).first();
  await el.fill(value);
  if (enter) await el.press('Enter');
}

console.log(`Prueba de humo contra ${BASE}`);

/** Entra con Google en el emulador (cerrando antes la sesión si hay una). */
async function login(email, name) {
  await page.goto(BASE);
  // espera a que la app sepa si hay sesión
  await page.locator('.user-btn').or(page.getByRole('button', { name: 'Entrar con Google' })).first().waitFor({ timeout: 10000 });
  if (await page.locator('.user-btn').count()) {
    await page.locator('.user-btn').click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  }
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Entrar con Google' }).click(),
  ]);
  await popup.waitForLoadState();
  try {
    await popup.getByText('Add new account').click();
    await popup.getByLabel('Email').fill(email);
    await popup.getByLabel('Display name').fill(name);
    await popup.getByRole('button', { name: /Sign in with Google/ }).click();
  } catch (e) {
    await popup.screenshot({ path: 'smoke-popup.png' });
    throw e;
  }
}

if (process.argv.includes('--login')) {
  await check('entra con Google (emulador) como admin', () => login('admin@demo.local', 'Demo Admin'));
}

await check('arranca y saluda', async () => {
  await go('');
  await expectText('Hola, Demo');
});

await check('crea un juego y le cambia el nombre (pestaña Datos)', async () => {
  await go('juegos');
  await page.getByRole('button', { name: 'Nuevo juego' }).click();
  await page.waitForURL(/#\/juegos\/.+\/datos$/);
  await fill('Nombre', 'Juego de prueba');
  await page.getByRole('heading', { name: 'Juego de prueba' }).waitFor();
  await page.locator('.tabs .tab').first().getByText('Datos').waitFor();
  await page.getByRole('link', { name: 'Campos', exact: true }).click();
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
  await page.locator('.fcard-key', { hasText: 'destreza' }).waitFor({ timeout: 3000 });
});

await check('marca un campo como editable por el jugador (candado)', async () => {
  const lock = page.locator('.fcard').first().locator('.player-lock');
  await lock.click();
  await expectText('4 campos · 1 editables por el jugador');
  if (await lock.getAttribute('aria-pressed') !== 'true') throw new Error('el candado no está abierto');
});

await check('campo de fórmula: icono ƒ, la fórmula debajo y aviso de errores', async () => {
  await page.getByRole('button', { name: 'Fórmula de Mitad de fuerza', exact: true }).click();
  const input = page.getByLabel('Expresión de la fórmula de Mitad de fuerza');
  await expectText('Fórmula correcta');
  await input.fill('{nada} / 2');
  await input.press('Enter');
  await expectText('No hay ningún campo con la clave «nada»');
  await page.locator('.fx-btn.fx-bad .fx-mark').waitFor();
  await input.fill('abajo({fuerza} / 2)');
  await input.press('Enter');
  await expectText('Fórmula correcta');
  await page.locator('.fx-btn.fx-bad').waitFor({ state: 'detached' });
});

await check('campos: buscador y filtros', async () => {
  await page.getByLabel('Buscar campo').fill('destre');
  await expectText('1 de 4');
  if (await page.locator('.fcard').count() !== 1) throw new Error('debería quedar un campo');
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await page.getByLabel('Filtrar por tipo').selectOption({ label: 'Fórmula' });
  if (await page.locator('.fcard').count() !== 1) throw new Error('debería quedar la fórmula');
  await page.getByLabel('Filtrar por tipo').selectOption({ label: 'Todos los tipos' });
  if (await page.locator('.fcard').count() !== 4) throw new Error('deberían verse los 4');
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
  await page.locator('.fcard', { hasText: 'suerte' }).getByRole('button', { name: 'Quitar campo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar campo' }).click();
  await expectText('4 campos');
});

await check('Escape deshace la edición sin guardar', async () => {
  await page.locator('.tabs').getByRole('link', { name: 'Datos', exact: true }).click();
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

await check('jugador: contacto antiguo separado en correo y teléfono (puesta al día)', async () => {
  await go('jugadores/demo-p1');
  await page.waitForFunction(() => document.querySelector('input[aria-label="Correo"]')?.value === 'marta@example.com', null, { timeout: 5000 });
  if (await page.getByLabel('Teléfono', { exact: true }).inputValue() !== '600 000 001') throw new Error('teléfono mal separado');
});

await check('guarda el contacto y las notas de master de un jugador', async () => {
  await go('jugadores/demo-p2');
  await fill('Teléfono', '600 000 000');
  await fill('Correo', 'Jordi@Example.com');
  const notes = page.getByLabel('Notas de master');
  await notes.fill('Llega siempre tarde');
  await notes.blur();
  await page.waitForTimeout(300);
  await go('jugadores/demo-p3');
  await go('jugadores/demo-p2');
  await page.waitForFunction(() => document.querySelector('input[aria-label="Teléfono"]')?.value === '600 000 000', null, { timeout: 3000 });
  if (await page.getByLabel('Correo', { exact: true }).inputValue() !== 'jordi@example.com') throw new Error('correo sin normalizar');
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Notas de master"]')?.value === 'Llega siempre tarde', null, { timeout: 3000 });
});

await check('jugador sin usuario: dar acceso desde su página con su correo', async () => {
  const form = page.locator('section.panel', { hasText: 'Acceso a la web' });
  if (await form.getByLabel('Correo de Google').inputValue() !== 'jordi@example.com') throw new Error('no propone su correo');
  await form.getByRole('button', { name: 'Dar acceso' }).click();
  await form.getByText('jordi@example.com · Jugador').waitFor({ timeout: 3000 });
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
  // el buscador va en la fila de filtros, fuera del panel de la lista
  if (await page.locator('.split-list input[type=search]').count()) throw new Error('el buscador sigue dentro de la lista');
  // también por personaje y por grupo, diciendo en qué coincide
  await page.getByLabel('Buscar jugador').fill('heroina');
  await page.locator('.split-list .item-hit', { hasText: 'personaje «Heroína»' }).waitFor();
  await page.getByLabel('Buscar jugador').fill('grupo de prueba');
  await page.locator('.split-list .item', { hasText: 'Nuevo Prueba' }).getByText('grupo «Grupo de prueba»').waitFor();
  await page.getByLabel('Buscar jugador').fill('');
});

await check('grupos: busca por jugador del grupo', async () => {
  await go('grupos');
  await page.getByLabel('Buscar grupos').fill('nuevo prueba');
  await page.locator('.split-list .item', { hasText: 'Grupo de prueba' }).getByText('jugador «Nuevo Prueba»').waitFor();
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

await check('ajustes: privacidad de los datos de master (el admin solo la puede quitar, D66)', async () => {
  await go('ajustes');
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Datos de master' }) });
  await panel.locator('label.toggle', { hasText: 'Sí' }).waitFor();
  await expectText('Puedes quitarlo, pero solo un master lo puede volver a activar');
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
  await page.waitForURL(/\/layouts\/[^/]+$/);
  await page.getByRole('button', { name: 'En blanco, vertical' }).click();
  await expectText('1000 × 1414 px');
  // al pulsar la miniatura se edita la página, con el panel a la derecha
  await page.getByRole('link', { name: 'Editar Página 1' }).click();
  await page.waitForURL(/\/layouts\/[^/]+\/[^/]+$/);
  await page.getByRole('link', { name: 'Volver a páginas' }).waitFor();
  if (await page.getByLabel('Página que se edita').inputValue() === '') throw new Error('sin selector de página');
});

await check('layouts: dibuja una zona y le asigna un campo', async () => {
  const box = await page.locator('.lc-inner').boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await page.locator('.zone-panel select').first().selectOption({ label: 'Fuerza' });
  await page.locator('.lz .lz-label', { hasText: 'Fuerza' }).waitFor();
  await page.locator('.lz.lz-t-selected').waitFor(); // seleccionada: en rojo
  for (const k of ['X', 'Y', 'Ancho', 'Alto']) {
    const v = await page.locator('.zone-panel').getByLabel(k, { exact: true }).inputValue();
    if (!/^\d+$/.test(v)) throw new Error(`${k} = «${v}»: no es un número entero`);
  }
});

await check('layouts: zona no imprimible y deshacer', async () => {
  const toggle = page.getByLabel('Se imprime');
  await page.getByText('Se imprime').click();
  if (await toggle.isChecked()) throw new Error('debería estar desmarcado');
  await page.locator('.lz.lz-np').waitFor();
  await page.keyboard.press('Escape'); // sin seleccionar: no imprimible = gris
  await page.locator('.lz.lz-np.lz-t-hidden').waitFor();
  await page.locator('.lc-inner').press('Control+z');
  await page.locator('.lz.lz-np').waitFor({ state: 'detached' });
  // campos: filtro usados / sin usar
  await page.getByRole('button', { name: /^Sin usar/ }).click();
  if (await page.locator('.palette-item', { hasText: /^Fuerza/ }).count()) throw new Error('Fuerza sale como sin usar');
  await page.getByRole('button', { name: 'Usados', exact: true }).click();
  await page.locator('.palette-item', { hasText: /^Fuerza/ }).waitFor();
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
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
  await page.getByRole('link', { name: 'Volver a páginas' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Con imagen de plantilla/ }).click(),
  ]);
  await chooser.setFiles({ name: 'plantilla.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expectText('800 × 600 px · horizontal');
  await page.locator('.ly-thumb-img img').waitFor(); // miniatura con la imagen de fondo
});

await check('layouts: nombre y orden de las páginas en las miniaturas', async () => {
  await page.getByLabel('Nombre de la página 2').fill('Reverso');
  await page.getByRole('button', { name: 'Mover «Reverso» antes' }).click();
  if (await page.getByLabel('Nombre de la página 1').inputValue() !== 'Reverso') throw new Error('no ha cambiado el orden');
  await page.getByRole('button', { name: 'Mover «Reverso» después' }).click();
  await page.getByRole('link', { name: 'Editar Reverso' }).click();
  await page.locator('.lc-inner img.sheet-bg').waitFor();
  await page.getByLabel('Página que se edita').locator('option', { hasText: '2 de 2 · Reverso' }).waitFor({ state: 'attached' });
  await page.getByRole('button', { name: 'Página anterior' }).click();
  await page.locator('.lz .lz-label', { hasText: 'Fuerza' }).waitFor();
});

await check('layouts: ver con datos y estilos del layout con vista previa', async () => {
  await page.getByRole('button', { name: 'Ver con datos' }).click();
  await page.locator('.ly-chars').getByRole('button', { name: /Ejemplo/ }).waitFor();
  await page.getByRole('button', { name: 'Estilos', exact: true }).click();
  await expectText('todas las fichas');
  // la página de la izquierda cambia en vivo
  const before = await page.locator('.ly-stage style').first().textContent();
  await page.getByLabel('Texto general: tipografía').selectOption({ index: 2 });
  await page.waitForFunction(b => document.querySelector('.ly-stage style')?.textContent !== b, before, { timeout: 3000 });
  await page.getByRole('button', { name: 'Usar el del juego' }).click();
  await page.getByRole('button', { name: 'Hecho' }).click();
  await page.getByRole('button', { name: 'Editar zonas' }).click();
});

await check('layouts: los layouts antiguos pasan a posiciones enteras', async () => {
  await go('juegos/demo-g1/layouts/demo-l1/p1');
  await page.locator('.lz', { hasText: 'Fuerza' }).click();
  const x = await page.locator('.zone-panel').getByLabel('X', { exact: true }).inputValue();
  const w = await page.locator('.zone-panel').getByLabel('Ancho', { exact: true }).inputValue();
  if (x !== '61' || w !== '160') throw new Error(`X = ${x}, ancho = ${w}`);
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

await check('fichas: notas de master en la pestaña Historia', async () => {
  await page.locator('.tabs').getByRole('link', { name: 'Historia', exact: true }).click();
  await page.waitForURL(/\/historia$/);
  await expectText('Aún no ha jugado ninguna sesión');
  await page.getByLabel('Notas de master del personaje').fill('Secreto de prueba');
  await page.getByLabel('Notas de master del personaje').press('Tab'); // se guarda al salir del cuadro
  await expectText('Notas guardadas');
  await go('fichas');
  await page.goto(`${sheetUrl}/historia`);
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Notas de master del personaje"]')?.value === 'Secreto de prueba', null, { timeout: 5000 });
  await page.locator('.tabs').getByRole('link', { name: 'Ficha', exact: true }).click();
  await page.locator('.sheet-page').waitFor();
});

await check('fichas: historia de un personaje con sesiones jugadas', async () => {
  await go('fichas/demo-c1/historia');
  const e = page.getByRole('article', { name: /Primera sesión/ });
  await e.waitFor();
  await e.getByText('Llegan al pueblo costero.').waitFor();
  await e.getByText('Nota antigua de la sesión').waitFor(); // notas de master de la sesión
  await e.locator('.photo img').first().waitFor({ timeout: 5000 });
});

/* ---------- aventuras, partidas y sesiones ---------- */
await check('juego: buscador de juegos por aventura, y cifras bajo el nombre y antes de las pestañas (D71)', async () => {
  await go('juegos');
  await page.getByLabel('Buscar juegos').fill('aventura de ejemplo');
  await page.locator('.card', { hasText: 'Coincide: aventura «Aventura de ejemplo»' }).click();
  await page.waitForURL(/#\/juegos\/demo-g1$/);
  const kpis = page.locator('.kpi-row');
  await kpis.getByText('Sesiones jugadas').waitFor();
  await kpis.getByText('Horas jugadas').waitFor();
  const k = await kpis.boundingBox(), t = await page.locator('.tabs').first().boundingBox(), h = await page.locator('.page-header h1').boundingBox();
  if (!(h.y < k.y && k.y < t.y)) throw new Error('las cifras no están entre el nombre y las pestañas');
});

await check('aventuras: la nota antigua pasa a notas de master (puesta al día)', async () => {
  await go('juegos/demo-g1/aventuras');
  await page.getByRole('link', { name: /Aventura de ejemplo/ }).click();
  // la aventura se abre en su pantalla (no en una ventana), con «Volver» a la pestaña del juego
  await page.waitForURL(/#\/aventuras\/aventura\/[^/]+\/juego$/);
  if (await page.getByRole('dialog').count()) throw new Error('no debería abrir una ventana');
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Notas de master"]')?.value === 'Nota antigua del master', null, { timeout: 5000 });
  await page.locator('.kpi-row').getByText('Partidas').waitFor();
  await page.getByRole('heading', { name: 'Partidas de la aventura' }).waitFor();
  await page.getByRole('link', { name: 'Volver' }).click();
  await page.waitForURL(/#\/juegos\/demo-g1\/aventuras$/);
});

let advUrl = '';
await check('aventuras: crea una aventura en su pantalla, con un enlace y notas de master (se guardan solos)', async () => {
  await page.goto(`${gameUrl}/aventuras`);
  await page.getByRole('button', { name: 'Nueva aventura' }).click();
  await page.waitForURL(/#\/aventuras\/aventura\/[^/]+\/juego$/);
  advUrl = page.url();
  await fill('Nombre', 'Aventura de prueba');
  await page.getByRole('heading', { name: 'Aventura de prueba' }).waitFor();
  await fill('Horas previstas', '12');
  await page.getByLabel('Dirección del enlace nuevo').fill('javascript:alert(1)');
  await page.getByText('Solo se admiten enlaces web').waitFor();
  await page.getByLabel('Descripción del enlace nuevo').fill('Guion');
  await page.getByLabel('Dirección del enlace nuevo').fill('docs.example.com/guion');
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  const open = page.getByRole('link', { name: 'Abrir Guion' });
  await open.waitFor();
  if (await open.getAttribute('href') !== 'https://docs.example.com/guion' || await open.getAttribute('target') !== '_blank') throw new Error('enlace mal');
  await page.getByLabel('Notas de master').fill('El villano es el cura');
  await page.getByLabel('Notas de master').blur();
  await page.waitForTimeout(300);
  // vuelve a entrar: todo está guardado
  await page.getByRole('link', { name: 'Volver' }).click();
  const card = page.locator('.card', { hasText: 'Aventura de prueba' });
  await card.getByText('12 h previstas').waitFor();
  await card.click();
  await page.waitForURL(/#\/aventuras\/aventura\/.+/);
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Notas de master"]')?.value === 'El villano es el cura', null, { timeout: 5000 });
  await page.getByRole('button', { name: 'Quitar el enlace Guion' }).click();
  await page.getByText('Aún no hay enlaces').waitFor();
  await page.reload();
  await page.getByText('Aún no hay enlaces').waitFor({ timeout: 5000 });
  if (await page.getByRole('link', { name: 'Abrir Guion' }).count()) throw new Error('no se ha quitado el enlace');
});

let sagaUrl = '';
await check('aventuras: crea una campaña con arcos, horas y una aventura (D64)', async () => {
  await page.locator('.rail').getByRole('link', { name: 'Aventuras', exact: true }).click();
  await page.waitForURL(/#\/aventuras$/);
  await page.getByRole('button', { name: 'Nueva campaña' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Nombre', { exact: true }).fill('Campaña de prueba');
  await d.getByLabel('Juego').selectOption({ label: 'Juego de prueba' });
  if (!(await d.locator('label.toggle', { hasText: 'Con arcos narrativos' }).locator('input').isChecked())) throw new Error('los arcos deberían venir marcados');
  await d.getByRole('button', { name: 'Crear campaña' }).click();
  await page.waitForURL(/#\/aventuras\/campana\/.+/);
  sagaUrl = page.url();
  await page.getByRole('heading', { name: 'Campaña de prueba' }).waitFor();
  await fill('Horas estimadas de la campaña', '50');
  // «Nueva aventura» abre su pantalla, ya dentro de la campaña
  await page.getByRole('button', { name: 'Nueva aventura', exact: true }).click();
  await page.waitForURL(/#\/aventuras\/aventura\/[^/]+$/);
  await fill('Nombre', 'Capítulo de prueba');
  await fill('Horas previstas', '30');
  await page.locator('.page-header').getByRole('link', { name: /Campaña de prueba/ }).waitFor();
  await page.getByRole('link', { name: 'Volver' }).click();
  await page.waitForURL(/#\/aventuras\/campana\/.+/);
  await page.locator('.saga-adv').getByRole('link', { name: 'Capítulo de prueba' }).waitFor();
  await expectText('No cuadra');
  await fill('Horas estimadas de la campaña', '30');
  await expectText('Las horas de las aventuras suman el total de la campaña');
  await page.getByLabel('Nombre del arco nuevo').fill('Arco de prueba 2');
  await page.getByRole('button', { name: 'Añadir arco' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('input[aria-label="Nombre del arco"]')].some(i => i.value === 'Arco de prueba 2'), null, { timeout: 3000 });
  // nombre y descripción del arco en la misma línea
  const n = await page.getByLabel('Nombre del arco', { exact: true }).first().boundingBox(), ds = await page.getByLabel('Descripción del arco').first().boundingBox();
  if (Math.abs(n.y - ds.y) > 12 || ds.x <= n.x) throw new Error('el nombre y la descripción del arco no están en la misma línea');
});

await check('campaña: botones de cada aventura (nueva partida, subir, bajar y sacar de la campaña)', async () => {
  await page.goto(sagaUrl);
  const row = page.locator('.saga-adv', { hasText: 'Capítulo de prueba' });
  await row.getByRole('button', { name: 'Nueva partida de Capítulo de prueba' }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Nueva partida' }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await row.getByRole('button', { name: 'Subir Capítulo de prueba' }).waitFor();
  // la aventura de prueba entra en la campaña desde su pantalla y sale con el botón de la fila
  await page.goto(advUrl);
  await page.locator('select', { has: page.locator('option', { hasText: '— Aventura independiente —' }) }).selectOption({ label: 'Campaña de prueba' });
  await page.locator('.page-header').getByRole('link', { name: /Campaña de prueba/ }).click();
  await page.waitForURL(/#\/aventuras\/campana\/.+/);
  const row2 = page.locator('.saga-adv', { hasText: 'Aventura de prueba' });
  await row2.getByRole('button', { name: 'Sacar Aventura de prueba de la campaña' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sacar de la campaña' }).click();
  await row2.waitFor({ state: 'detached' });
  await go('aventuras');
  await page.locator('section', { has: page.getByRole('heading', { name: 'Aventuras independientes' }) }).getByText('Aventura de prueba').waitFor();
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

await check('partidas: registra una sesión en su pantalla (se guarda sola, D69)', async () => {
  await page.getByRole('button', { name: 'Nueva sesión' }).click();
  await page.waitForURL(/#\/partidas\/.+\/sesiones\/.+/);
  const d = page.locator('main');
  await d.getByLabel('Título').fill('Primera sesión');
  await d.getByLabel('Título').press('Enter');
  await d.getByLabel('Estado').selectOption({ label: 'Jugada' });
  await d.getByLabel('Hora de inicio').fill('18:00');
  await d.getByLabel('Hora de fin').fill('21:30');
  await d.getByLabel('Pausas en minutos').fill('15');
  await d.getByLabel('Pausas en minutos').press('Tab');
  await expectText('3 h 15 min');
  await d.getByLabel('Resumen de la sesión').fill('Los personajes llegan al pueblo.');
  await d.getByLabel('Resumen de la sesión').press('Tab');
  await d.getByLabel('Notas de master de la sesión').fill('No han visto la pista.');
  await d.getByLabel('Notas de master de la sesión').press('Tab');
  // fotos: se añaden tres, se quita una y se mira una en el visor
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), d.getByRole('button', { name: 'Añadir fotos' }).click()]);
  await chooser.setFiles(await pngs(3));
  await d.getByText('3 de 10').waitFor();
  await d.getByRole('button', { name: 'Quitar la foto 2' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar', exact: true }).click(); // se borra al momento: pide confirmación
  await d.getByText('2 de 10').waitFor();
  await d.getByRole('button', { name: 'Foto 1 de la sesión: ampliar' }).click();
  await page.getByRole('dialog', { name: /Foto 1 de 2/ }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('dialog', { name: /Foto 2 de 2/ }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: /Foto 2 de 2/ }).waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  await page.goto(campaignUrl);
  await page.locator('tr', { hasText: 'Primera sesión' }).getByText('3 h 15 min').waitFor();
  await page.locator('tr', { hasText: 'Primera sesión' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(t => t.value === 'No han visto la pista.'), null, { timeout: 3000 });
  if (await page.locator('.photos-edit .photo img').count() !== 2) throw new Error('no se han guardado las fotos');
  await page.goto(campaignUrl);
});

await check('partidas: pestaña Historia con resumen, fotos y notas de master', async () => {
  await page.locator('.tabs').getByRole('link', { name: 'Historia', exact: true }).click();
  const e = page.getByRole('article', { name: /Primera sesión/ });
  await e.getByText('Los personajes llegan al pueblo.').waitFor();
  await e.getByText('No han visto la pista.').waitFor();
  await e.locator('.photo img').nth(1).waitFor({ timeout: 5000 });
  await e.getByRole('button', { name: /Foto 2 de/ }).click();
  await page.getByRole('dialog', { name: /Foto 2 de 2/ }).locator('img').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.tabs').getByRole('link', { name: /Sesiones/ }).click();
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
  // datos de la partida sin calendario (D75): inicio y fin aparte; las horas previstas, en la aventura
  await page.getByRole('link', { name: 'Datos de la partida' }).click();
  await page.getByRole('heading', { name: 'Aventura y mesa' }).waitFor();
  if (await page.getByText('Periodicidad prevista').count() || await page.getByText('Calendario y horas').count()) throw new Error('sigue el calendario');
  await page.getByLabel('Fecha de inicio').waitFor();
  await page.getByLabel('Fecha de fin').getByText('En curso').waitFor();
  await page.getByRole('link', { name: 'Ver la aventura' }).click();
  await page.waitForURL(/#\/aventuras\/aventura\/.+/);
  await fill('Horas previstas', '40');
  await page.waitForTimeout(300);
  await page.goto(campaignUrl);
  await expectText('de 40 h');
  await expectText('8 %'); // 3 h 15 min de 40 h
});

await check('partidas: en curso y terminadas por separado; en pausa, en rojo y entre las activas (D73)', async () => {
  await page.getByRole('link', { name: 'Datos de la partida' }).click();
  await page.locator('main').getByLabel('Estado').selectOption({ label: 'En pausa' });
  await page.waitForTimeout(300);
  await go('partidas');
  const ongoing = page.locator('section', { has: page.getByRole('heading', { name: /^En curso/ }) });
  await ongoing.locator('.card.card-paused', { hasText: 'Partida de prueba' }).waitFor();
  const finished = page.locator('section', { has: page.getByRole('heading', { name: /^Terminadas/ }) });
  await finished.locator('.card', { hasText: 'Partida terminada' }).waitFor();
  if (await finished.getByText('Partida de prueba').count()) throw new Error('la partida en pausa sale como terminada');
  await go('');
  await page.locator('.card.card-paused', { hasText: 'Partida de prueba' }).waitFor(); // en el inicio, entre las activas
  await page.goto(campaignUrl);
  await page.getByRole('link', { name: 'Datos de la partida' }).click();
  await page.locator('main').getByLabel('Estado').selectOption({ label: 'Activa' });
  await page.waitForTimeout(300);
  await page.goto(campaignUrl);
});

await check('sesiones: apuntes por personaje, histórico y de master (D65)', async () => {
  await page.getByRole('link', { name: /Sesiones/ }).click();
  await page.locator('tr', { hasText: 'Primera sesión' }).click();
  await page.waitForURL(/\/sesiones\/.+/);
  const d = page.locator('main');
  // la ficha es la de la partida, la misma en todas sus sesiones (D72): aquí solo se consulta
  await d.locator('.att-char', { hasText: 'Personaje de Nuevo Prueba' }).waitFor();
  if (await d.locator('select[aria-label^="Personaje de"]').count()) throw new Error('la ficha se puede cambiar en la sesión');
  await d.getByLabel('Añadir un apunte de un personaje').selectOption({ index: 1 });
  const log = d.getByLabel(/^Apunte histórico de /).first();
  await log.fill('Pierde el mapa en el puerto.');
  await log.press('Tab');
  const secret = d.getByLabel(/^Nota de master de /).first();
  await secret.fill('El mapa es falso.');
  await secret.press('Tab');
  // se retira en esta sesión (D74): la ficha pasa a retirada y el jugador deja la partida
  await d.getByLabel(/^Al final de la sesión, /).first().selectOption({ label: 'Se retira' });
  await page.getByRole('dialog').getByRole('button', { name: 'Se retira' }).click();
  await expectText('Ficha cambiada');
  await page.waitForTimeout(500);
  await page.goto(campaignUrl);
  await page.locator('.tabs').getByRole('link', { name: 'Historia', exact: true }).click();
  const e = page.getByRole('article', { name: /Primera sesión/ });
  await e.getByText('Pierde el mapa en el puerto.').waitFor();
  await e.getByText('El mapa es falso.').waitFor();
  await e.getByText('Se retira en esta sesión').waitFor();
  await page.getByRole('link', { name: /^Jugadores y fichas/ }).click();
  await page.locator('.member-row', { hasText: 'Nuevo Prueba' }).getByText('ha dejado la partida').waitFor();
  if (await page.getByLabel('Estado de la ficha de Nuevo Prueba').inputValue() !== 'retired') throw new Error('la ficha no está retirada');
  // y se deshace en la sesión
  await page.locator('.tabs').getByRole('link', { name: /Sesiones/ }).click();
  await page.locator('tr', { hasText: 'Primera sesión' }).click();
  await page.waitForURL(/\/sesiones\/.+/);
  await d.getByLabel(/^Al final de la sesión, /).first().selectOption({ label: 'Sigue' });
  await expectText('La ficha vuelve a estar activa');
  await page.waitForTimeout(300);
  // y en la historia de la ficha
  await page.goto(partySheetUrl.replace(/\/partida\/.*$/, '/historia'));
  await page.getByRole('article', { name: /Primera sesión/ }).getByText('Pierde el mapa en el puerto.').waitFor();
  await page.goto(campaignUrl);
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
  await go('aventuras');
  await expectText('Aventura importada'); // de una copia antigua (con duración y origen, que ya no existen)
  await go('jugadores');
  await expectText('Importado Prueba');
});

await check('el admin se quita el acceso a los datos de master (en Ajustes, D66) y deja de verlos', async () => {
  await go('ajustes');
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Datos de master' }) });
  await panel.locator('label.toggle', { hasText: 'Sí' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar' }).click();
  await expectText('Quitado');
  await panel.locator('label.toggle', { hasText: 'No' }).waitFor();
  if (!(await panel.locator('label.toggle', { hasText: 'No' }).locator('input').isDisabled())) throw new Error('el admin se lo podría volver a dar');
  await go('jugadores/demo-p2');
  await expectText('Un master te puede dar acceso');
  if (await page.getByText('Llega siempre tarde').count()) throw new Error('aún ve las notas');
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
    await login('jugadora@demo.local', 'Jugadora Demo');
    // arriba sale el nombre de su jugador, no el de la cuenta de Google
    await page.locator('.user-btn', { hasText: 'Marta Ejemplo' }).waitFor();
  });

  await check('jugadora: cambia sus datos de contacto', async () => {
    await page.locator('.user-btn').click();
    await page.getByRole('menuitem', { name: 'Mis datos de contacto' }).click();
    const d = page.getByRole('dialog');
    await page.waitForFunction(() => document.querySelector('[role=dialog] input[type=email]')?.value === 'marta@example.com', null, { timeout: 5000 });
    // centrada en la pantalla (no pegada arriba, dentro de la barra superior)
    const box = await d.boundingBox();
    if (Math.abs(box.y + box.height / 2 - 500) > 40) throw new Error(`ventana no centrada (arriba en ${Math.round(box.y)} px)`);
    await d.getByLabel('Teléfono').fill('611 222 333');
    await d.getByRole('button', { name: 'Guardar' }).click();
    await expectText('Datos de contacto guardados');
    await page.locator('.user-btn').click();
    await page.getByRole('menuitem', { name: 'Mis datos de contacto' }).click();
    await page.waitForFunction(() => document.querySelector('[role=dialog] input[type=tel]')?.value === '611 222 333', null, { timeout: 3000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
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

  await check('jugadora: solo cambia los campos del jugador', async () => {
    if (await page.locator('.sheet-page input').count()) throw new Error('puede escribir en campos que no son suyos');
    await page.locator('.sheet-page [data-ph="Equipo"]').click();
    await page.getByRole('dialog').locator('textarea').fill('- Cuerda\n- Antorcha');
    await page.getByRole('button', { name: 'Hecho' }).click();
    await page.waitForTimeout(1200);
    await go('fichas');
    await page.goto(`${BASE}/#/fichas/demo-c1`);
    await page.locator('.sheet-page li', { hasText: 'Antorcha' }).waitFor();
  });

  await check('jugadora: historia de su ficha y de su partida, sin notas de master', async () => {
    await go('fichas/demo-c1/historia');
    const e = page.getByRole('article', { name: /Primera sesión/ });
    await e.getByText('Llegan al pueblo costero.').waitFor();
    await e.locator('.photo img').first().waitFor({ timeout: 5000 }); // la foto se puede leer (reglas)
    if (await page.getByLabel('Notas de master del personaje').count()) throw new Error('ve las notas del personaje');
    if (await page.getByText('Nota antigua de la sesión').count()) throw new Error('ve las notas de la sesión');
    await go('partidas/demo-cp1/historia');
    await page.getByRole('article', { name: /Primera sesión/ }).getByText('Llegan al pueblo costero.').waitFor();
    if (await page.getByText('Notas de master').count()) throw new Error('ve las notas de master');
  });

  await check('jugadora: ve una sesión en solo lectura con el apunte de su personaje', async () => {
    await go('partidas/demo-cp1/sesiones/demo-s1');
    await expectText('Llegan al pueblo costero.');
    await expectText('Encuentra la llave del faro.');
    if (await page.getByRole('button', { name: 'Borrar sesión' }).count()) throw new Error('puede borrar la sesión');
    if (await page.locator('main textarea').count()) throw new Error('puede escribir en la sesión');
  });

  await check('jugadora: valora una partida terminada (D67)', async () => {
    await go('');
    const pend = page.locator('section', { has: page.getByRole('heading', { name: 'Partidas por valorar' }) });
    await pend.getByText('Partida terminada').waitFor();
    await pend.getByRole('link', { name: 'Valorar' }).click();
    await page.waitForURL(/#\/partidas\/demo-cp3\/valoracion$/);
    await page.getByRole('group', { name: 'Nota del 1 al 10' }).getByRole('button', { name: '8', exact: true }).click();
    await expectText('Nota guardada');
    await page.getByRole('group', { name: 'Nota del 1 al 10' }).getByRole('button', { name: '7', exact: true }).click(); // la cambia
    await expectText('Tu nota: 7');
    await page.getByLabel('Comentario para el master').fill('Me ha gustado mucho el final.');
    await page.getByLabel('Comentario para el master').press('Tab');
    await expectText('Comentario enviado al master');
    await go('');
    await page.getByRole('heading', { name: 'Hola, Marta' }).waitFor();
    if (await page.getByRole('heading', { name: 'Partidas por valorar' }).count()) throw new Error('sigue pendiente');
    // la partida activa no se puede valorar
    await go('partidas/demo-cp1');
    if (await page.locator('.tabs').getByRole('link', { name: 'Valoración' }).count()) throw new Error('puede valorar una partida sin terminar');
  });

  await check('jugadora: no ve las secciones de admin y master', async () => {
    for (const name of ['Juegos', 'Aventuras', 'Grupos', 'Jugadores', 'Usuarios', 'Ajustes']) {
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

/* ---------- como master: usuarios y acceso del admin a los datos de master ---------- */
if (process.argv.includes('--master')) {
  await check('master: entra, ve Usuarios y no puede cambiar a los admin ni a sí mismo', async () => {
    await login('master@example.com', 'Master Demo');
    await page.locator('.rail').getByRole('link', { name: 'Usuarios', exact: true }).click();
    const admin = page.locator('tr', { hasText: 'admin@demo.local' });
    await admin.waitFor();
    if (await admin.getByLabel('Rol').count()) throw new Error('puede cambiar el rol de un admin');
    if (await admin.getByRole('button', { name: /Dar de baja/ }).count()) throw new Error('puede dar de baja a un admin');
    const self = page.locator('tr', { hasText: 'master@example.com' });
    if (await self.getByLabel('Rol').count()) throw new Error('puede cambiarse el rol');
    const roles = await page.locator('form.panel').getByRole('combobox', { name: /^Rol/ }).locator('option').allTextContents();
    if (roles.includes('Admin')) throw new Error('puede dar el rol de admin');
  });

  await check('master: deja al admin ver los datos de master (en Ajustes, D66)', async () => {
    await go('ajustes');
    const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Datos de master' }) });
    await panel.locator('label.toggle', { hasText: 'No' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Permitir' }).click();
    await expectText('Permitido');
    await panel.locator('label.toggle', { hasText: 'Sí' }).waitFor();
  });

  await check('master: ve la media de la partida y el comentario sin leer (D67)', async () => {
    await go('');
    const box = page.locator('section', { has: page.getByRole('heading', { name: 'Comentarios sin leer' }) });
    await box.getByRole('link', { name: /Partida terminada/ }).click();
    await page.waitForURL(/#\/partidas\/demo-cp3\/valoracion$/);
    await page.locator('.kpi', { hasText: 'Nota media' }).getByText('7', { exact: true }).waitFor();
    await page.locator('.kpi', { hasText: 'Votos' }).getByText('1', { exact: false }).first().waitFor();
    const note = page.locator('article', { hasText: 'Me ha gustado mucho el final.' });
    await note.getByText('Marta Ejemplo').waitFor();
    await note.getByRole('button', { name: 'Marcar como leído' }).click();
    await note.getByText('Nuevo').waitFor({ state: 'detached' });
  });

  await check('master: ve las notas de master y el contacto que cambió la jugadora', async () => {
    await go('jugadores/demo-p1');
    await page.waitForFunction(() => document.querySelector('input[aria-label="Teléfono"]')?.value === '611 222 333', null, { timeout: 5000 });
    await go('jugadores/demo-p2');
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Notas de master"]')?.value === 'Llega siempre tarde', null, { timeout: 5000 });
  });
}

await check('sin errores en la consola', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
console.log('Todo correcto.');
