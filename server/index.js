import { config } from 'dotenv';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env') });

const { createApp } = await import('./app.js');
const app = createApp();

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`[insignias-idc] server listo en http://localhost:${PORT}`);
  console.log(`[odoo] ${process.env.REACT_APP_ODOO_URL} db=${process.env.REACT_APP_ODOO_DB} uid=${process.env.REACT_APP_ODOO_UID}`);
  console.log(`[storage] driver=${process.env.STORAGE_DRIVER || 'local'}`);
});
