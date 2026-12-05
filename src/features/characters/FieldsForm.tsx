/* Datos de una ficha como formulario: para los campos que el layout no muestra (o si el juego aún no
 * tiene layout). Mismos valores que la ficha dibujada. */
import type { FieldDef, FieldValue, Portrait } from '@/domain/types';
import { asBool, asRows, asText, setCell, stepsTotal } from '@/domain/characters';
import { groupsOf } from '@/domain/fields';
import { withFormulas } from '@/domain/formula';
import { renderMarkdown } from '@/domain/markdown';
import type { PortraitActions } from '@/sheet/SheetPage';

export function FieldsForm({ fields, allFields, values: stored, canEdit, onChange, onEditText, portrait, portraitActions, canEditPortrait, scope }: {
  fields: FieldDef[];
  /** Todos los campos del juego (las fórmulas pueden usar campos que aquí no se muestran). */
  allFields?: FieldDef[];
  values: Record<string, FieldValue>;
  canEdit: (key: string) => boolean;
  onChange: (key: string, v: FieldValue) => void;
  onEditText: (f: FieldDef) => void;
  portrait: Portrait | null;
  portraitActions: PortraitActions;
  canEditPortrait: boolean;
  scope: string;
}) {
  const values = withFormulas(allFields ?? fields, stored);
  return (
    <div class="ff">
      {groupsOf(fields).map(g => (
        <fieldset key={g} class="ff-group">
          <legend>{g}</legend>
          {fields.filter(f => f.group === g).map(f => {
            const ro = !canEdit(f.key);
            const v = values[f.key];
            const id = `ff-${f.key}`;
            let input;
            switch (f.kind) {
              case 'check':
              case 'dot':
                input = <input id={id} type="checkbox" checked={asBool(v)} disabled={ro} onChange={e => onChange(f.key, (e.currentTarget as HTMLInputElement).checked)} />;
                break;
              case 'longText':
                input = (
                  <div class={`ff-md md ${scope}`}>
                    <div dangerouslySetInnerHTML={{ __html: renderMarkdown(asText(v)) || '<span class="muted">Vacío</span>' }} />
                    {!ro && <button type="button" class="btn btn-sm btn-ghost" id={id} onClick={() => onEditText(f)}>Escribir</button>}
                  </div>
                );
                break;
              case 'formula':
                input = <input id={id} class="input input-mono" value={asText(v)} readOnly disabled title={`Se calcula: ${f.formula ?? ''}`} />;
                break;
              case 'steps': {
                const t = stepsTotal(asText(v));
                input = (
                  <div class="row">
                    <textarea id={id} class="input ff-steps" rows={3} value={asText(v)} disabled={ro} placeholder={'10\n+4'}
                      onInput={e => onChange(f.key, (e.currentTarget as HTMLTextAreaElement).value)} />
                    {t !== null && <span class="muted small">Total: <b>{t}</b></span>}
                  </div>
                );
                break;
              }
              case 'portrait':
                input = (
                  <div class="row wrap">
                    {portrait?.image && <img class="ff-portrait" src={portrait.image} alt="Retrato" />}
                    {canEditPortrait && <button type="button" class="btn btn-sm btn-ghost" onClick={portraitActions.load}>{portrait?.image ? 'Cambiar' : 'Cargar imagen'}</button>}
                    {canEditPortrait && portrait?.image && <button type="button" class="btn btn-sm btn-ghost" onClick={portraitActions.remove}>Quitar</button>}
                  </div>
                );
                break;
              case 'table': {
                const rows = asRows(v);
                const cols = f.table?.columns ?? [];
                const n = Math.max(f.table?.rows ?? 1, rows.length);
                input = (
                  <div class="table-wrap">
                    <table class="table ff-table">
                      <thead><tr>{cols.map(c => <th key={c.key}>{c.label}</th>)}</tr></thead>
                      <tbody>
                        {Array.from({ length: n }, (_, r) => (
                          <tr key={r}>
                            {cols.map(c => {
                              const cv = rows[r]?.[c.key];
                              const label = `${f.label}: ${c.label} (fila ${r + 1})`;
                              return (
                                <td key={c.key}>
                                  {c.kind === 'check' || c.kind === 'dot'
                                    ? <input type="checkbox" aria-label={label} checked={cv === true} disabled={ro} onChange={e => onChange(f.key, setCell(rows, r, c.key, (e.currentTarget as HTMLInputElement).checked))} />
                                    : <input class="input input-sm" aria-label={label} value={typeof cv === 'string' ? cv : ''} disabled={ro}
                                        inputMode={c.kind === 'number' ? 'decimal' : undefined}
                                        onInput={e => onChange(f.key, setCell(rows, r, c.key, (e.currentTarget as HTMLInputElement).value))} />}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
                break;
              }
              default:
                input = <input id={id} class="input" value={asText(v)} disabled={ro} inputMode={f.kind === 'number' ? 'decimal' : undefined}
                  onInput={e => onChange(f.key, (e.currentTarget as HTMLInputElement).value)} />;
            }
            return (
              <div key={f.key} class={`ff-row ff-${f.kind}`}>
                <label for={id} class="field-label">{f.label}</label>
                {input}
              </div>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
