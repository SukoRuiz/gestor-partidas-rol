/* Tipos del modelo de datos (docs/03-modelo-datos.md).
 * Sin dependencias: ni Preact ni Firebase. */

/** Marca de creación y modificación que la capa de datos añade a todos los documentos. */
export interface Meta {
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type WithId<T> = T & { id: string };

/* ---------- usuarios ---------- */

export type Role = 'admin' | 'master' | 'player';

/** users/{correo en minúsculas} */
export interface AppUser extends Meta {
  role: Role;
  active: boolean;
  /** Jugador asociado (obligatorio para el rol jugador; opcional para el resto). */
  playerId?: string;
  /**
   * Obsoleto (D66): el acceso del admin a los datos de master está ahora en Ajustes (config/privacy).
   * Solo se lee para pasarlo allí la primera vez y quitarlo.
   */
  masterDataAccess?: boolean;
}

/* ---------- juegos y campos ---------- */

export type FieldKind = 'text' | 'longText' | 'number' | 'check' | 'dot' | 'steps' | 'portrait' | 'table' | 'formula';
export type ColumnKind = 'text' | 'number' | 'check' | 'dot';
export type Align = 'left' | 'center' | 'right';

export interface TableColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  /** Ancho relativo (las columnas se reparten la tabla en proporción). */
  width: number;
}

export interface FieldDef {
  /** Identificador estable dentro del juego: es donde se guarda el valor en la ficha. No cambia nunca. */
  key: string;
  label: string;
  /** Grupo en el editor ("Identidad", "Reservas"…). */
  group: string;
  kind: FieldKind;
  /** El jugador puede modificarlo desde su ficha. */
  playerEditable: boolean;
  /** Valores por defecto al dibujar el campo en un layout. */
  defaults?: { fontSize?: number; align?: Align };
  /** Solo tablas. */
  table?: { rows: number; columns: TableColumn[] };
  /** Solo fórmulas: se calcula con otros campos ({clave}); no se guarda en la ficha (domain/formula.ts). */
  formula?: string;
}

/** Estilo de un elemento de texto (Markdown). Lo que no se define se hereda. */
export interface TextElementStyle {
  fontFamily?: string;
  fontSize?: number;      // base: en px; elementos: relativo a la base (1 = igual)
  color?: string;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  textTransform?: 'none' | 'uppercase' | 'smallCaps';
  lineHeight?: number;
  marginTop?: number;
  marginBottom?: number;
}
export type TextElement = 'h1' | 'h2' | 'h3' | 'strong' | 'em' | 'list' | 'quote' | 'hr';
export interface TextStyle {
  base: TextElementStyle;
  elements: Partial<Record<TextElement, TextElementStyle>>;
}

/** games/{id} */
export interface Game extends Meta {
  name: string;
  shortName: string;
  description: string;
  /** Color de la etiqueta del juego en la interfaz. */
  color: string;
  active: boolean;
  fields: FieldDef[];
  /** Copia de las claves de los campos con playerEditable (la usan las reglas de seguridad). */
  playerEditableKeys: string[];
  defaultLayoutId?: string;
  /** Campo que hace de nombre del personaje (se copia en characters.name). */
  nameFieldKey?: string;
  /** Estilo de los textos de las fichas (Markdown) por defecto. */
  textStyle?: TextStyle;
}

/* ---------- layouts ---------- */

export type Paper = 'A4' | 'A3' | 'Letter';

/** Columna de una zona de tabla: qué columna del campo y qué ancho relativo. */
export interface ZoneColumn {
  key: string;
  width: number;
}

/** Zona de datos dibujada sobre una página (coordenadas en px de la página). */
export interface Zone {
  id: string;
  /** Clave del campo del juego ('' = sin asignar todavía). */
  field: string;
  /** Cómo se dibuja (ver zoneKindsFor). */
  kind: FieldKind;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize?: number;
  align?: Align;
  /** false = se ve en pantalla, pero sale en blanco al imprimir o exportar (para rellenar a lápiz). */
  printable: boolean;
  /** Solo tablas: filas y columnas que se muestran (por defecto, las del campo). */
  rows?: number;
  columns?: ZoneColumn[];
}

export interface LayoutPage {
  id: string;
  name: string;
  /** Tamaño en px (el de la imagen de la plantilla o el del papel si no tiene). */
  width: number;
  height: number;
  /** Tiene imagen de plantilla (en layoutImages/{layoutId}__{pageId}). */
  hasImage: boolean;
  zones: Zone[];
}

/** layouts/{id}: solo vale para un juego. */
export interface Layout extends Meta {
  gameId: string;
  name: string;
  paper: Paper;
  /** Cambios de estilo respecto al del juego (solo lo que cambia). */
  textStyle?: TextStyle;
  pages: LayoutPage[];
}

/** layoutImages/{layoutId}__{pageId}: la imagen de la plantilla (JPEG comprimido). */
export interface LayoutImage extends Meta {
  image: string;
}

/* ---------- fichas ---------- */

export type CharacterStatus = 'active' | 'dead' | 'retired';
export type CellValue = string | boolean;
export type TableRow = Record<string, CellValue>;
export type FieldValue = string | boolean | TableRow[];

/** characters/{id} */
export interface Character extends Meta {
  gameId: string;
  /** '' o ausente = ficha sin asignar. */
  playerId?: string;
  /** Copia del campo nombre del juego (para listas y búsquedas). */
  name: string;
  status: CharacterStatus;
  /** Mapa plano clave de campo → valor (las reglas comparan qué claves cambia un jugador). */
  values: Record<string, FieldValue>;
}

/** portraits/{characterId}: la imagen y su encuadre (aparte, para que las listas carguen rápido). */
export interface Portrait extends Meta {
  image: string;
  /** cover = rellenar la zona (con encuadre); contain = verla entera. */
  fit: 'cover' | 'contain';
  /** Encuadre en % (solo con cover). */
  x: number;
  y: number;
}

/** characterNotes/{characterId}: notas de master (datos privados de master, D58). */
export interface CharacterNotes extends Meta {
  notes: string;
}

/* ---------- jugadores y grupos ---------- */

/** players/{id}: lo pueden leer todos los usuarios activos. */
export interface Player extends Meta {
  name: string;
  active: boolean;
  /** Puede dirigir partidas (se propone como master y como usuario master). */
  isMaster?: boolean;
}

/** playerContacts/{playerId}: contacto del jugador. Lo ven admin, masters y el propio jugador (que lo puede cambiar). */
export interface PlayerContact extends Meta {
  email: string;
  phone: string;
}

/** playerNotes/{playerId}: notas de master sobre el jugador (datos privados de master, D58). */
export interface PlayerNotes extends Meta {
  notes: string;
}

/** groups/{id} */
export interface Group extends Meta {
  name: string;
  description: string;
  active: boolean;
  playerIds: string[];
}

/* ---------- aventuras, partidas y sesiones ---------- */

/**
 * adventures/{id}: una aventura de un juego, la unidad que se juega (cada partida es un grupo jugando una
 * aventura). Puede ser independiente o formar parte de una campaña (D64).
 */
export interface Adventure extends Meta {
  gameId: string;
  name: string;
  /** Libro, editorial, autor o enlace. */
  source: string;
  /** Horas de juego previstas para terminarla (con ellas se mide el avance de sus partidas). */
  plannedHours?: number;
  description: string;
  /** Campaña a la que pertenece (sagas/{id}); vacío = aventura independiente. */
  sagaId?: string;
  /** Arco narrativo dentro de la campaña (solo si la campaña tiene arcos). */
  arcId?: string;
  /** Orden dentro de la campaña (de menor a mayor; en las campañas con arcos, dentro de su arco). */
  order?: number;
}

/** Arco narrativo: agrupa aventuras de una campaña con una misma línea argumental. */
export interface Arc {
  id: string;
  name: string;
  description: string;
}

/**
 * sagas/{id}: una campaña (en el código «saga», porque `campaigns` son las partidas). Agrupa aventuras de
 * un juego que comparten universo, personajes o línea argumental; con arcos narrativos o sin ellos (D64).
 */
export interface Saga extends Meta {
  gameId: string;
  name: string;
  description: string;
  /** Libro, editorial, autor o enlace. */
  source: string;
  /** Total de horas estimado por el master. */
  plannedHours?: number;
  /** Las aventuras se agrupan en arcos narrativos. */
  hasArcs: boolean;
  /** Arcos, en orden. */
  arcs: Arc[];
}

/** Enlace a un documento de preparación (Google Docs, web donde se prepara la partida…). */
export interface AdventureLink {
  url: string;
  description: string;
}

/** adventureNotes/{adventureId}: notas y enlaces del master (datos privados de master, D58). */
export interface AdventureNotes extends Meta {
  notes: string;
  links: AdventureLink[];
}

export type CampaignStatus = 'active' | 'paused' | 'finished';

export interface CampaignMember {
  playerId: string;
  /** Su personaje en la partida (del mismo juego); vacío si aún no tiene. */
  characterId?: string;
  /**
   * Copia del nombre de ese personaje, para que los demás jugadores de la partida lo vean sin poder leer
   * su ficha. La mantiene al día la app (al guardar los jugadores y al entrar un admin o master).
   */
  characterName?: string;
}

/** campaigns/{id}: una partida = una aventura jugada por un grupo. */
export interface Campaign extends Meta {
  name: string;
  gameId: string;
  adventureId: string;
  groupId: string;
  /** Jugador que dirige. */
  masterId: string;
  members: CampaignMember[];
  /** Copia de los playerId de members (permisos y consultas; la mantiene la app). */
  memberIds: string[];
  /**
   * Jugadores que han venido (presentes) a alguna sesión jugada. Copia que mantiene la app: con ella las
   * reglas saben quién puede valorar la partida (D68).
   */
  attendedIds?: string[];
  /** Layout de las fichas; vacío = el del juego por defecto. */
  layoutId?: string;
  /** En pausa cuenta como en curso (activa) a todos los efectos; solo se marca aparte (D73). */
  status: CampaignStatus;
  description: string;
}

export type SessionStatus = 'played' | 'planned' | 'cancelled';

export interface Attendance {
  present: boolean;
  /** Copia de la ficha del jugador en la partida (la misma en todas las sesiones, D72). La mantiene la app. */
  characterId?: string;
}

/** Cómo acaba un personaje en una sesión (D74): muere o se retira, y deja la partida. */
export type CharacterFate = 'dead' | 'retired';

/** sessions/{id}: un día de juego de una partida. */
export interface Session extends Meta {
  campaignId: string;
  /** Jugadores de la partida + los de la asistencia (permisos; la mantiene la app). */
  memberIds: string[];
  date: string;
  status: SessionStatus;
  title: string;
  /** Horario de juego: horas "HH:MM" o vacío (el inicio se propone con el de la sesión anterior). */
  actualStart: string;
  actualEnd: string;
  breakMinutes?: number;
  /** Duración escrita a mano (solo si no se apuntó el horario de juego). */
  realHours?: number;
  /** Quién estaba convocado ({ jugador: { vino, con qué personaje } }). */
  attendance: Record<string, Attendance>;
  /** Resumen de lo que pasó: lo ven los jugadores de la partida. Las notas del master van en sessionNotes. */
  summary: string;
  /** Fotos de la sesión, en orden: ids de sessionImages (máximo MAX_SESSION_PHOTOS). */
  photos?: string[];
  /**
   * Apuntes históricos por personaje ({ ficha: texto }): lo que le pasó a ese personaje en la sesión.
   * Los ven los jugadores de la partida; salen en la historia de la partida y en la de esa ficha (D65).
   */
  characterLog?: Record<string, string>;
  /**
   * Personajes que mueren o se retiran en esta sesión ({ ficha: cómo acaba }, D74). Al marcarlo cambia el
   * estado de la ficha y el jugador deja de convocarse. Lo ven los jugadores de la partida (sale en la historia).
   */
  characterFate?: Record<string, CharacterFate>;
}

/** sessionImages/{id}: una foto de una sesión (JPEG comprimido), aparte por tamaño. La ven quienes ven la sesión. */
export interface SessionImage extends Meta {
  sessionId: string;
  campaignId: string;
  image: string;
  width: number;
  height: number;
}

/** sessionNotes/{sessionId}: notas de master de la sesión (datos privados de master, D58). */
export interface SessionNotes extends Meta {
  notes: string;
  /** Notas de master por personaje ({ ficha: texto }), D65. */
  characters?: Record<string, string>;
}

/* ---------- valoración de las partidas (D67) ---------- */

/**
 * ratings/{partida}__{jugador}: la nota que pone un jugador a una partida terminada. Solo la lee el propio
 * jugador (las notas son anónimas): el master ve la suma y el número de votos en ratingTotals.
 * `score` 0 = sin nota (p. ej. «Votar en otro momento»). Reservado para el futuro: respuestas de una encuesta.
 */
export interface Rating extends Meta {
  campaignId: string;
  playerId: string;
  /** 1–10; 0 = todavía sin nota. */
  score: number;
  /** «Votar en otro momento»: deja de salir en las pendientes del inicio. */
  dismissed: boolean;
}

/** ratingTotals/{partida}: suma y número de notas (las reglas comprueban que cuadran con cada voto). */
export interface RatingTotals extends Meta {
  sum: number;
  count: number;
}

/** ratingComments/{partida}__{jugador}: comentario de un jugador para el master (con su nombre). */
export interface RatingComment extends Meta {
  campaignId: string;
  playerId: string;
  comment: string;
  /** El master ya lo ha leído (vuelve a false si el jugador lo cambia). */
  read: boolean;
}

/* ---------- ajustes ---------- */

/** config/privacy: el admin puede ver los datos privados de master (lo activa un master; D66). */
export interface PrivacyConfig extends Meta {
  adminMasterData: boolean;
}
