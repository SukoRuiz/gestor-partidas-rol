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
  await page.getByRole('dialog').getByRole('textbox').last().fill('Fuerza | número\nDestreza\nSuerte');
  await page.getByRole('dialog').getByRole('button', { name: /Añadir 3 campos/ }).click();
  await expectText('3 campos · 0 editables por el jugador');
  await expectText('destreza');
});

await check('marca un campo como editable por el jugador', async () => {
  await page.locator('.frow').first().getByText('Jugador').click();
  await expectText('3 campos · 1 editables por el jugador');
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
  await expectText('4 campos');
});

await check('quita un campo tras confirmar', async () => {
  await page.locator('.frow', { hasText: 'suerte' }).getByRole('button', { name: 'Quitar campo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar campo' }).click();
  await expectText('3 campos');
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
  await page.getByPlaceholder('Nombre', { exact: true }).fill('Nuevo Prueba');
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
  if (await form.getByLabel('Correo de Google', { exact: true }).inputValue() !== '') throw new Error('el formulario no se ha vaciado');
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

await check('borra el juego de prueba', async () => {
  await go('juegos');
  await page.getByRole('link', { name: /Juego de prueba/ }).click();
  await page.getByRole('button', { name: 'Borrar juego' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar juego' }).click();
  await page.waitForURL(/#\/juegos$/);
  await expectGone('Juego de prueba');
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

await check('sin errores en la consola', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
console.log('Todo correcto.');
