/* Ajustes (admin y masters): privacidad de los datos de master y copia de seguridad. */
import { adminMasterData, db, loaded, role } from '@/app/state';
import { canTogglePrivacy } from '@/domain/roles';
import { Icon } from '@/ui/Icon';
import { Loading, PageHeader } from '@/ui/bits';
import { Toggle } from '@/ui/form';
import { confirmDialog, run } from '@/ui/feedback';
import { BackupPanel } from './BackupPanel';

export function SettingsPage() {
  if (!loaded.value.privacy) return <Loading />;
  return (
    <>
      <PageHeader title="Ajustes" sub="Privacidad de los datos de master y copia de seguridad." />
      <div class="grid">
        <div class="c12"><PrivacyPanel /></div>
        <div class="c12"><BackupPanel /></div>
      </div>
    </>
  );
}

/**
 * Si los admin (desarrollo y soporte) pueden ver los datos de master: notas privadas, valoraciones y
 * comentarios (D66). Lo activa un master; un admin solo lo puede desactivar.
 */
function PrivacyPanel() {
  const on = adminMasterData.value;
  const can = canTogglePrivacy(role.value, on);
  const toggle = async (next: boolean) => {
    const ok = await confirmDialog(next
      ? {
        title: '¿Dejar que los admin vean los datos de master?',
        message: 'Podrán leer y cambiar las notas de master (de jugadores, fichas, aventuras y sesiones), los enlaces de las aventuras y las valoraciones de las partidas (la media y los comentarios). Lo puedes quitar cuando quieras.',
        confirm: 'Permitir',
      }
      : {
        title: '¿Dejar de mostrar los datos de master a los admin?',
        message: role.value === 'admin' ? 'Dejarás de verlos. Solo un master puede volver a activarlo.' : 'Los admin dejarán de verlos hasta que lo vuelvas a activar.',
        confirm: 'Quitar', danger: role.value === 'admin',
      });
    if (ok) void run(() => db().repos.config.set('privacy', { adminMasterData: next }), next ? 'Permitido' : 'Quitado');
  };
  return (
    <section class="panel">
      <h2><Icon name="lock" />Datos de master</h2>
      <div class="row wrap">
        <p class="grow" style={{ margin: '0' }}>
          Los admin pueden ver los datos de master <span class="muted small">(notas privadas, enlaces de las aventuras, valoraciones y comentarios)</span>
        </p>
        <Toggle label={on ? 'Sí' : 'No'} checked={on} disabled={!can} onChange={v => void toggle(v)} />
      </div>
      <p class="muted small">
        {role.value === 'admin'
          ? (on ? 'Lo ha permitido un master. Puedes quitarlo, pero solo un master lo puede volver a activar.' : 'Solo un master lo puede activar.')
          : 'Es para todos los admin. Las notas de los jugadores siguen siendo anónimas: nadie ve quién ha puesto cada nota.'}
      </p>
    </section>
  );
}
