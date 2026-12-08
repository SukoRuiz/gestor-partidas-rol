/* Capa de acceso a datos: interfaces.
 *
 * La app solo habla con estas interfaces. Cada backend (hoy Firebase; en el futuro PocketBase en el
 * NAS; en desarrollo, uno en memoria) las implementa en src/data/adapters/<backend>/.
 * Ver docs/05-arquitectura.md.
 */
import type {
  Adventure, AdventureNotes, AppUser, Campaign, Character, CharacterNotes, Game, Group, Layout, LayoutImage, Meta, Player,
  PlayerContact, PlayerNotes, Portrait, PrivacyConfig, Rating, RatingComment, RatingTotals, Saga, Session, SessionImage, SessionNotes, WithId,
} from '@/domain/types';

export type Unsubscribe = () => void;

/** Filtro simple para consultas (los que necesitan las reglas de seguridad del rol jugador). */
export interface Filter {
  field: string;
  op: '==' | 'array-contains';
  value: string | number | boolean;
}

/** Datos que escribe la app (la capa de datos añade createdAt/updatedAt/updatedBy). */
export type Data<T> = Omit<T, keyof Meta>;

export interface Repo<T> {
  list(filter?: Filter): Promise<WithId<T>[]>;
  get(id: string): Promise<WithId<T> | null>;
  /** Crea con id nuevo (o con el id dado) y devuelve el id. */
  create(data: Data<T>, id?: string): Promise<string>;
  /** Crea o sustituye entero. */
  set(id: string, data: Data<T>): Promise<void>;
  /** Cambia solo los campos de primer nivel indicados; un campo con valor `undefined` se quita. */
  update(id: string, patch: Partial<Data<T>>): Promise<void>;
  /**
   * Como update, pero con rutas: "values.fuerza" cambia solo esa clave dentro del mapa `values`
   * (sin pisar lo que otro haya cambiado a la vez en otras claves). `undefined` la quita.
   */
  updatePaths(id: string, paths: Record<string, unknown>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Escucha cambios de la colección (o de lo que cumple el filtro). */
  watch(cb: (items: WithId<T>[]) => void, onError: (e: Error) => void, filter?: Filter): Unsubscribe;
  /** Escucha cambios de un documento (null si no existe). */
  watchOne(id: string, cb: (item: WithId<T> | null) => void, onError: (e: Error) => void): Unsubscribe;
  /** Id nuevo sin crear nada (para preparar escrituras en lote). */
  newId(): string;
}

/** Colecciones del modelo. */
export interface Collections {
  users: AppUser;
  games: Game;
  players: Player;
  playerContacts: PlayerContact;
  playerNotes: PlayerNotes;
  groups: Group;
  /** Ajustes: config/privacy. */
  config: PrivacyConfig;
  layouts: Layout;
  layoutImages: LayoutImage;
  characters: Character;
  portraits: Portrait;
  characterNotes: CharacterNotes;
  sagas: Saga;
  adventures: Adventure;
  adventureNotes: AdventureNotes;
  campaigns: Campaign;
  sessions: Session;
  sessionNotes: SessionNotes;
  sessionImages: SessionImage;
  ratings: Rating;
  ratingTotals: RatingTotals;
  ratingComments: RatingComment;
}
export const COLLECTIONS: CollectionName[] = [
  'users', 'games', 'players', 'playerContacts', 'playerNotes', 'groups', 'config', 'layouts', 'layoutImages', 'characters', 'portraits',
  'characterNotes', 'sagas', 'adventures', 'adventureNotes', 'campaigns', 'sessions', 'sessionNotes', 'sessionImages',
  'ratings', 'ratingTotals', 'ratingComments',
];
/**
 * Datos privados de master (D58): solo los leen los masters y el admin si un master se lo permite en Ajustes.
 * También la suma de notas y los comentarios de las valoraciones (D67).
 */
export const MASTER_COLLECTIONS: CollectionName[] = ['playerNotes', 'characterNotes', 'adventureNotes', 'sessionNotes', 'ratingTotals', 'ratingComments'];
/** Solo las lee el propio jugador (sus notas a las partidas, anónimas): no entran en las copias (D67). */
export const PLAYER_ONLY_COLLECTIONS: CollectionName[] = ['ratings'];
export type CollectionName = keyof Collections;

/** Escritura dentro de un lote (todas o ninguna). En 'update' se admiten rutas ("values.fuerza"). */
export type BatchOp =
  | { op: 'set'; col: CollectionName; id: string; data: object }
  | { op: 'update'; col: CollectionName; id: string; data: object }
  | { op: 'delete'; col: CollectionName; id: string }
  /**
   * Suma (o resta) a campos numéricos sin leerlos antes; crea el documento si no existe (empezando en 0).
   * Para la suma de notas de las valoraciones, que el jugador no puede leer (D67).
   */
  | { op: 'increment'; col: CollectionName; id: string; data: Record<string, number> };

export interface AuthUser {
  email: string;
  name: string;
  photoURL?: string;
}

export interface AuthService {
  /** Se llama al arrancar (con la sesión recordada o null) y en cada cambio. */
  onChange(cb: (u: AuthUser | null) => void): Unsubscribe;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

export interface Backend {
  /** Nombre para mostrar en avisos y diagnóstico. */
  name: string;
  auth: AuthService;
  repos: { [K in CollectionName]: Repo<Collections[K]> };
  batch(ops: BatchOp[]): Promise<void>;
}
