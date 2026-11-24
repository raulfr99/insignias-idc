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

export const write = (model, ids, values) =>
  executeKw(model, 'write', [ids, values]);

export const fieldsGet = (model, attributes = ['string', 'type', 'required', 'help']) =>
  executeKw(model, 'fields_get', [], { attributes });
