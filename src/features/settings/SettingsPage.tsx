/* Ajustes: listas editables (duración y origen de las aventuras) y, para el admin, copia de seguridad. */
import { useState } from 'preact/hooks';
import { adventures, db, isAdmin, lists, loaded } from '@/app/state';
import type { ListName, ListOption } from '@/domain/types';
import { LIST_LABELS, addOption, moveOption, renameOption } from '@/domain/lists';
import { Icon } from '@/ui/Icon';
import { IconButton, Loading, PageHeader } from '@/ui/bits';
import { TextInput } from '@/ui/form';
import { confirmDialog, run } from '@/ui/feedback';
import { BackupPanel } from './BackupPanel';

export function SettingsPage() {
  if (!loaded.value.lists) return <Loading />;
  return (
    <>
      <PageHeader title="Ajustes" sub="Listas de opciones que se usan en el resto de la web." />
      <div class="grid">
        {(Object.keys(LIST_LABELS) as ListName[]).map(name => (
          <div key={name} class="c6"><ListEditor name={name} /></div>
        ))}
        {isAdmin.value && <div class="c12"><BackupPanel /></div>}
      </div>
    </>
  );
}

function ListEditor({ name }: { name: ListName }) {
  const items = lists.value[name];
  const [label, setLabel] = useState('');
  const save = (next: ListOption[]) => run(() => db().repos.config.update('lists', { [name]: next }));
  const remove = async (o: ListOption) => {
    const field = name === 'adventureDurations' ? 'duration' : 'origin';
    const using = adventures.value.filter(a => a[field] === o.id);
    if (using.length) {
      await confirmDialog({
        title: 'No se puede quitar', confirm: 'Entendido',
        message: `La ${using.length === 1 ? 'usa la aventura' : `usan ${using.length} aventuras:`} ${using.slice(0, 5).map(a => `«${a.name}»`).join(', ')}${using.length > 5 ? '…' : ''}. Cámbiales antes la opción, o renómbrala.`,
      });
      return;
    }
    const ok = await confirmDialog({ title: `¿Quitar «${o.label}»?`, confirm: 'Quitar', danger: true });
    if (ok) void save(items.filter(x => x.id !== o.id));
  };
  return (
    <section class="panel">
      <h2>{LIST_LABELS[name].title}</h2>
      <div class="items">
        {items.map((o, i) => (
          <div key={o.id} class="item" style={{ padding: '2px 0' }}>
            <TextInput class="input-plain grow" value={o.label} required ariaLabel="Nombre de la opción"
              onCommit={v => save(renameOption(items, o.id, v))} />
            <IconButton icon="up" label="Subir" disabled={i === 0} onClick={() => save(moveOption(items, o.id, -1))} />
            <IconButton icon="down" label="Bajar" disabled={i === items.length - 1} onClick={() => save(moveOption(items, o.id, 1))} />
            <IconButton icon="trash" label="Quitar" danger onClick={() => remove(o)} />
          </div>
        ))}
      </div>
      <form class="row" style={{ marginTop: 'var(--sp-3)' }}
        onSubmit={e => { e.preventDefault(); if (label.trim()) { void save(addOption(items, label)); setLabel(''); } }}>
        <input class="input" value={label} placeholder="Nueva opción" aria-label="Nueva opción"
          onInput={e => setLabel((e.currentTarget as HTMLInputElement).value)} />
        <button class="btn" type="submit" disabled={!label.trim()}><Icon name="plus" />Añadir</button>
      </form>
    </section>
  );
}
