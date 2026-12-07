import { api } from './client'
import { fetchProfile, updateProfile, uploadCv } from './profile'

afterEach(() => vi.restoreAllMocks())

test('fetchProfile reads the saved profile', async () => {
  const data = { target_role: 'Java Backend Developer', has_cv: true }
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data })

  expect(await fetchProfile()).toEqual(data)
  expect(get).toHaveBeenCalledWith('/profile')
})

test('updateProfile sends the fields in API names', async () => {
  const data = { full_name: 'Bao' }
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data })

  expect(await updateProfile({ fullName: 'Bao', targetRole: 'Java Backend Intern', englishTarget: 'IELTS 7.0' })).toEqual(data)
  expect(put).toHaveBeenCalledWith('/profile', {
    full_name: 'Bao',
    target_role: 'Java Backend Intern',
    english_target: 'IELTS 7.0',
  })
})

test('uploadCv posts the file as multipart with a long timeout', async () => {
  const data = { char_count: 20, preview: 'PHAM QUOC BAO' }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data })
  const file = new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' })

  expect(await uploadCv(file)).toEqual(data)
  const [url, form, config] = post.mock.calls[0]
  expect(url).toBe('/profile/upload-cv')
  expect(form).toBeInstanceOf(FormData)
  expect(form.get('file')).toBe(file)
  expect(config).toEqual({ timeout: 60000 })
})
