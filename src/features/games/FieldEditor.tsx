/* Editor de los campos de ficha de un juego (sin código: los campos son datos del juego).
 * Grupos plegables con los campos en tarjetas (rejilla), buscador y filtros. */
import { useState } from 'preact/hooks';
import { db, layoutsOf } from '@/app/state';
import type { ColumnKind, FieldDef, FieldKind, Game, WithId } from '@/domain/types';
import {
  COLUMN_KINDS, FIELD_KINDS, defaultTable, fieldsPatch, groupsOf, kindLabel, moveField, moveGroup, newColumn, newField,
  parseBulkFields, renameGroup,
} from '@/domain/fields';
import { FORMULA_HELP, formulaError } from '@/domain/formula';
import { matches } from '@/domain/text';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, ModalClose } from '@/ui/bits';
import { Field, Select, TextInput } from '@/ui/form';
import { confirmDialog, run, toast } from '@/ui/feedback';

const NEW_GROUP = '__nuevo__';
const kindOptions = FIELD_KINDS.map(k => ({ value: k.kind, label: k.label }));
const colKindOptions = COLUMN_KINDS.map(k => ({ value: k.kind, label: k.label }));

interface Filters {
  q: string;
  group: string;
  kind: string;
  /** '' todos · 'yes' editables por el jugador · 'no' solo el master. */
  player: string;
  /** '' todos · 'used' en algún layout · 'unused' en ninguno. */
  use: string;
  /** Solo las fórmulas con error. */
  errors: boolean;
}
const NO_FILTERS: Filters = { q: '', group: '', kind: '', player: '', use: '', errors: false };

export function FieldEditor({ game }: { game: WithId<Game> }) {
  const fields = game.fields;
  const groups = groupsOf(fields);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  /** Campo con su editor abierto (tabla o fórmula). */
  const [open, setOpen] = useState<string | null>(null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const setFilter = (patch: Partial<Filters>) => setF(x => ({ ...x, ...patch }));

  const used = new Set(layoutsOf(game.id).flatMap(l => l.pages.flatMap(p => p.zones.map(z => z.field))));
  const errors = new Map(fields.filter(x => x.kind === 'formula').map(x => [x.key, formulaError(x.formula ?? '', x.key, fields)]));
  const filtering = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const shown = (x: FieldDef) =>
    (!f.q || matches(`${x.label} ${x.key}`, f.q))
    && (!f.group || x.group === f.group)
    && (!f.kind || x.kind === f.kind)
    && (!f.player || (f.player === 'yes') === (x.playerEditable && x.kind !== 'formula'))
    && (!f.use || (f.use === 'used') === used.has(x.key))
    && (!f.errors || !!errors.get(x.key));
  const visible = fields.filter(shown);

  const save = (next: FieldDef[]) => run(() => db().repos.games.update(game.id, fieldsPatch(next)));
  const patchField = (key: string, patch: Partial<FieldDef>) => save(fields.map(x => (x.key === key ? { ...x, ...patch } : x)));

  const changeKind = async (fd: FieldDef, kind: FieldKind) => {
    if (fd.kind === 'table' || kind === 'table') {
      const ok = await confirmDialog({
        title: `¿Cambiar «${fd.label}» a ${kindLabel(kind).toLowerCase()}?`,
        message: 'Las tablas guardan sus datos de otra forma: lo que ya esté escrito en las fichas en este campo dejará de verse.',
        confirm: 'Cambiar',
      });
      if (!ok) return;
    }
    const next: FieldDef = { ...fd, kind };
    if (kind === 'table') next.table = fd.table ?? defaultTable();
    else delete next.table;
    // una fórmula se calcula: nadie la escribe
    if (kind === 'formula') { next.formula = fd.formula ?? ''; next.playerEditable = false; } else delete next.formula;
    if (kind === 'formula' || kind === 'table') setOpen(fd.key);
    void save(fields.map(x => (x.key === fd.key ? next : x)));
  };

  const removeField = async (fd: FieldDef) => {
    const ok = await confirmDialog({
      title: `¿Quitar el campo «${fd.label}»?`,
      message: 'Los valores que ya tengan las fichas en este campo se conservan, pero dejarán de verse y de imprimirse.',
      confirm: 'Quitar campo', danger: true,
    });
    if (ok) void save(fields.filter(x => x.key !== fd.key));
  };
  const fold = (g: string) => setFolded(s => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; });

  const editable = fields.filter(x => x.playerEditable && x.kind !== 'formula').length;
  const nErrors = [...errors.values()].filter(Boolean).length;

  return (
    <section class="stack">
      <div class="row between wrap">
        <div class="muted">
          {fields.length} campos · {editable} editables por el jugador
          {nErrors > 0 && <> · <button type="button" class="link-btn bad" onClick={() => setF({ ...NO_FILTERS, errors: true })}>{nErrors} {nErrors === 1 ? 'fórmula con error' : 'fórmulas con error'}</button></>}
          <span class="small"> · La clave (debajo de cada nombre) es donde se guarda el dato y no cambia.</span>
        </div>
        <div class="row wrap">
          <button class="btn" onClick={() => { setBulk(true); setAdding(false); }}><Icon name="list" />Añadir varios</button>
          <button class="btn btn-primary" onClick={() => setAdding(!adding)}><Icon name="plus" />Añadir campo</button>
        </div>
      </div>

      {adding && (
        <AddFieldForm groups={groups} fields={fields} onCancel={() => setAdding(false)}
          onAdd={(label, kind, group, formula) => {
            const nf = newField(label, kind, group, fields, formula);
            void save([...fields, nf]);
            if (kind === 'table') setOpen(nf.key);
          }} />
      )}
      {bulk && <BulkDialog fields={fields} groups={groups} onClose={() => setBulk(false)} onAdd={nf => save([...fields, ...nf])} />}

      {fields.length === 0 && !adding && (
        <div class="panel">
          <Empty icon="sheets" title="Este juego todavía no tiene campos">
            Añade los datos que tiene su ficha (nombre, características, habilidades…), uno a uno o varios a la vez.
          </Empty>
        </div>
      )}

      {fields.length > 0 && (
        <div class="panel ffilters" role="search" aria-label="Buscar y filtrar campos">
          <div class="ffilters-q">
            <Icon name="search" size={18} />
            <input class="input" type="search" value={f.q} placeholder="Buscar campo (nombre o clave)…" aria-label="Buscar campo"
              onInput={e => setFilter({ q: (e.currentTarget as HTMLInputElement).value })} />
          </div>
          <Select value={f.group} ariaLabel="Filtrar por grupo" onChange={v => setFilter({ group: v })}
            options={[{ value: '', label: 'Todos los grupos' }, ...groups.map(g => ({ value: g, label: g }))]} />
          <Select value={f.kind} ariaLabel="Filtrar por tipo" onChange={v => setFilter({ kind: v })}
            options={[{ value: '', label: 'Todos los tipos' }, ...kindOptions]} />
          <Select value={f.player} ariaLabel="Filtrar por editable por el jugador" onChange={v => setFilter({ player: v })}
            options={[{ value: '', label: 'Jugador: todos' }, { value: 'yes', label: 'Los edita el jugador' }, { value: 'no', label: 'Solo el master' }]} />
          <Select value={f.use} ariaLabel="Filtrar por uso en layouts" onChange={v => setFilter({ use: v })}
            options={[{ value: '', label: 'Layouts: todos' }, { value: 'used', label: 'Usados en un layout' }, { value: 'unused', label: 'Sin usar en layouts' }]} />
          <label class="check-row small">
            <input type="checkbox" checked={f.errors} onChange={e => setFilter({ errors: (e.currentTarget as HTMLInputElement).checked })} />
            <span>Fórmulas con error</span>
          </label>
          {filtering && (
            <span class="row small">
              <span class="muted">{visible.length} de {fields.length}</span>
              <button type="button" class="btn btn-sm btn-ghost" onClick={() => setF(NO_FILTERS)}><Icon name="close" size={14} />Quitar filtros</button>
            </span>
          )}
        </div>
      )}
      {filtering && visible.length === 0 && <p class="muted">Ningún campo coincide con la búsqueda.</p>}

      {groups.map((g, gi) => {
        const inGroup = fields.filter(x => x.group === g);
        const list = inGroup.filter(shown);
        if (filtering && list.length === 0) return null;
        const closed = folded.has(g) && !filtering;
        return (
          <div key={g} class={`fgroup ${closed ? 'folded' : ''}`}>
            <div class="fgroup-head">
              <button type="button" class="icon-btn" aria-expanded={!closed} title={closed ? 'Desplegar el grupo' : 'Plegar el grupo'}
                aria-label={`${closed ? 'Desplegar' : 'Plegar'} el grupo ${g}`} onClick={() => fold(g)} disabled={filtering}>
                <Icon name={closed ? 'right' : 'chevDown'} size={18} />
              </button>
              <TextInput class="input-plain input-title grow" value={g} required ariaLabel="Nombre del grupo"
                onCommit={v => {
                  if (groups.includes(v)) { toast(`Ya hay un grupo «${v}»`, 'error'); return; }
                  void save(renameGroup(fields, g, v));
                }} />
              <span class="muted small">{filtering ? `${list.length} de ${inGroup.length}` : inGroup.length}</span>
              <IconButton icon="up" label="Subir grupo" disabled={gi === 0} onClick={() => save(moveGroup(fields, g, -1))} />
              <IconButton icon="down" label="Bajar grupo" disabled={gi === groups.length - 1} onClick={() => save(moveGroup(fields, g, 1))} />
            </div>
            {!closed && (
              <div class="fgrid">
                {list.map(x => {
                  const i = inGroup.indexOf(x);
                  const err = errors.get(x.key) ?? null;
                  const isOpen = open === x.key;
                  const editableByPlayer = x.playerEditable && x.kind !== 'formula';
                  return (
                    <div key={x.key} class={`fcard ${isOpen ? 'fcard-open' : ''} ${err ? 'fcard-bad' : ''}`}>
                      <div class="fcard-top">
                        <div class="grow fcard-name">
                          <TextInput class="input-plain" value={x.label} required ariaLabel="Nombre del campo" onCommit={v => patchField(x.key, { label: v })} />
                          <div class="fcard-key" title={`Clave del campo${used.has(x.key) ? ' · se usa en un layout' : ' · no se usa en ningún layout'}`}>
                            {x.key}{!used.has(x.key) && <span class="fcard-unused" aria-label="sin usar en layouts"> · sin usar</span>}
                          </div>
                        </div>
                        <div class="fcard-actions">
                          <IconButton icon="up" label="Subir" disabled={i === 0} onClick={() => save(moveField(fields, x.key, -1))} />
                          <IconButton icon="down" label="Bajar" disabled={i === inGroup.length - 1} onClick={() => save(moveField(fields, x.key, 1))} />
                          <IconButton icon="trash" label="Quitar campo" danger onClick={() => removeField(x)} />
                        </div>
                      </div>
                      <div class="fcard-row">
                        <Select class="input-sm grow" value={x.kind} options={kindOptions} ariaLabel="Tipo de campo" onChange={k => changeKind(x, k)} />
                        {x.kind === 'formula' && (
                          <button type="button" class={`icon-btn fx-btn ${err ? 'fx-bad' : ''} ${isOpen ? 'on' : ''}`} aria-expanded={isOpen}
                            title={err ? `Fórmula con error: ${err}` : 'Ver y cambiar la fórmula'}
                            aria-label={`Fórmula de ${x.label}${err ? ' (con error)' : ''}`} onClick={() => setOpen(isOpen ? null : x.key)}>
                            <Icon name="fx" size={18} />{err && <span class="fx-mark" aria-hidden="true">!</span>}
                          </button>
                        )}
                        {x.kind === 'table' && (
                          <button type="button" class={`icon-btn ${isOpen ? 'on' : ''}`} aria-expanded={isOpen} title="Filas y columnas"
                            aria-label={`Filas y columnas de ${x.label}`} onClick={() => setOpen(isOpen ? null : x.key)}>
                            <Icon name="table" size={18} />
                          </button>
                        )}
                        <button type="button" class={`player-lock ${editableByPlayer ? 'on' : ''}`} aria-pressed={editableByPlayer}
                          disabled={x.kind === 'formula'}
                          title={x.kind === 'formula' ? 'Una fórmula se calcula sola: nadie la escribe'
                            : editableByPlayer ? 'El jugador puede cambiarlo (pulsa para que solo lo cambie el master)' : 'Solo lo cambia el master (pulsa para que lo pueda cambiar el jugador)'}
                          aria-label={`${x.label}: editable por el jugador`}
                          onClick={() => patchField(x.key, { playerEditable: !x.playerEditable })}>
                          <Icon name="players" size={16} /><Icon name={editableByPlayer ? 'unlock' : 'lock'} size={16} />
                        </button>
                      </div>
                      {x.kind === 'table' && isOpen && x.table && (
                        <TableEditor table={x.table} onChange={t => patchField(x.key, { table: t })} />
                      )}
                      {x.kind === 'formula' && isOpen && (
                        <FormulaEditor field={x} fields={fields} onChange={v => patchField(x.key, { formula: v })} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {fields.length > 0 && (
        <p class="muted small">
          <Icon name="players" size={14} /><Icon name="unlock" size={14} /> el jugador puede cambiar ese campo en su propia ficha;
          {' '}<Icon name="players" size={14} /><Icon name="lock" size={14} /> solo lo cambia el master.
          {' '}<Icon name="fx" size={14} /> abre la fórmula (con <b class="bad">!</b> si tiene un error).
        </p>
      )}
    </section>
  );
}

/* ---------- añadir un campo ---------- */
function GroupChooser({ groups, value, onChange, custom, onCustom }: {
  groups: string[]; value: string; onChange: (v: string) => void; custom: string; onCustom: (v: string) => void;
}) {
  const options = [...groups.map(g => ({ value: g, label: g })), { value: NEW_GROUP, label: 'Grupo nuevo…' }];
  return (
    <>
      <Select value={value} options={options} ariaLabel="Grupo" onChange={onChange} />
      {value === NEW_GROUP && (
        <input class="input" value={custom} placeholder="Nombre del grupo nuevo" aria-label="Nombre del grupo nuevo"
          onInput={e => onCustom((e.currentTarget as HTMLInputElement).value)} />
      )}
    </>
  );
}

function AddFieldForm({ groups, fields, onAdd, onCancel }: {
  groups: string[]; fields: FieldDef[]; onAdd: (label: string, kind: FieldKind, group: string, formula: string) => void; onCancel: () => void;
}) {
  const [label, setLabel] = useState('');
  const [formula, setFormula] = useState('');
  const [kind, setKind] = useState<FieldKind>('text');
  const [group, setGroup] = useState(groups.at(-1) ?? NEW_GROUP);
  const [customGroup, setCustomGroup] = useState(groups.length ? '' : 'General');
  const groupName = group === NEW_GROUP ? customGroup.trim() : group;
  const formulaErr = kind === 'formula' ? formulaError(formula, '', fields) : null;
  const valid = label.trim() && groupName && !formulaErr;
  const submit = (e: Event) => {
    e.preventDefault();
    if (!valid) return;
    onAdd(label, kind, groupName, formula);
    setLabel('');
    setFormula('');
  };
  return (
    <form class="panel" onSubmit={submit}>
      <div class="form">
        <Field label="Nombre del campo">
          <input class="input" value={label} autoFocus placeholder="p. ej. Fuerza" onInput={e => setLabel((e.currentTarget as HTMLInputElement).value)} />
        </Field>
        <Field label="Tipo" hint={FIELD_KINDS.find(k => k.kind === kind)?.help}>
          <Select value={kind} options={kindOptions} onChange={setKind} />
        </Field>
        <Field label="Grupo">
          <GroupChooser groups={groups} value={group} onChange={setGroup} custom={customGroup} onCustom={setCustomGroup} />
        </Field>
        {kind === 'formula' && (
          <Field label="Fórmula" wide hint={formula.trim() && formulaErr ? undefined : FORMULA_HELP}>
            <input class="input input-mono" value={formula} placeholder="abajo({fuerza} / 2)" spellcheck={false}
              onInput={e => setFormula((e.currentTarget as HTMLInputElement).value)} />
            {formula.trim() && formulaErr && <span class="form-error">{formulaErr}</span>}
          </Field>
        )}
      </div>
      <div class="row end" style={{ marginTop: 'var(--sp-4)' }}>
        <button type="button" class="btn" onClick={onCancel}>Cerrar</button>
        <button type="submit" class="btn btn-primary" disabled={!valid}><Icon name="plus" />Añadir</button>
      </div>
    </form>
  );
}

/* ---------- añadir varios ---------- */
function BulkDialog({ fields, groups, onAdd, onClose }: {
  fields: FieldDef[]; groups: string[]; onAdd: (f: FieldDef[]) => void; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<FieldKind>('text');
  const [group, setGroup] = useState(groups.at(-1) ?? NEW_GROUP);
  const [customGroup, setCustomGroup] = useState(groups.length ? '' : 'General');
  const groupName = group === NEW_GROUP ? customGroup.trim() : group;
  const parsed = parseBulkFields(text, groupName || 'General', kind, fields);
  const ok = parsed.fields.length > 0 && parsed.errors.length === 0 && !!groupName;

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
        <ModalClose onClick={onClose} />
        <h2 id="bulk-title">Añadir varios campos</h2>
        <p class="muted">
          Un campo por línea. Para darle otro tipo, añade <b>| tipo</b> al final: <code>Fuerza | número</code>.
          Tipos: texto, texto largo, número, casilla, punto, incrementos, retrato, tabla, fórmula.
          Las fórmulas van detrás: <code>{'Mitad de fuerza | fórmula | abajo({fuerza} / 2)'}</code>.
        </p>
        <div class="form">
          <Field label="Tipo por defecto"><Select value={kind} options={kindOptions} onChange={setKind} /></Field>
          <Field label="Grupo"><GroupChooser groups={groups} value={group} onChange={setGroup} custom={customGroup} onCustom={setCustomGroup} /></Field>
          <Field label="Campos" wide>
            <textarea class="input" rows={8} value={text} autoFocus placeholder={'Contabilidad\nCharlatanería\nEsquivar | número'}
              onInput={e => setText((e.currentTarget as HTMLTextAreaElement).value)} />
          </Field>
        </div>
        {parsed.errors.length > 0 && (
          <div class="panel panel-secret small">
            {parsed.errors.map(e => <div key={e.line}>Línea {e.line}: {e.reason}</div>)}
          </div>
        )}
        {parsed.fields.length > 0 && (
          <div class="bulk-preview row wrap">
            {parsed.fields.map(f => <Chip key={f.key}>{f.label} · {kindLabel(f.kind).toLowerCase()}</Chip>)}
          </div>
        )}
        <div class="row end">
          <button class="btn" onClick={onClose}>Cancelar</button>
          <button class="btn btn-primary" disabled={!ok} onClick={() => { onAdd(parsed.fields); onClose(); }}>
            <Icon name="plus" />Añadir {parsed.fields.length || ''} campos
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- filas y columnas de una tabla ---------- */
function TableEditor({ table, onChange }: { table: NonNullable<FieldDef['table']>; onChange: (t: NonNullable<FieldDef['table']>) => void }) {
  const cols = table.columns;
  const setCols = (c: typeof cols) => onChange({ ...table, columns: c });
  const patchCol = (key: string, patch: Partial<(typeof cols)[number]>) => setCols(cols.map(c => (c.key === key ? { ...c, ...patch } : c)));
  return (
    <div class="ftable">
      <div class="row wrap">
        <b>Tabla</b>
        <span class="muted small">Filas (por defecto al dibujarla en un layout):</span>
        <TextInput type="number" class="input-plain" value={String(table.rows)} ariaLabel="Número de filas"
          onCommit={v => { const n = Math.round(Number(v)); if (n >= 1 && n <= 100) onChange({ ...table, rows: n }); }} />
      </div>
      <div class="fcol muted small"><span>Columna</span><span>Tipo</span><span>Ancho</span><span /></div>
      {cols.map((c, i) => (
        <div key={c.key} class="fcol">
          <TextInput value={c.label} required ariaLabel="Nombre de la columna" onCommit={v => patchCol(c.key, { label: v })} />
          <Select value={c.kind} options={colKindOptions} ariaLabel="Tipo de columna" onChange={(k: ColumnKind) => patchCol(c.key, { kind: k })} />
          <TextInput type="number" value={String(c.width)} ariaLabel="Ancho relativo"
            onCommit={v => { const n = Number(v); if (n > 0) patchCol(c.key, { width: n }); }} />
          <IconButton icon="trash" label="Quitar columna" danger disabled={cols.length === 1}
            onClick={() => setCols(cols.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div>
        <button class="btn btn-sm btn-ghost" onClick={() => setCols([...cols, newColumn(`Columna ${cols.length + 1}`, 'text', cols)])}>
          <Icon name="plus" size={16} />Añadir columna
        </button>
      </div>
      <span class="muted small">El ancho es relativo: una columna con 2 ocupa el doble que una con 1.</span>
    </div>
  );
}

/* ---------- fórmula de un campo ---------- */
function FormulaEditor({ field, fields, onChange }: { field: FieldDef; fields: FieldDef[]; onChange: (v: string) => void }) {
  const err = formulaError(field.formula ?? '', field.key, fields);
  return (
    <div class="ftable">
      <div class="row">
        <b>Fórmula</b>
        <TextInput class="input-mono grow" value={field.formula ?? ''} placeholder="abajo({fuerza} / 2)" ariaLabel={`Expresión de la fórmula de ${field.label}`} autoFocus onCommit={onChange} />
      </div>
      {err ? <span class="form-error">{err}</span> : <span class="muted small">Fórmula correcta. Se calcula sola en cada ficha.</span>}
      <span class="muted small">{FORMULA_HELP}</span>
    </div>
  );
}
