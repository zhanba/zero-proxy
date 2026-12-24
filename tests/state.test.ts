import { describe, expect, it, vi } from 'vitest'
import { initialConfig } from '../src/core/defaults'
import { commit, type ProxyAdapter, parseStored, prepareSave } from '../src/platform/state'

function adapter(level: chrome.types.LevelOfControl = 'controlled_by_this_extension'): ProxyAdapter {
  return {
    control: vi.fn().mockResolvedValue(level),
    apply: vi.fn().mockResolvedValue(undefined),
    save: vi.fn().mockResolvedValue(undefined),
  }
}

const current = { revision: 1, config: { ...initialConfig(), activeId: 'direct' } }
const next = { revision: 2, config: { ...initialConfig(), activeId: 'local' } }

describe('browser state', () => {
  it('leaves a fresh browser and preference-only changes alone', async () => {
    const browser = adapter()
    const initial = parseStored(undefined)
    expect(initial.config.activeId).toBeNull()
    expect(initial.config.profiles.find((p) => p.type === 'auto')?.rules).toHaveLength(0)
    const updated = structuredClone(current)
    updated.config.preferences.reload = true
    expect(await commit(browser, current, updated)).toBe(false)
    expect(browser.apply).not.toHaveBeenCalled()
    expect(browser.save).toHaveBeenCalledWith(updated)
  })
  it('refuses stale edits', () => {
    expect(() => prepareSave(current, { type: 'save', revision: 0, config: current.config })).toThrow(
      /Another window/,
    )
    expect(prepareSave(current, { type: 'save', revision: 1, config: next.config })).toEqual(next)
  })
  it.each(['controlled_by_other_extensions', 'not_controllable'] as const)(
    'handles %s before writing',
    async (state) => {
      const browser = adapter(state)
      await expect(commit(browser, current, next)).rejects.toThrow()
      expect(browser.apply).not.toHaveBeenCalled()
      expect(browser.save).not.toHaveBeenCalled()
    },
  )
  it('does not save on browser rejection', async () => {
    const browser = adapter()
    vi.mocked(browser.apply).mockRejectedValueOnce(new Error('denied'))
    await expect(commit(browser, current, next)).rejects.toThrow('denied')
    expect(browser.save).not.toHaveBeenCalled()
  })
  it('rolls back applied browser changes if storage fails', async () => {
    const browser = adapter()
    vi.mocked(browser.save).mockRejectedValueOnce(new Error('quota'))
    await expect(commit(browser, current, next)).rejects.toThrow('quota')
    expect(browser.apply).toHaveBeenCalledTimes(2)
    expect(browser.apply).toHaveBeenLastCalledWith({ mode: 'direct' })
  })
  it('releases control if a competing extension wins the change', async () => {
    const browser = adapter('controlled_by_other_extensions')
    vi.mocked(browser.control).mockResolvedValueOnce('controllable_by_this_extension')
    await expect(commit(browser, parseStored(null), next)).rejects.toThrow()
    expect(browser.apply).toHaveBeenLastCalledWith(null)
    expect(browser.save).not.toHaveBeenCalled()
  })
  it('recompiles a live auto profile after a referenced proxy changes', async () => {
    const browser = adapter()
    const config = initialConfig(true)
    const updated = structuredClone(config)
    const local = updated.profiles.find((p) => p.type === 'fixed')
    if (!local?.server) throw new Error('missing proxy')
    local.server.port = 65533
    await commit(browser, { config, revision: 0 }, { config: updated, revision: 1 })
    expect(browser.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'pac_script',
        pacScript: { mandatory: true, data: expect.stringContaining('127.0.0.1:65533') },
      }),
    )
  })
})

describe('profile labels on upgrade', () => {
  it('upgrades the old built-in labels without changing route IDs, preferences or user labels', () => {
    const { config } = current
    const settings = {
      ...config,
      version: 1,
      profiles: config.profiles.map((p) => {
        if (p.id === 'local') return { ...p, name: '\u672c\u5730\u4ee3\u7406' }
        if (p.id === 'auto') return { ...p, name: '\u81ea\u52a8\u5207\u6362' }
        if (p.id === 'socks') return { ...p, name: 'Custom office' }
        return p
      }),
    }
    const stored = parseStored({ revision: 6, config: settings })
    expect(stored.config.version).toBe(2)
    expect(stored.config.activeId).toBe(config.activeId)
    expect(stored.config.pinned).toEqual(config.pinned)
    expect(stored.config.preferences).toEqual(config.preferences)
    expect(stored.config.profiles.map((p) => p.name)).toEqual([
      'Auto Switch',
      'Local proxy',
      'Custom office',
      'Sample PAC',
    ])
    expect(parseStored(stored)).toEqual(stored)
  })
  it('resolves new built-in label collisions while keeping user-defined profiles', () => {
    const config = initialConfig(true)
    const before = {
      ...config,
      version: 1,
      profiles: config.profiles.map((p) => {
        if (p.id === 'auto') return { ...p, name: '\u81ea\u52a8\u5207\u6362' }
        if (p.id === 'local') return { ...p, name: 'Direct' }
        if (p.id === 'socks') return { ...p, name: 'Auto Switch' }
        return p
      }),
    }
    const updated = parseStored({ revision: 4, config: before }).config
    expect(updated.profiles.map((p) => p.name)).toEqual([
      'Auto Switch (2)',
      'Direct (2)',
      'Auto Switch',
      'PAC script',
    ])
    const profile = updated.profiles.find((p) => p.type === 'auto')
    expect(profile?.rules[0]?.target).toBe('local')
    expect(updated.activeId).toBe('auto')
  })
  it('leaves Unicode names unchanged once a user has saved settings in this version', () => {
    const config = initialConfig(true)
    const profile = config.profiles[0]
    if (!profile) throw new Error('Missing fixture')
    profile.name = '\u81ea\u52a8\u5207\u6362'
    expect(parseStored({ config, revision: 1 }).config).toEqual(config)
    expect(() => parseStored({ config: { ...config, version: 3 }, revision: 1 })).toThrow(
      /Invalid settings/,
    )
  })
})
