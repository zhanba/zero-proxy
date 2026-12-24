import { Check, ChevronDown, X } from 'lucide-react'
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { Profile } from '../core/model'
import { useApp } from './app'

export function Brand() {
  return (
    <span className="brand">
      <img src="./mark.svg" alt="" width="36" height="36" />
      Ziglane
    </span>
  )
}

// Thirteen-dot faceplates keep the same shapes at toolbar and page sizes.
function glyph(rows: string[]) {
  return rows
    .flatMap((row, y) => [...row].map((pixel, x) => (pixel === '#' ? `M${x * 2} ${y * 2}h2v2h-2Z` : '')))
    .join('')
}

const marks = {
  direct: glyph([
    '....#####....',
    '..##..#..##..',
    '.#..#...#..#.',
    '.#..#...#..#.',
    '#############',
    '#..#.....#..#',
    '#..#.....#..#',
    '#..#.....#..#',
    '#############',
    '.#..#...#..#.',
    '.#..#...#..#.',
    '..##..#..##..',
    '....#####....',
  ]),
  system: glyph([
    '.............',
    '.###########.',
    '##.........##',
    '#...........#',
    '#...........#',
    '#...........#',
    '#...........#',
    '#...........#',
    '#############',
    '.....###.....',
    '.....###.....',
    '...#######...',
  ]),
  auto: glyph([
    '..........#..',
    '..........##.',
    '###.....#####',
    '..##...##.##.',
    '...##.##..#..',
    '....###......',
    '.....#.......',
    '....###......',
    '...##.##..#..',
    '..##...##.##.',
    '###.....#####',
    '..........##.',
    '..........#..',
  ]),
  fixed: glyph([
    '.............',
    '.###########.',
    '##.........##',
    '#.##....###.#',
    '##.........##',
    '.###########.',
    '.............',
    '.###########.',
    '##.........##',
    '#.##....###.#',
    '##.........##',
    '.###########.',
  ]),
  socks: glyph([
    '....#####....',
    '....#...#....',
    '....#...#....',
    '....#####....',
    '......#......',
    '..#########..',
    '..#.......#..',
    '..#.......#..',
    '#####...#####',
    '#...#...#...#',
    '#...#...#...#',
    '#####...#####',
  ]),
  pac: glyph([
    '.............',
    '.......##....',
    '.......#.....',
    '...#...#.#...',
    '..##...#.##..',
    '.##...##..##.',
    '##....#....##',
    '.##..##...##.',
    '..##.#...##..',
    '...#.#...#...',
    '.....#.......',
    '....##.......',
  ]),
}

export function ProfileIcon({
  profile,
  size = 21,
}: {
  profile: Pick<Profile, 'type' | 'color'> & { server?: { scheme: string } }
  size?: number
}) {
  const key =
    profile.type === 'fixed' && profile.server?.scheme.startsWith('socks') ? 'socks' : profile.type
  const width = size >= 20 ? 26 : size >= 18 ? 21 : 18
  return (
    <span className="profile-icon profile-glyph" data-color={profile.color}>
      <svg aria-hidden="true" width={width} height={width} viewBox="0 0 26 26" fill="currentColor">
        <path d={marks[key]} />
      </svg>
    </span>
  )
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={16} />
    </span>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
    >
      <span />
    </button>
  )
}

export function IconButton({
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      {...props}
    />
  )
}

export function Modal({
  title,
  onClose,
  children,
  className = '',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { clearSaveError } = useApp()
  useLayoutEffect(() => {
    const el = ref.current
    clearSaveError()
    el?.showModal()
    return () => el?.close()
  }, [clearSaveError])
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onMouseDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (
          event.target === event.currentTarget &&
          (event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom)
        )
          onClose()
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <IconButton label="Close" onClick={onClose}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>
  )
}

export function Footer({
  close,
  text = 'Save',
  danger,
  disabled,
}: {
  close: () => void
  text?: string
  danger?: boolean
  disabled?: boolean
}) {
  const { saveError } = useApp()
  return (
    <div className="modal-footer">
      {saveError && (
        <span className="text-danger" role="alert">
          {saveError}
        </span>
      )}
      <button className="btn" type="button" onClick={close}>
        Cancel
      </button>
      <button className={`btn ${danger ? 'danger' : 'primary'}`} type="submit" disabled={disabled}>
        {text}
      </button>
    </div>
  )
}

export function Menu({
  label,
  trigger,
  children,
  align = 'right',
  className = 'icon-btn',
  wide,
}: {
  label: string
  trigger: ReactNode
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
  wide?: boolean
}) {
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLFieldSetElement>(null)
  const [open, setOpen] = useState(false)
  const id = useId()

  function position() {
    const anchor = button.current?.getBoundingClientRect()
    const menu = list.current
    if (!anchor || !menu) return
    const x = align === 'right' ? anchor.right - menu.offsetWidth : anchor.left
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`
    const above =
      window.innerHeight - anchor.bottom < menu.offsetHeight + 8 &&
      anchor.top > window.innerHeight - anchor.bottom
    const y = above ? anchor.top - menu.offsetHeight - 6 : anchor.bottom + 6
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`
  }
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e.target !== list.current) list.current?.hidePopover()
    }
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-label={label}
        aria-expanded={open}
        popoverTarget={id}
        onClick={(event) => {
          event.preventDefault()
          list.current?.togglePopover()
          if (list.current?.matches(':popover-open')) {
            position()
            if (event.detail === 0) list.current.querySelector('button')?.focus()
          }
        }}
      >
        {trigger}
      </button>
      <fieldset
        ref={list}
        id={id}
        popover="auto"
        aria-label={label}
        className={`menu${wide ? ' wide' : ''}`}
        onToggle={(event) => setOpen(event.currentTarget.matches(':popover-open'))}
        onKeyDown={(event) => {
          if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
          const buttons = Array.from(
            event.currentTarget.querySelectorAll('button:not(:disabled)'),
          ) as HTMLButtonElement[]
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          buttons[
            (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
          ]?.focus()
          event.preventDefault()
        }}
      >
        {children}
      </fieldset>
    </>
  )
}

export function MenuItem({
  children,
  onClick,
  selected,
  danger,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  selected?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`menu-item${danger ? ' text-danger' : ''}${selected ? ' selected' : ''}`}
      disabled={disabled}
      onClick={(event) => {
        event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
        onClick()
      }}
    >
      {children}
      {selected && <Check size={16} className="end" />}
    </button>
  )
}
