import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 45000,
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
