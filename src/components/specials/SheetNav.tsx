// Top bar of a modal-style screen: a text action on each side, title centred.
export default function SheetNav({
  left,
  title,
  right,
}: {
  left: React.ReactNode
  title: string
  right?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-30 bg-[#f2f2f7]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto grid h-14 max-w-xl grid-cols-[1fr_auto_1fr] items-center px-2">
        <div className="justify-self-start">{left}</div>
        <h1 className="max-w-[55vw] truncate text-[17px] font-semibold text-gray-900">{title}</h1>
        <div className="justify-self-end">{right}</div>
      </div>
    </header>
  )
}

export const navTextButton = 'px-2 py-3 text-[17px] text-gray-900 disabled:text-[#c7c7cc]'
