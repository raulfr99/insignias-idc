import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
});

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
  if (form.tipoEvento) fd.append('tipoEvento', form.tipoEvento);
  if (form.formato) fd.append('formato', form.formato);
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
  const { data } = await api.post(`/events/${eventId}/send`, {});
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

export async function fetchBadges(eventId) {
  const { data } = await api.get(`/events/${eventId}/badges`);
  return data;
}
