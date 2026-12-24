import { useId } from 'react'
import type { Profile } from '../core/model'

type Mode = Profile['type'] | 'default'

const faceplates = {
  default: { ports: 1, label: 'BYPASS', light: 0 },
  direct: { ports: 1, label: 'DIRECT', light: 1 },
  system: { ports: 2, label: 'SYSTEM', light: 2 },
  auto: { ports: 4, label: 'SWITCH', light: 4 },
  fixed: { ports: 2, label: 'PROXY', light: 3 },
  pac: { ports: 3, label: 'SCRIPT', light: 2 },
}

function Cable({ path, signal = false }: { path: string; signal?: boolean }) {
  return (
    <g fill="none">
      <path d={path} transform="translate(0 5)" stroke="#24221c" opacity=".12" strokeWidth="11" />
      <path d={path} stroke="#262523" strokeWidth="10" />
      <path d={path} stroke={signal ? '#ff601e' : '#4c4b47'} strokeWidth="7.5" />
      <path
        d={path}
        transform="translate(0 -2)"
        stroke={signal ? '#ffa26c' : '#76736b'}
        strokeWidth="1.6"
      />
    </g>
  )
}

const vents = Array.from({ length: 14 }, (_, i) => i * 4.4)
const pins = [0, 1, 2, 3, 4, 5, 6, 7]
const sockets = [0, 1, 2, 3]

// One axonometric projection for the cover, faceplate, side and cable boots.
// The selected mode drives the ports and legend. Lights do not indicate latency.
export function Device({ mode, inlet = 'L-24 147' }: { mode: Mode; inlet?: string }) {
  const id = useId()
  const plate = faceplates[mode]
  const active = mode !== 'default'
  const cable = active ? '#fc571a' : '#aba9a0'
  return (
    <svg
      viewBox="0 0 380 220"
      className="device"
      fill="none"
      aria-hidden="true"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <pattern id={id} width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r=".73" fill="currentColor" />
        </pattern>
      </defs>
      <path d="M68 135 167 83 319 147 217 200Z" fill={`url(#${id})`} opacity=".58" />
      <path d="M77 128 167 78 310 138 217 188Z" fill="#22211f" opacity=".22" />
      <Cable path="M234 60 296 26Q312 17 332 26L407 59" />
      <g stroke="#272623" strokeWidth="1.3">
        <path d="M211 53 246 34 261 41 226 61Z" fill="#dedbd1" />
        <path d="M226 61 261 41v10l-35 20Z" fill="#74736e" />
        {[0, 1, 2, 3].map((n) => (
          <path key={n} d={`M${240 - n * 4} ${37 + n * 2.2}l15 7v8`} />
        ))}
        <path
          d="M84 119v9l19 8 9-4v-8M193 163v14l17 7 10-5v-11M275 123v22l9 3 12-7v-17"
          fill="#373735"
        />
        <path d="M73 78v35q0 7 6 10l128 55q7 3 14-1l81-44q5-3 5-9V88Z" fill="#dedbd1" />
        <path d="M214 138v41q4 0 8-2l80-44q5-3 5-9V88Z" fill="#b6b3a9" />
        <path d="M73 107q0 5 7 8l127 54q7 3 15-1l80-43q5-3 5-9" strokeWidth="1" />
        <path d="M73 83q0 5 7 8l127 54q7 3 15-1l80-43q5-3 5-9V88L73 78Z" fill="#eeece3" />
        <path
          d="M78 75 159 31q7-4 14-1l129 55q10 4 0 9l-81 44q-7 4-14 1L78 84q-10-4 0-9Z"
          fill="#faf9f2"
          strokeWidth="1.7"
        />
      </g>
      <g fill="#262521" transform="matrix(.94 .4 -.93 .5 166 28)">
        {vents.map((x) => (
          <rect key={x} x={16 + x} y="14" width="1.9" height="22" rx="1" />
        ))}
        {vents.map((x) => (
          <rect key={x} x={16 + x} y="40" width="1.9" height="12" rx="1" />
        ))}
        <path
          d="M15 69h28l-6 6H9ZM24 77h12L19 94H9Zm4 11h16l-6 6H22Z"
          transform="translate(6 -7)"
          fill={active ? '#f65319' : '#46453e'}
        />
        <g transform="translate(96 15)">
          {pins.map((x) => (
            <rect key={x} x={x * 5} width={x % 3 === 0 ? 3 : 1.4} height="8" />
          ))}
          <text x="0" y="16" fontSize="5.7" letterSpacing="1" fontFamily="monospace">
            ZL–0{plate.ports}
          </text>
        </g>
        <text
          x="134"
          textAnchor="end"
          y="78"
          fontSize="12"
          fontFamily="Geist, sans-serif"
          fontWeight="750"
          letterSpacing="-0.5"
        >
          Ziglane
        </text>
        <g transform="translate(86 84)">
          {sockets.map((n) => (
            <rect
              key={n}
              x={n * 13}
              width="10"
              height="3.8"
              rx="1"
              fill={n < plate.light ? '#ff5a19' : '#c5c1b7'}
            />
          ))}
        </g>
      </g>
      <g transform="matrix(.93 -.5 0 1 214 138)" fill="#393834">
        {vents.map((x) => (
          <rect key={x} x={20 + x} y="12" width="2.3" height="15" rx="1" />
        ))}
        <circle cx="9" cy="20" r="2" />
        <circle cx="91" cy="20" r="2" />
        <path d="M8 20h2m80 0h2" stroke="#dddbd0" strokeWidth=".7" />
      </g>
      <g transform="matrix(.94 .4 0 1 73 78)" fill="#252522">
        <rect x="9" y="14" width="26" height="16" rx="2" />
        {sockets.map((n) => (
          <circle
            key={n}
            cx={13 + n * 6}
            cy="22"
            r="1.75"
            fill={n < plate.light ? '#ff6a20' : '#696862'}
          />
        ))}
        <rect
          x="45"
          y="13"
          width={22 * plate.ports + 8}
          height="19"
          rx="1.6"
          fill="#afaea6"
          stroke="#373631"
          strokeWidth=".9"
        />
        {sockets.slice(0, plate.ports).map((n) => (
          <g key={n} transform={`translate(${49 + n * 22} 15)`}>
            <path d="M0 0h19v12h-5v3H5v-3H0Z" />
            {pins.map((p) => (
              <rect key={p} x={2 + p * 2} y="1.6" width="1.1" height="3.2" fill="#dfd8bf" />
            ))}
            <rect x="0" y="13" width="3" height="2" fill={n === 0 ? cable : '#66655f'} />
          </g>
        ))}
        {plate.ports < 4 && (
          <text
            x="139"
            textAnchor="end"
            y="26"
            fontSize="7"
            letterSpacing=".5"
            fontWeight="600"
            fontFamily="monospace"
          >
            {plate.label}
          </text>
        )}
      </g>
      <Cable path={`M116 132 58 164Q39 174 17 164${inlet}`} signal={active} />
      <g stroke="#2c2a26" strokeWidth="1.1">
        <path d="M119 113 136 120v13l-23 13-18-8v-12Z" fill="#eeece4" />
        <path d="M119 113 136 120 113 133 95 126Z" fill={cable} />
        <path d="M113 133 136 120v13l-23 13Z" fill={active ? '#d24b15' : '#73716b'} />
        <path d="M95 126 113 133v13l-18-8Z" fill={cable} />
        <path d="M113 133v13" />
        {[0, 1, 2, 3].map((n) => (
          <path key={n} d={`M${98 + n * 3.8} ${124.3 - n * 2.1}l18 7.6v12.5`} strokeWidth="1.3" />
        ))}
        <path d="M110 114 118 109l8 4-11 6-10-4Z" fill="#fffef8" />
      </g>
    </svg>
  )
}
