export function Disk({ importing = false }: { importing?: boolean }) {
  const shell = importing ? '#fa6329' : '#eeeDE6'
  return (
    <svg viewBox="0 0 136 112" width="136" height="112" className="disk" aria-hidden="true">
      <g
        transform="translate(63 21) matrix(.91 .37 -.78 .49 0 0)"
        stroke="#272724"
        strokeWidth="1.6"
        strokeLinejoin="round"
      >
        <rect x="2" y="14" width="74" height="76" rx="4" fill="#262420" stroke="none" opacity=".14" />
        <path d="M2 1h65l10 9v66l-5 7H-1q-4 0-2-4Z" fill={importing ? '#d64a16' : '#aaa99e'} />
        <path d="M3 0H67l10 10v64q0 3-3 3H3q-3 0-3-3V3Q0 0 3 0Z" fill={shell} />
        <path d="M12 0h50v28q0 2-2 2H14q-2 0-2-2Z" fill="#4b4b47" />
        <path d="M23 0h39v27H23Z" fill="#d5d5cf" />
        <path d="M47 5h9v17h-9Z" fill="#353532" />
        <path d="M14 77V40q0-3 3-3h43q3 0 3 3v37Z" fill="#fffdf7" />
        <path d="M15 69h47v7H15Z" fill={importing ? '#2f302b' : '#ff5a17'} stroke="none" />
        <path d="M4 66h5v6H4Zm64 0h5v6h-5Z" fill="#353532" />
        <path d="M18 57h41m-41 5h41" stroke="#89887f" strokeWidth="1" />
        <text
          x="19"
          y="52"
          stroke="none"
          fontSize="13"
          fontFamily="IBM Plex Mono,monospace"
          fontWeight="500"
          fill="#242422"
        >
          {importing ? '.BAK' : '.JSON'}
        </text>
      </g>
    </svg>
  )
}
