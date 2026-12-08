import { useState } from 'react';
import { updateAttendeeName } from '../api.js';

export default function AttendeeNameCell({ eventId, attendee, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(attendee.effectiveName || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  async function save() {
    setErr(null);
    setSaving(true);
    try {
      await updateAttendeeName(eventId, attendee.id, value);
      onUpdate?.({ ...attendee, effectiveName: value, nameCorrected: true });
      setEditing(false);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div>
        <input type="text" value={value} onChange={(e) => setValue(e.target.value)} autoFocus
          style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--idc-red)', borderRadius: 6, fontSize: 13 }} />
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button className="btn btn-primary" style={{ padding: '4px 10px', fontSize: 12 }} disabled={saving} onClick={save}>
            {saving ? '…' : 'Guardar'}
          </button>
          <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => { setEditing(false); setValue(attendee.effectiveName || ''); setErr(null); }}>
            Cancelar
          </button>
        </div>
        {err && <div style={{ color: '#CF1A20', fontSize: 11, marginTop: 4 }}>{err}</div>}
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontWeight: 500 }}>
        {attendee.effectiveName || '-'}
        {attendee.nameCorrected && <span className="chip-corrected" title={`Original Odoo: ${attendee.name || '(vacío)'}`}>corregido</span>}
      </div>
      <button type="button" className="btn btn-ghost" style={{ padding: '2px 8px', fontSize: 11, marginTop: 4 }} onClick={() => setEditing(true)}>
        Editar nombre
      </button>
    </div>
  );
}
