// Renders a bearbrick photo edge-to-edge (matching the surrounding card),
// or - when there's no photo yet - the dummy bearbrick silhouette (shrunk to
// 80% and centered, no border). The silhouette has a bold white "?" drawn on
// its belly, so it reads as "unknown/no photo" rather than a fake real photo.
export default function BearbrickThumb({
  src,
  alt,
  className = '',
}: {
  src: string | null | undefined
  alt: string
  className?: string
}) {
  if (!src) {
    return (
      <div className="relative w-full h-full flex items-center justify-center" role="img" aria-label={alt}>
        <img src="/bearbrick-placeholder.svg" alt="" className="w-4/5 h-4/5 object-contain" />
      </div>
    )
  }
  return <img src={src} alt={alt} className={`w-full h-full object-cover object-top ${className}`} />
}
