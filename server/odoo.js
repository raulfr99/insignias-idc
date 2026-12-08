import axios from 'axios';

const ODOO_URL = (process.env.REACT_APP_ODOO_URL || '').replace(/\/+$/, '');
const ODOO_DB = process.env.REACT_APP_ODOO_DB;
const ODOO_UID = parseInt(process.env.REACT_APP_ODOO_UID, 10);
const ODOO_PASS = process.env.REACT_APP_ODOO_PASS;

if (!ODOO_URL || !ODOO_DB || !ODOO_UID || !ODOO_PASS) {
  console.warn('[odoo] Variables faltantes en .env. Revisa REACT_APP_ODOO_URL/DB/UID/PASS.');
}

let rpcId = 1;

export async function executeKw(model, method, args = [], kwargs = {}) {
  const payload = {
    jsonrpc: '2.0',
    method: 'call',
    params: {
      service: 'object',
      method: 'execute_kw',
      args: [ODOO_DB, ODOO_UID, ODOO_PASS, model, method, args, kwargs],
    },
    id: rpcId++,
  };

  const { data } = await axios.post(`${ODOO_URL}/jsonrpc`, payload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: 30000,
  });

  if (data.error) {
    const detail = data.error.data || {};
    const msg = detail.message || data.error.message || 'Odoo RPC error';
    const err = new Error(msg);
    err.odoo = data.error;
    throw err;
  }
  return data.result;
}

export const searchRead = (model, domain = [], fields = [], options = {}) =>
  executeKw(model, 'search_read', [domain, fields], options);

export const read = (model, ids, fields = []) =>
  executeKw(model, 'read', [ids, fields]);

export const fieldsGet = (model, attributes = ['string', 'type', 'required', 'help']) =>
  executeKw(model, 'fields_get', [], { attributes });

// Única escritura permitida: una nota interna en el historial del registro.
// No crea actividades ni dispara correo a los seguidores (subtype mt_note).
export async function postNote(model, id, htmlBody) {
  if (process.env.ODOO_NOTES_ENABLED !== 'true') {
    throw new Error('Notas a Odoo deshabilitadas (ODOO_NOTES_ENABLED != true)');
  }
  return executeKw(model, 'message_post', [[Number(id)]], {
    body: htmlBody,
    message_type: 'comment',
    subtype_xmlid: 'mail.mt_note',
  });
}

// write genérico BLOQUEADO. Dejamos la export para que cualquier import antiguo
// falle en claro en vez de modificar Odoo sin querer.
export function write() {
  throw new Error('Escritura en Odoo deshabilitada: usa postNote() o actualiza DynamoDB.');
}
