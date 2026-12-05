/* Editor de los campos de ficha de un juego (sin código: los campos son datos del juego). */
import { useState } from 'preact/hooks';
import { db } from '@/app/state';
import type { ColumnKind, FieldDef, FieldKind, Game, WithId } from '@/domain/types';
import {
  COLUMN_KINDS, FIELD_KINDS, defaultTable, fieldsPatch, groupsOf, kindLabel, moveField, moveGroup, newColumn, newField,
  parseBulkFields, renameGroup,
} from '@/domain/fields';
import { FORMULA_HELP, formulaError } from '@/domain/formula';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, ModalClose } from '@/ui/bits';
import { Field, Select, TextInput, Toggle } from '@/ui/form';
import { confirmDialog, run, toast } from '@/ui/feedback';

const NEW_GROUP = '__nuevo__';
const kindOptions = FIELD_KINDS.map(k => ({ value: k.kind, label: k.label }));
const colKindOptions = COLUMN_KINDS.map(k => ({ value: k.kind, label: k.label }));

export function FieldEditor({ game }: { game: WithId<Game> }) {
  const fields = game.fields;
  const groups = groupsOf(fields);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [openTable, setOpenTable] = useState<string | null>(null);

  const save = (next: FieldDef[]) => run(() => db().repos.games.update(game.id, fieldsPatch(next)));
  const patchField = (key: string, patch: Partial<FieldDef>) => save(fields.map(f => (f.key === key ? { ...f, ...patch } : f)));

  const changeKind = async (f: FieldDef, kind: FieldKind) => {
    if (f.kind === 'table' || kind === 'table') {
      const ok = await confirmDialog({
        title: `¿Cambiar «${f.label}» a ${kindLabel(kind).toLowerCase()}?`,
        message: 'Las tablas guardan sus datos de otra forma: lo que ya esté escrito en las fichas en este campo dejará de verse.',
        confirm: 'Cambiar',
      });
      if (!ok) return;
    }
    const next: FieldDef = { ...f, kind };
    if (kind === 'table') next.table = f.table ?? defaultTable();
    else delete next.table;
    // una fórmula se calcula: nadie la escribe
    if (kind === 'formula') { next.formula = f.formula ?? ''; next.playerEditable = false; } else delete next.formula;
    void save(fields.map(x => (x.key === f.key ? next : x)));
  };

  const removeField = async (f: FieldDef) => {
    const ok = await confirmDialog({
      title: `¿Quitar el campo «${f.label}»?`,
      message: 'Los valores que ya tengan las fichas en este campo se conservan, pero dejarán de verse y de imprimirse.',
      confirm: 'Quitar campo', danger: true,
    });
    if (ok) void save(fields.filter(x => x.key !== f.key));
  };

  const editable = fields.filter(f => f.playerEditable).length;

  return (
    <section class="stack">
      <div class="row between wrap">
        <div class="muted">
          {fields.length} campos · {editable} editables por el jugador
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
            const f = newField(label, kind, group, fields, formula);
            void save([...fields, f]);
            if (kind === 'table') setOpenTable(f.key);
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

      <div class="fgroups">
      {groups.map((g, gi) => {
        const inGroup = fields.filter(f => f.group === g);
        return (
          <div key={g} class="fgroup">
            <div class="fgroup-head">
              <TextInput class="input-plain input-title grow" value={g} required ariaLabel="Nombre del grupo"
                onCommit={v => {
                  if (groups.includes(v)) { toast(`Ya hay un grupo «${v}»`, 'error'); return; }
                  void save(renameGroup(fields, g, v));
                }} />
              <span class="muted small">{inGroup.length}</span>
              <IconButton icon="up" label="Subir grupo" disabled={gi === 0} onClick={() => save(moveGroup(fields, g, -1))} />
              <IconButton icon="down" label="Bajar grupo" disabled={gi === groups.length - 1} onClick={() => save(moveGroup(fields, g, 1))} />
            </div>
            {inGroup.map((f, i) => (
              <div key={f.key} class="frow">
                <div class="grow">
                  <TextInput class="input-plain" value={f.label} required ariaLabel="Nombre del campo" onCommit={v => patchField(f.key, { label: v })} />
                  <div class="frow-key" title="Clave del campo">{f.key}</div>
                </div>
                <div class="row">
                  <Select value={f.kind} options={kindOptions} ariaLabel="Tipo de campo" onChange={k => changeKind(f, k)} />
                  {f.kind === 'table' && (
                    <IconButton icon="table" label="Filas y columnas" onClick={() => setOpenTable(openTable === f.key ? null : f.key)} />
                  )}
                </div>
                <Toggle label="Jugador" checked={f.playerEditable && f.kind !== 'formula'} disabled={f.kind === 'formula'}
                  onChange={v => patchField(f.key, { playerEditable: v })} />
                <div class="frow-actions">
                  <IconButton icon="up" label="Subir" disabled={i === 0} onClick={() => save(moveField(fields, f.key, -1))} />
                  <IconButton icon="down" label="Bajar" disabled={i === inGroup.length - 1} onClick={() => save(moveField(fields, f.key, 1))} />
                  <IconButton icon="trash" label="Quitar campo" danger onClick={() => removeField(f)} />
                </div>
                {f.kind === 'table' && openTable === f.key && f.table && (
                  <TableEditor table={f.table} onChange={t => patchField(f.key, { table: t })} />
                )}
                {f.kind === 'formula' && <FormulaEditor field={f} fields={fields} onChange={v => patchField(f.key, { formula: v })} />}
              </div>
            ))}
          </div>
        );
      })}
      </div>

      {fields.length > 0 && (
        <p class="muted small">«Jugador»: el jugador podrá modificar ese campo en su propia ficha (el resto solo lo cambia el master).</p>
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
        <TextInput class="input-mono grow" value={field.formula ?? ''} placeholder="abajo({fuerza} / 2)" ariaLabel={`Fórmula de ${field.label}`} onCommit={onChange} />
      </div>
      {err ? <span class="form-error">{err}</span> : <span class="muted small">Fórmula correcta. Se calcula sola en cada ficha.</span>}
      <span class="muted small">{FORMULA_HELP}</span>
    </div>
  );
}
