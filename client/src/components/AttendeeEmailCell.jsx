import { useState } from 'react';
import { updateAttendeeEmail } from '../api.js';

export default function AttendeeEmailCell({ eventId, attendee, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(attendee.effectiveEmail || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  async function save() {
    setErr(null);
    setSaving(true);
    try {
      await updateAttendeeEmail(eventId, attendee.id, value);
      onUpdate?.({ ...attendee, effectiveEmail: value, emailCorrected: true, emailValid: true });
      setEditing(false);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="email-edit">
        <input type="email" value={value} onChange={(e) => setValue(e.target.value)} placeholder="correo@dominio.com" autoFocus />
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button className="btn btn-primary" style={{ padding: '4px 10px', fontSize: 12 }} disabled={saving} onClick={save}>
            {saving ? '…' : 'Guardar'}
          </button>
          <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => { setEditing(false); setValue(attendee.effectiveEmail || ''); setErr(null); }}>
            Cancelar
          </button>
        </div>
        {err && <div style={{ color: '#CF1A20', fontSize: 11, marginTop: 4 }}>{err}</div>}
        <div style={{ fontSize: 10, color: 'var(--idc-muted)', marginTop: 4 }}>
          Las correcciones solo aplican a la constancia; no modifican Odoo.
        </div>
      </div>
    );
  }

  const invalid = !attendee.emailValid;
  return (
    <div className={invalid ? 'email-invalid' : ''}>
      <div>
        {attendee.effectiveEmail || <em style={{ color: '#CF1A20' }}>Sin correo</em>}
        {attendee.emailCorrected && <span className="chip-corrected" title={`Original Odoo: ${attendee.email || '(vacío)'}`}>corregido</span>}
      </div>
      <button type="button" className="btn btn-ghost" style={{ padding: '2px 8px', fontSize: 11, marginTop: 4 }} onClick={() => setEditing(true)}>
        {attendee.effectiveEmail ? 'Editar' : 'Capturar'}
      </button>
    </div>
  );
}
