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
}

/* ---------- juegos y campos ---------- */

export type FieldKind = 'text' | 'longText' | 'number' | 'check' | 'dot' | 'steps' | 'portrait' | 'table';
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
  textStyle?: TextStyle;
}

/* ---------- jugadores y grupos ---------- */

/** players/{id}: lo pueden leer todos los usuarios activos. */
export interface Player extends Meta {
  name: string;
  active: boolean;
}

/** playerNotes/{id}: solo admin y master. */
export interface PlayerNotes extends Meta {
  contact: string;
  notes: string;
}

/** groups/{id} */
export interface Group extends Meta {
  name: string;
  description: string;
  active: boolean;
  playerIds: string[];
}

/* ---------- listas editables ---------- */

export interface ListOption {
  id: string;
  label: string;
}

/** config/lists */
export interface ListsConfig extends Meta {
  adventureDurations: ListOption[];
  adventureOrigins: ListOption[];
}
export type ListName = 'adventureDurations' | 'adventureOrigins';
