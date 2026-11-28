import { apiFetch } from '../config/api';

export function blockUser(uid: string) {
  return apiFetch(`/api/admin/users/${encodeURIComponent(uid)}/block`, { method: 'POST' });
}

export function unblockUser(uid: string) {
  return apiFetch(`/api/admin/users/${encodeURIComponent(uid)}/unblock`, { method: 'POST' });
}

export function deleteUser(uid: string) {
  return apiFetch(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
}
