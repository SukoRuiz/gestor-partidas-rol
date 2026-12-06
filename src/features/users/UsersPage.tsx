/* Usuarios (admin y master): quién puede entrar, con qué rol y a qué jugador corresponde.
 * El master gestiona masters y jugadores; a los admin solo les da o quita el acceso a los datos de master (D58). */
import { useState } from 'preact/hooks';
import { authUser, db, isStaff, loaded, players, role as myRole, users } from '@/app/state';
import { href } from '@/app/router';
import type { AppUser, Role, WithId } from '@/domain/types';
import { ROLE_HELP, ROLE_LABEL, ROLES, assignableRoles, canManageUser, canToggleMasterAccess } from '@/domain/roles';
import { isValidEmail, normalizeEmail } from '@/domain/text';
import { Icon } from '@/ui/Icon';
import { Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Field, Select, Toggle } from '@/ui/form';
import { confirmDialog, done, run, toast } from '@/ui/feedback';

const roleOptions = (roles: Role[]) => roles.map(r => ({ value: r, label: ROLE_LABEL[r] }));
/** Jugadores que se pueden vincular: con el rol master, solo los marcados como master (y el actual, avisando). */
const playerOptions = (role: Role, current = '') => [
  { value: '', label: '— Ninguno —' },
  ...players.value
    .filter(p => role !== 'master' || p.isMaster || p.id === current)
    .map(p => ({ value: p.id, label: role === 'master' && !p.isMaster ? `${p.name} (no es master)` : p.name })),
];
const masterHint = () => (players.value.some(p => p.isMaster) ? 'Solo jugadores marcados como master' : 'Ningún jugador está marcado como master (se marca en Jugadores)');
const myEmail = () => authUser.value?.email ?? '';

export function UsersPage() {
  if (!isStaff.value) return <div class="panel"><Empty icon="lock" title="Solo para admin y masters" /></div>;
  if (!loaded.value.users) return <Loading />;
  const anyAdmin = users.value.some(u => u.role === 'admin');
  return (
    <>
      <PageHeader title="Usuarios" sub="Cuentas de Google que pueden entrar en la web. Quien no esté aquí no ve nada." />
      <GrantAccess />
      <section class="panel" style={{ marginTop: 'var(--sp-5)' }}>
        <div class="table-wrap">
          <table class="table">
            <thead><tr>
              <th>Correo</th><th>Rol</th><th>Jugador</th><th>Activo</th>
              {anyAdmin && <th title="Solo admins: puede ver los datos privados de los masters (lo decide un master)">Datos de master</th>}
              <th />
            </tr></thead>
            <tbody>{users.value.map(u => <UserRow key={u.id} u={u} accessColumn={anyAdmin} />)}</tbody>
          </table>
        </div>
      </section>
      <p class="muted small" style={{ marginTop: 'var(--sp-4)' }}>
        {ROLES.map(r => <span key={r}><b>{ROLE_LABEL[r]}</b>: {ROLE_HELP[r]}. </span>)}
        El jugador vinculado es el que ve sus fichas y partidas cuando entra con rol de jugador.
        Nadie se puede cambiar a sí mismo, y un master no puede cambiar a los admin.
      </p>
    </>
  );
}

function UserRow({ u, accessColumn }: { u: WithId<AppUser>; accessColumn: boolean }) {
  const self = u.id === myEmail();
  const can = canManageUser(myRole.value, myEmail(), u);
  const roles = assignableRoles(myRole.value);
  const save = (patch: Partial<AppUser>) => {
    const next = { ...u, ...patch };
    if (next.role === 'player' && !next.playerId) {
      toast('Un usuario con rol de jugador necesita un jugador vinculado.', 'error');
      return;
    }
    // el acceso a los datos de master solo tiene sentido en un admin
    if (patch.role && patch.role !== 'admin' && u.masterDataAccess) patch = { ...patch, masterDataAccess: undefined };
    void run(() => db().repos.users.update(u.id, patch));
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: `¿Dar de baja a ${u.id}?`, message: 'Ya no podrá entrar en la web. Sus datos de jugador no se borran.', confirm: 'Dar de baja', danger: true });
    if (ok) void run(() => db().repos.users.remove(u.id), 'Usuario dado de baja');
  };
  const toggleAccess = async (on: boolean) => {
    if (on) {
      const ok = await confirmDialog({
        title: `¿Dar acceso a los datos de master a ${u.id}?`,
        message: 'Podrá leer y cambiar las notas de master (de jugadores, fichas, aventuras y sesiones) y los enlaces de las aventuras. Se lo puedes quitar cuando quieras.',
        confirm: 'Dar acceso',
      });
      if (!ok) return;
    }
    void run(() => db().repos.users.update(u.id, { masterDataAccess: on || undefined }), on ? 'Acceso dado' : 'Acceso quitado');
  };
  const pl = u.playerId ? players.value.find(p => p.id === u.playerId) : null;
  return (
    <tr>
      <td>{u.id}{self && <span class="muted"> (tú)</span>}</td>
      <td>{can
        ? <Select value={u.role} options={roleOptions(roles.includes(u.role) ? roles : [u.role, ...roles])} ariaLabel="Rol" onChange={(r: Role) => save({ role: r })} />
        : ROLE_LABEL[u.role]}</td>
      <td>{can
        ? <Select value={u.playerId ?? ''} options={playerOptions(u.role, u.playerId)} ariaLabel="Jugador vinculado" onChange={v => save({ playerId: v || undefined })} />
        : pl ? <a href={href('jugadores', pl.id)}>{pl.name}</a> : <span class="muted">—</span>}</td>
      <td><Toggle label="" checked={u.active} disabled={!can} onChange={v => save({ active: v })} /></td>
      {accessColumn && (
        <td>{u.role === 'admin'
          ? <Toggle label={u.masterDataAccess ? 'Sí' : 'No'} checked={!!u.masterDataAccess} disabled={!canToggleMasterAccess(myRole.value, u)} onChange={toggleAccess} />
          : null}</td>
      )}
      <td>{can && <IconButton icon="trash" label={`Dar de baja a ${u.id}`} danger onClick={remove} />}</td>
    </tr>
  );
}

/**
 * Dar acceso a una cuenta de Google. En la página de un jugador, ya vinculado a él (y con su correo de
 * contacto propuesto).
 */
export function GrantAccess({ playerId: fixedPlayer, email: proposed = '', isMaster = false, compact = false }: {
  playerId?: string; email?: string; isMaster?: boolean; compact?: boolean;
}) {
  const roles = assignableRoles(myRole.value);
  const [email, setEmail] = useState(proposed);
  const [role, setRole] = useState<Role>(fixedPlayer ? (isMaster ? 'master' : 'player') : 'master');
  const [playerId, setPlayerId] = useState(fixedPlayer ?? '');
  const clean = normalizeEmail(email);
  const exists = users.value.some(u => u.id === clean);
  const valid = isValidEmail(clean) && !exists && (role !== 'player' || !!playerId);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!valid) return;
    const data: AppUser = { role, active: true, ...(playerId ? { playerId } : {}) };
    if (await done(() => db().repos.users.set(clean, data), `${clean} ya puede entrar`)) {
      setEmail('');
      if (!fixedPlayer) setPlayerId('');
    }
  };
  const fields = (
    <div class="form">
      <Field label="Correo de Google" hint={exists ? 'Ya tiene acceso' : undefined}>
        <input class="input" type="email" value={email} placeholder="nombre@gmail.com" onInput={e => setEmail((e.currentTarget as HTMLInputElement).value)} />
      </Field>
      <Field label="Rol" hint={ROLE_HELP[role]}>
        <Select value={role} options={roleOptions(roles)} onChange={(r: Role) => {
          setRole(r);
          if (!fixedPlayer && r === 'master' && playerId && !players.value.find(p => p.id === playerId)?.isMaster) setPlayerId('');
        }} />
      </Field>
      {!fixedPlayer && (
        <Field label="Jugador" hint={role === 'player' ? 'Obligatorio para el rol de jugador' : role === 'master' ? `Opcional. ${masterHint()}` : 'Opcional'}>
          <Select value={playerId} options={playerOptions(role)} onChange={setPlayerId} />
        </Field>
      )}
    </div>
  );
  const button = <button class="btn btn-primary" type="submit" disabled={!valid}><Icon name="check" />Dar acceso</button>;
  if (compact) {
    return <form class="stack" onSubmit={submit}>{fields}<div class="row end">{button}</div></form>;
  }
  return (
    <form class="panel" onSubmit={submit}>
      <h2><Icon name="plus" />Dar acceso</h2>
      {fields}
      <div class="row end" style={{ marginTop: 'var(--sp-4)' }}>{button}</div>
    </form>
  );
}
