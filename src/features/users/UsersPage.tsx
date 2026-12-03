/* Usuarios (solo admin): quién puede entrar, con qué rol y a qué jugador corresponde. */
import { useState } from 'preact/hooks';
import { authUser, db, isAdmin, loaded, players, users } from '@/app/state';
import type { AppUser, Role, WithId } from '@/domain/types';
import { ROLE_HELP, ROLE_LABEL, ROLES } from '@/domain/roles';
import { isValidEmail, normalizeEmail } from '@/domain/text';
import { Icon } from '@/ui/Icon';
import { Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { Field, Select, Toggle } from '@/ui/form';
import { confirmDialog, done, run, toast } from '@/ui/feedback';

const roleOptions = ROLES.map(r => ({ value: r, label: ROLE_LABEL[r] }));
/** Jugadores que se pueden vincular: con el rol master, solo los marcados como master (y el actual, avisando). */
const playerOptions = (role: Role, current = '') => [
  { value: '', label: '— Ninguno —' },
  ...players.value
    .filter(p => role !== 'master' || p.isMaster || p.id === current)
    .map(p => ({ value: p.id, label: role === 'master' && !p.isMaster ? `${p.name} (no es master)` : p.name })),
];
const masterHint = () => (players.value.some(p => p.isMaster) ? 'Solo jugadores marcados como master' : 'Ningún jugador está marcado como master (se marca en Jugadores)');

export function UsersPage() {
  if (!isAdmin.value) return <div class="panel"><Empty icon="lock" title="Solo para el administrador" /></div>;
  if (!loaded.value.users) return <Loading />;
  return (
    <>
      <PageHeader title="Usuarios" sub="Cuentas de Google que pueden entrar en la web. Quien no esté aquí no ve nada." />
      <AddUser />
      <section class="panel" style={{ marginTop: 'var(--sp-5)' }}>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Correo</th><th>Rol</th><th>Jugador</th><th>Activo</th><th /></tr></thead>
            <tbody>{users.value.map(u => <UserRow key={u.id} u={u} />)}</tbody>
          </table>
        </div>
      </section>
      <p class="muted small" style={{ marginTop: 'var(--sp-4)' }}>
        {ROLES.map(r => <span key={r}><b>{ROLE_LABEL[r]}</b>: {ROLE_HELP[r]}. </span>)}
        El jugador vinculado es el que ve sus fichas y partidas cuando entra con rol de jugador.
      </p>
    </>
  );
}

function UserRow({ u }: { u: WithId<AppUser> }) {
  const self = u.id === authUser.value?.email;
  const save = (patch: Partial<AppUser>) => {
    const next = { ...u, ...patch };
    if (next.role === 'player' && !next.playerId) {
      toast('Un usuario con rol de jugador necesita un jugador vinculado.', 'error');
      return;
    }
    void run(() => db().repos.users.update(u.id, patch));
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: `¿Quitar el acceso a ${u.id}?`, message: 'Ya no podrá entrar en la web. Sus datos de jugador no se borran.', confirm: 'Quitar acceso', danger: true });
    if (ok) void run(() => db().repos.users.remove(u.id), 'Acceso quitado');
  };
  return (
    <tr>
      <td>{u.id}{self && <span class="muted"> (tú)</span>}</td>
      <td><Select value={u.role} options={roleOptions} ariaLabel="Rol" disabled={self} onChange={(r: Role) => save({ role: r })} /></td>
      <td><Select value={u.playerId ?? ''} options={playerOptions(u.role, u.playerId)} ariaLabel="Jugador vinculado" onChange={v => save({ playerId: v || undefined })} /></td>
      <td><Toggle label="" checked={u.active} disabled={self} onChange={v => save({ active: v })} /></td>
      <td><IconButton icon="trash" label="Quitar acceso" danger disabled={self} onClick={remove} /></td>
    </tr>
  );
}

function AddUser() {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('master');
  const [playerId, setPlayerId] = useState('');
  const clean = normalizeEmail(email);
  const exists = users.value.some(u => u.id === clean);
  const valid = isValidEmail(clean) && !exists && (role !== 'player' || !!playerId);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!valid) return;
    const data: AppUser = { role, active: true, ...(playerId ? { playerId } : {}) };
    if (await done(() => db().repos.users.set(clean, data), `${clean} ya puede entrar`)) {
      setEmail(''); setPlayerId('');
    }
  };
  return (
    <form class="panel" onSubmit={submit}>
      <h2><Icon name="plus" />Dar acceso</h2>
      <div class="form">
        <Field label="Correo de Google" hint={exists ? 'Ya tiene acceso' : undefined}>
          <input class="input" type="email" value={email} placeholder="nombre@gmail.com" onInput={e => setEmail((e.currentTarget as HTMLInputElement).value)} />
        </Field>
        <Field label="Rol" hint={ROLE_HELP[role]}>
          <Select value={role} options={roleOptions} onChange={(r: Role) => {
            setRole(r);
            if (r === 'master' && playerId && !players.value.find(p => p.id === playerId)?.isMaster) setPlayerId('');
          }} />
        </Field>
        <Field label="Jugador" hint={role === 'player' ? 'Obligatorio para el rol de jugador' : role === 'master' ? `Opcional. ${masterHint()}` : 'Opcional'}>
          <Select value={playerId} options={playerOptions(role)} onChange={setPlayerId} />
        </Field>
      </div>
      <div class="row end" style={{ marginTop: 'var(--sp-4)' }}>
        <button class="btn btn-primary" type="submit" disabled={!valid}><Icon name="check" />Dar acceso</button>
      </div>
    </form>
  );
}
