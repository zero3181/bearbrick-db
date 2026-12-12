'use client'

import { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { uploadImage } from '@/lib/uploadImage'
import TopMenu from '@/components/TopMenu'
import Skeleton from '@/components/Skeleton'
import { compressImage } from '@/lib/compressImage'
import PhotoInput from '@/components/PhotoInput'
import { signInWithGoogle } from '@/lib/nativeAuth'

interface Series {
  id: string
  name: string
}

interface Category {
  id: string
  name: string
}

export default function SuggestBearbrickPage() {
  const t = useTranslations('suggest')
  const tc = useTranslations('common')
  const { data: session, status } = useSession()
  const [seriesList, setSeriesList] = useState<Series[]>([])
  const [categoryList, setCategoryList] = useState<Category[]>([])
  const [formData, setFormData] = useState({
    name: '',
    seriesId: '',
    categoryId: '',
    description: '',
    isSecret: false,
    rarityPercentage: '',
  })
  const [note, setNote] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    fetch('/api/series')
      .then((res) => (res.ok ? res.json() : []))
      .then(setSeriesList)
      .catch(() => setSeriesList([]))
    fetch('/api/categories')
      .then((res) => (res.ok ? res.json() : []))
      .then(setCategoryList)
      .catch(() => setCategoryList([]))
  }, [])

  const handleImageSelect = async (file: File) => {
    const compressed = await compressImage(file)
    setImageFile(compressed)
    setImagePreview(URL.createObjectURL(compressed))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      let imageUrl: string | null = null
      if (imageFile) {
        const ext = imageFile.name.split('.').pop() || 'jpg'
        const blob = await uploadImage(`suggestion-${Date.now()}.${ext}`, imageFile)
        imageUrl = blob.url
      }

      const res = await fetch('/api/edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: note,
          newData: {
            name: formData.name,
            seriesId: formData.seriesId || null,
            categoryId: formData.categoryId || null,
            description: formData.description || null,
            isSecret: formData.isSecret,
            rarityPercentage: formData.rarityPercentage === '' ? null : parseFloat(formData.rarityPercentage),
            imageUrl,
          },
        }),
      })

      if (res.ok) {
        setSubmitted(true)
      } else {
        alert(t('submissionFailed'))
      }
    } catch (error) {
      console.error('Failed to submit suggestion:', error)
      alert(t('submissionFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const isSecretCategory = categoryList.find((c) => c.id === formData.categoryId)?.name === 'Secret'

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-100 pt-[env(safe-area-inset-top)]">
        <div className="max-w-2xl mx-auto px-4 py-4 flex justify-between items-center">
          <Link href="/" className="text-sm text-gray-500 hover:text-gray-900">
            ← {tc('back')}
          </Link>
          <TopMenu />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-1">{t('title')}</h1>
        <p className="text-sm text-gray-500 mb-8">{t('subtitle')}</p>

        {status === 'loading' ? (
          <div className="space-y-4" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-4 w-20 rounded" />
                <Skeleton className="h-10 rounded" />
              </div>
            ))}
            <Skeleton className="h-24 rounded" />
            <Skeleton className="h-10 rounded" />
          </div>
        ) : !session ? (
          <button
            onClick={() => signInWithGoogle()}
            className="w-full px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300"
          >
            {t('signInToSuggest')}
          </button>
        ) : submitted ? (
          <div className="bg-gray-50 border rounded-lg p-6 text-center">
            <p className="font-semibold mb-2">{t('thanksMessage')}</p>
            <p className="text-sm text-gray-500 mb-4">{t('thanksSubtext')}</p>
            <Link href="/" className="text-blue-600 hover:underline text-sm">
              {t('backToCollection')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block font-semibold mb-1">{t('name')} *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-2 border rounded"
                required
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('seriesLabel')} *</label>
              <select
                value={formData.seriesId}
                onChange={(e) => setFormData({ ...formData, seriesId: e.target.value })}
                className="w-full px-4 py-2 border rounded"
                required
              >
                <option value="">{t('selectASeries')}</option>
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('categoryLabel')}</label>
              <select
                value={formData.categoryId}
                onChange={(e) => {
                  const categoryId = e.target.value
                  const isSecretCat = categoryList.find((c) => c.id === categoryId)?.name === 'Secret'
                  setFormData({ ...formData, categoryId, isSecret: isSecretCat ? true : formData.isSecret })
                }}
                className="w-full px-4 py-2 border rounded"
              >
                <option value="">{t('noCategory')}</option>
                {categoryList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={`flex items-center gap-2 font-semibold ${isSecretCategory ? 'opacity-50' : ''}`}>
                <input
                  type="checkbox"
                  checked={isSecretCategory ? true : formData.isSecret}
                  disabled={isSecretCategory}
                  onChange={(e) => setFormData({ ...formData, isSecret: e.target.checked })}
                  className="w-4 h-4"
                />
                {tc('secret')}
              </label>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('rarityLabel')}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={formData.rarityPercentage}
                onChange={(e) => setFormData({ ...formData, rarityPercentage: e.target.value })}
                placeholder={t('rarityPlaceholder')}
                className="w-full px-4 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('descriptionLabel')}</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-4 py-2 border rounded"
                rows={3}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('imageLabel')}</label>
              <div className="flex flex-col items-start gap-3">
                <PhotoInput
                  onSelect={handleImageSelect}
                  label={imagePreview ? t('changeImage') : t('attachImage')}
                />
                {imagePreview && (
                  <img src={imagePreview} alt="" className="w-40 h-40 object-cover object-top rounded-lg border border-gray-200" />
                )}
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('noteLabel')}</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('notePlaceholder')}
                className="w-full px-4 py-2 border rounded"
                rows={2}
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? t('submitting') : t('submit')}
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
