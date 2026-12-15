import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
  withCredentials: true,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

// Rutas donde un 401 es ESPERADO (ej: /auth/me al cargar la app sin sesión):
// no queremos disparar el evento global en esos casos.
const SILENT_401 = [
  /\/auth\/me$/,
  /\/auth\/login$/,
  /\/auth\/activate\b/,
  /\/auth\/reset$/,
  /\/auth\/request-link$/,
  /\/claim\/check$/,
  /\/claim$/,
  /\/claim\/request-pending$/,
  // Un 401 en un archivo (ej. plantilla cuyo permiso cambió) NO debe desloguear
  // al usuario — solo rompe la imagen. Antes esto causaba la sensación de
  // "página pegada" después del login si un asset caía mal configurado.
  /\/files\//,
];

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const status = err?.response?.status;
    const url = err?.config?.url || '';
    if (status === 401 && !SILENT_401.some((rx) => rx.test(url))) {
      // El contexto escucha este evento, limpia user y redirige a /login.
      window.dispatchEvent(new CustomEvent('idc:auth-expired', { detail: { url } }));
    }
    return Promise.reject(err);
  },
);

export default api;

export async function fetchEvents(limit = 200) {
  const { data } = await api.get('/events', { params: { limit } });
  return data;
}

export async function fetchEvent(id) {
  const { data } = await api.get(`/events/${id}`);
  return data;
}

export async function fetchAttendees(eventId) {
  const { data } = await api.get(`/events/${eventId}/attendees`);
  return data;
}

export async function fetchTags() {
  const { data } = await api.get('/event-tags');
  return data;
}

export async function finishEvent(id) {
  const { data } = await api.post(`/events/${id}/finish`);
  return data;
}

export async function health() {
  const { data } = await api.get('/health');
  return data;
}

// --- Plantillas (EventTemplates) ---------------------------------------------

export async function fetchTemplate(eventId) {
  try {
    const { data } = await api.get(`/events/${eventId}/template`);
    return data;
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

export async function saveTemplate(eventId, form) {
  const fd = new FormData();
  if (form.insignia instanceof File) fd.append('insignia', form.insignia);
  if (form.fondo instanceof File) fd.append('fondo', form.fondo);
  if (form.carousel instanceof File) fd.append('carousel', form.carousel);
  if (form.resetFondo) fd.append('resetFondo', 'true');
  if (form.resetCarousel) fd.append('resetCarousel', 'true');
  if (form.tipoEvento) fd.append('tipoEvento', form.tipoEvento);
  if (form.formato) fd.append('formato', form.formato);
  // Siempre mandamos descripcion si está presente (incluso vacía → borra override).
  if (form.descripcion !== undefined) fd.append('descripcion', form.descripcion);
  for (const k of ['horas', 'modalidad', 'ciudad']) {
    if (form[k] !== undefined && form[k] !== null) fd.append(k, form[k]);
  }
  const { data } = await api.put(`/events/${eventId}/template`, fd);
  return data;
}

export async function deleteTemplate(eventId) {
  const { data } = await api.delete(`/events/${eventId}/template`);
  return data;
}

export async function copyTemplateFrom(targetEventId, sourceEventId) {
  const { data } = await api.post(`/events/${targetEventId}/template/copy-from/${sourceEventId}`);
  return data;
}

export function templatePreviewUrl(eventId, attendeeId) {
  const qs = attendeeId ? `?attendeeId=${attendeeId}&_=${Date.now()}` : `?_=${Date.now()}`;
  return `/api/events/${eventId}/template/preview.png${qs}`;
}

export async function fetchTemplatesBatch(ids) {
  if (!ids?.length) return {};
  const { data } = await api.get('/templates', { params: { ids: ids.join(',') } });
  return data;
}

// --- Asistentes -------------------------------------------------------------

export async function updateAttendeeEmail(eventId, attendeeId, email) {
  const { data } = await api.put(`/events/${eventId}/attendees/${attendeeId}/email`, { email });
  return data;
}

export async function updateAttendeeName(eventId, attendeeId, nombre) {
  const { data } = await api.put(`/events/${eventId}/attendees/${attendeeId}/name`, { nombre });
  return data;
}

// --- Envío (Fase 2) --------------------------------------------------------

export async function fetchSendSummary(eventId) {
  const { data } = await api.get(`/events/${eventId}/send/summary`);
  return data;
}

export async function sendTest(eventId, email) {
  const { data } = await api.post(`/events/${eventId}/send/test`, { email });
  return data;
}

export async function sendBatch(eventId) {
  // Timeout largo: el batch puede tardar varios minutos (en Lambda es sincrónico).
  // Mientras tanto el modal muestra progreso en vivo via /send/status (DynamoDB).
  const { data } = await api.post(`/events/${eventId}/send`, {}, { timeout: 5 * 60 * 1000 });
  return data;
}

export async function resendAll(eventId) {
  // Igual: timeout largo porque es sincrónico.
  const { data } = await api.post(`/events/${eventId}/send/resend-all`, {}, { timeout: 5 * 60 * 1000 });
  return data;
}

export async function fetchSendStatus(eventId) {
  const { data } = await api.get(`/events/${eventId}/send/status`);
  return data;
}

export async function resendAttendee(eventId, attendeeId) {
  const { data } = await api.post(`/events/${eventId}/attendees/${attendeeId}/resend`);
  return data;
}

export async function regenerateAttendee(eventId, attendeeId) {
  const { data } = await api.post(`/events/${eventId}/attendees/${attendeeId}/regenerate`);
  return data;
}

export async function deleteTestBadges(eventId) {
  const { data } = await api.delete(`/events/${eventId}/test-badges`);
  return data;
}

export async function resetEventSend(eventId) {
  const { data } = await api.post(`/events/${eventId}/send/reset`);
  return data;
}

export async function fetchBadges(eventId) {
  const { data } = await api.get(`/events/${eventId}/badges`);
  return data;
}

// --- Auth (Fase 3) ---------------------------------------------------------

export async function me() {
  try {
    // Cache-buster para que CloudFront/navegador NUNCA sirvan una versión vieja
    const { data } = await api.get('/auth/me', { params: { _: Date.now() } });
    return data;
  } catch (err) { if (err?.response?.status === 401) return null; throw err; }
}

export async function login({ email, password, remember }) {
  const { data } = await api.post('/auth/login', { email, password, remember });
  return data;
}

export async function logout() {
  const { data } = await api.post('/auth/logout');
  return data;
}

export async function requestLink(email) {
  const { data } = await api.post('/auth/request-link', { email });
  return data;
}

export async function activateCheck(token) {
  const { data } = await api.post('/auth/activate/check', { token });
  return data;
}

export async function activate({ token, password, passwordConfirm }) {
  const { data } = await api.post('/auth/activate', { token, password, passwordConfirm });
  return data;
}

export async function resetPassword({ token, password, passwordConfirm }) {
  const { data } = await api.post('/auth/reset', { token, password, passwordConfirm });
  return data;
}

export async function changePassword({ current, password, passwordConfirm }) {
  const { data } = await api.post('/auth/change-password', { current, password, passwordConfirm });
  return data;
}

// Perfil y mis insignias
export async function fetchMyBadges() {
  const { data } = await api.get('/me/badges');
  return data;
}
export async function fetchMyBadge(folio) {
  const { data } = await api.get(`/me/badges/${folio}`);
  return data;
}
export async function updateMyProfile(nombre) {
  const { data } = await api.put('/me/profile', { nombre });
  return data;
}

export async function selfClaimBadge(folio) {
  const { data } = await api.post('/me/badges/claim', { folio });
  return data;
}

// --- Eventos públicos (usuarios no admin + visitantes) ----------------------

export async function fetchPublicEvents() {
  // Cache-buster: si un admin acaba de subir una imagen de carrusel, el
  // visitante debe verla al instante (sin F5 ni esperar TTL).
  const { data } = await api.get('/public/events', { params: { _: Date.now() } });
  return data;
}

export async function fetchPublicEvent(id) {
  const { data } = await api.get(`/public/events/${id}`, { params: { _: Date.now() } });
  return data;
}

export async function postEventInterest(id, payload) {
  const { data } = await api.post(`/public/events/${id}/interest`, payload);
  return data;
}

export async function fetchPublicBadge(folio) {
  const { data } = await api.get(`/public/badges/${folio}`);
  return data;
}

// --- Claim flow (reclamar insignia desde token del correo) ------------------

export async function checkClaimToken(token) {
  const { data } = await api.get('/claim/check', { params: { t: token } });
  return data;
}

export async function claimBadge(payload) {
  const { data } = await api.post('/claim', payload);
  return data;
}

export async function requestPendingClaims(email) {
  const { data } = await api.post('/claim/request-pending', { email });
  return data;
}
