'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { setPendingPhoto } from '@/lib/specialsDraft'
import ActionSheet from './ActionSheet'
import { CameraIcon, LinkIcon, PencilIcon, PhotosIcon, SparkleIcon } from './icons'

const NEW = '/my-collection/special/new'

// The "+" choices: photo first (AI fills in the rest), then link or typing.
// A picked photo is handed to the add screen through specialsDraft.
export default function AddSpecialSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('specials')
  const router = useRouter()
  const withPhoto = (file: File) => {
    setPendingPhoto(file)
    router.push(`${NEW}?from=photo`)
  }

  return (
    <ActionSheet
      open={open}
      onClose={onClose}
      label={t('add')}
      actions={[
        {
          key: 'camera',
          label: t('takePhoto'),
          icon: <CameraIcon />,
          trailing: <SparkleIcon label={t('aiAutofill')} />,
          photo: 'camera',
          onPhoto: withPhoto,
        },
        { key: 'photos', label: t('library'), icon: <PhotosIcon />, photo: 'photos', onPhoto: withPhoto },
        { key: 'link', label: t('linkShort'), icon: <LinkIcon />, onClick: () => router.push(`${NEW}?from=link`) },
        { key: 'manual', label: t('manual'), icon: <PencilIcon />, onClick: () => router.push(NEW) },
      ]}
    />
  )
}
