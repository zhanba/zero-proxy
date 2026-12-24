import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { runnerImport } from 'vite'

const {
  module: { Device },
} = await runnerImport('./src/ui/Device.tsx')

// Reuse the actual profile artwork without shipping any React code on the site.
export function device(mode, inlet) {
  return renderToStaticMarkup(createElement(Device, { mode, inlet }), { identifierPrefix: mode })
}
