/* Marco de la app: pantallas de acceso, barra de iconos, barra superior y la sección actual. */
import { useEffect, useState } from 'preact/hooks';
import { Fragment, type ComponentType } from 'preact';
import { createPortal } from 'preact/compat';
import { authUser, isAdmin, isStaff, me, myName, signIn, signOut, startError, status } from './state';
import { href, route } from './router';
import { Icon, type IconName } from '@/ui/Icon';
import { ROLE_LABEL } from '@/domain/roles';
import { Avatar, Loading } from '@/ui/bits';
import { ConfirmHost, Toasts } from '@/ui/feedback';
import { HomePage } from '@/features/home/HomePage';
import { startMemberNameSync } from '@/features/campaigns/sync';
import { startFase11Upgrade, startLayoutUpgrade, startPartidasUpgrade, startMasterDataUpgrade, startPrivacyUpgrade } from '@/features/settings/upgrade';
import { MyContactDialog } from '@/features/players/Contact';
import { GamesSection } from '@/features/games/GamesSection';
import { PlayersSection } from '@/features/players/PlayersSection';
import { GroupsSection } from '@/features/groups/GroupsSection';
import { UsersPage } from '@/features/users/UsersPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { CharactersSection } from '@/features/characters/CharactersSection';
import { CampaignsSection } from '@/features/campaigns/CampaignsSection';
import { AdventuresSection } from '@/features/adventures/AdventuresSection';
import { StatsSection } from '@/features/stats/StatsSection';

const ICON_URL = './icons/icon.svg';

interface NavItem {
  section: string;
  label: string;
  title: string;
  icon: IconName;
  page: ComponentType;
  /** Quién la ve. */
  who: 'all' | 'staff' | 'admin';
  /** En el móvil va dentro de "Más". */
  extra?: boolean;
  soon?: boolean;
}


const NAV: NavItem[] = [
  { section: '', label: 'Inicio', title: 'Inicio', icon: 'home', page: HomePage, who: 'all' },
  { section: 'juegos', label: 'Juegos', title: 'Juegos', icon: 'games', page: GamesSection, who: 'staff' },
  { section: 'aventuras', label: 'Aventuras', title: 'Aventuras', icon: 'book', page: AdventuresSection, who: 'staff' },
  { section: 'partidas', label: 'Partidas', title: 'Partidas', icon: 'campaigns', page: CampaignsSection, who: 'all' },
  { section: 'grupos', label: 'Grupos', title: 'Grupos', icon: 'groups', page: GroupsSection, who: 'staff' },
  { section: 'jugadores', label: 'Jugadores', title: 'Jugadores', icon: 'players', page: PlayersSection, who: 'staff', extra: true },
  { section: 'fichas', label: 'Fichas', title: 'Fichas', icon: 'sheets', page: CharactersSection, who: 'all', extra: true },
  { section: 'estadisticas', label: 'Datos', title: 'Estadísticas', icon: 'stats', page: StatsSection, who: 'all', extra: true },
  { section: 'usuarios', label: 'Usuarios', title: 'Usuarios', icon: 'users', page: UsersPage, who: 'staff', extra: true },
  { section: 'ajustes', label: 'Ajustes', title: 'Ajustes', icon: 'settings', page: SettingsPage, who: 'staff', extra: true },
];

const ADMIN_AREA = ['usuarios', 'ajustes'];

export function App() {
  return (
    <>
      {status.value === 'ready' ? <Shell /> : <Gate />}
      <Toasts />
      <ConfirmHost />
    </>
  );
}

/* ---------- pantallas antes de entrar ---------- */
function Gate() {
  const s = status.value;
  return (
    <main class="gate">
      <div class="gate-box">
        <img src={ICON_URL} alt="" />
        <h1>Gestor de Partidas de Rol</h1>
        {s === 'loading' && <Loading />}
        {s === 'signedOut' && (
          <>
            <p class="muted">Juegos, aventuras, grupos, partidas, sesiones y fichas de personaje.</p>
            <button class="btn btn-google" onClick={signIn}><GoogleLogo />Entrar con Google</button>
          </>
        )}
        {s === 'noAccess' && (
          <>
            <p>La cuenta <b>{authUser.value?.email}</b> no tiene acceso.</p>
            <p class="muted">Pide a tu master que te dé de alta con este correo.</p>
            <button class="btn" onClick={signOut}><Icon name="logout" />Entrar con otra cuenta</button>
          </>
        )}
        {s === 'error' && (
          <>
            <p>No se ha podido arrancar la aplicación.</p>
            <p class="muted small">{startError.value}</p>
            <button class="btn" onClick={() => location.reload()}>Reintentar</button>
          </>
        )}
      </div>
    </main>
  );
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/* ---------- la app ---------- */
function visible(item: NavItem) {
  return item.who === 'all' || (item.who === 'staff' && isStaff.value) || (item.who === 'admin' && isAdmin.value);
}

function Shell() {
  const r = route.value;
  const items = NAV.filter(visible);
  const current = items.find(i => i.section === r.section) ?? items[0]!;
  const Page = current.page;
  // separador antes de la zona de administración (Usuarios / Ajustes)
  const firstAdminArea = items.findIndex(i => ADMIN_AREA.includes(i.section));
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [r.section]);
  // copia de los nombres de personaje en las partidas (solo actúa con admin o master)
  useEffect(() => startMemberNameSync(), []);
  // datos antiguos al formato con datos privados de master (solo actúa quien los puede ver; D58)
  useEffect(() => startMasterDataUpgrade(), []);
  useEffect(() => startLayoutUpgrade(), []);
  // fase 11: aventuras sin duración ni origen, jugadores de sesión en su partida (D64, D68) y permiso de los admin en Ajustes (D66)
  useEffect(() => startFase11Upgrade(), []);
  useEffect(() => startPartidasUpgrade(), []);
  useEffect(() => startPrivacyUpgrade(), []);

  return (
    <>
      <nav class="rail" aria-label="Secciones">
        <a class="rail-logo" href={href()} title="Inicio"><img src={ICON_URL} alt="Gestor de Partidas de Rol" /></a>
        {items.map((i, n) => (
          <Fragment key={i.section}>
            {n === firstAdminArea && <span class="rail-sep" />}
            <a href={href(i.section)} class={`rail-item ${i === current ? 'on' : ''} ${i.extra ? 'extra' : ''} ${i.soon ? 'soon' : ''}`}
              aria-current={i === current ? 'page' : undefined} title={i.soon ? `${i.title} (próximamente)` : i.title}>
              <Icon name={i.icon} size={22} />{i.label}
            </a>
          </Fragment>
        ))}
        {items.some(i => i.extra) && (
          <div class="user-menu rail-more">
            <button class={`rail-item ${items.some(i => i.extra && i === current) ? 'on' : ''}`} onClick={() => setMore(!more)} aria-expanded={more}>
              <Icon name="more" size={22} />Más
            </button>
            {more && (
              <div class="popup rail-more-pop">
                {items.filter(i => i.extra).map(i => (
                  <a key={i.section} class="popup-item" href={href(i.section)}><Icon name={i.icon} />{i.title}</a>
                ))}
              </div>
            )}
          </div>
        )}
      </nav>
      <div class="app">
        <header class="topbar">
          <div class="topbar-title">{current.title}<small>Gestor de Partidas de Rol</small></div>
          <span class="spacer" />
          <UserMenu />
        </header>
        <main class="page"><Page /></main>
      </div>
    </>
  );
}

function UserMenu() {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState(false);
  const u = authUser.value;
  const m = me.value;
  if (!u || !m) return null;
  return (
    <div class="user-menu" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
      <button class="user-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
        <span class="who">{myName.value}<small>{ROLE_LABEL[m.role]}</small></span>
        <Avatar name={myName.value} color="var(--c-red)" size={38} />
      </button>
      {open && (
        <div class="popup" role="menu" onClick={() => setOpen(false)}>
          <div class="popup-info">{u.name !== myName.value && <>Cuenta de Google: {u.name}<br /></>}{u.email}<br />{ROLE_LABEL[m.role]}</div>
          {m.playerId && <button class="popup-item" role="menuitem" onClick={() => setContact(true)}><Icon name="mail" />Mis datos de contacto</button>}
          <button class="popup-item" role="menuitem" onClick={signOut}><Icon name="logout" />Cerrar sesión</button>
        </div>
      )}
      {/* fuera de la barra superior (su desenfoque encerraría la ventana arriba): centrada en la pantalla */}
      {contact && m.playerId && createPortal(<MyContactDialog playerId={m.playerId} onClose={() => setContact(false)} />, document.body)}
    </div>
  );
}
