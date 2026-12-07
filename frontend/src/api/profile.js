import { api } from './client'

// Reading a long PDF on the server takes a few seconds, more than the default 15s on a slow connection.
export const UPLOAD_CV_TIMEOUT_MS = 60000

export async function fetchProfile() {
  const { data } = await api.get('/profile')
  return data
}

export async function updateProfile({ fullName, targetRole, englishTarget }) {
  const { data } = await api.put('/profile', {
    full_name: fullName,
    target_role: targetRole,
    english_target: englishTarget,
  })
  return data
}

// The reply holds the character count and the first 500 characters; fetchProfile has the whole text.
export async function uploadCv(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post('/profile/upload-cv', form, { timeout: UPLOAD_CV_TIMEOUT_MS })
  return data
}
