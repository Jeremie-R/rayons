import { useState, type ReactNode } from 'react'
import { keys, useBackend, useQuery } from '../data/store'
import { COLOUR_LABELS, TAG_INFO, tagLabel } from '../lib/tags'
import { EVENT_COLOURS, TAGS, type EventColour, type Project, type Tag } from '../lib/types'
import { CheckIcon, CloseIcon, FolderIcon, PlusIcon } from './icons'
import { Menu, MenuHeading, MenuItem, MenuSeparator } from './overlays'
import { TagDot, tooltip } from './ui'

type Trigger = Parameters<typeof Menu>[0]['trigger']

/** Choose one of the four tags, or none. */
export function TagPicker({ value, onChange, trigger, label = 'Tag' }: { value: Tag; onChange: (tag: Tag) => void; trigger: Trigger; label?: string }) {
  return (
    <Menu label={label} trigger={trigger} align="start">
      {(close) => (
        <>
          {TAGS.map((tag) => (
            <MenuItem
              key={tag}
              checked={value === tag}
              onSelect={() => {
                onChange(tag)
                close()
              }}
            >
              <span className="menu__tag">
                <TagDot tag={tag} title="" />
                {TAG_INFO[tag].label}
              </span>
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem
            checked={value === null}
            onSelect={() => {
              onChange(null)
              close()
            }}
          >
            <span className="menu__tag">
              <TagDot tag={null} title="" />
              no tag
            </span>
          </MenuItem>
        </>
      )}
    </Menu>
  )
}

/**
 * An event's colour, as swatches: first its tag's colour (the default), then the four colours
 * the tags don't use. Arrow keys move between them, like radio buttons.
 */
export function ColourSwatches({ value, tag, onChange, disabled }: { value: EventColour | null; tag: Tag; onChange: (colour: EventColour | null) => void; disabled?: boolean }) {
  const options = [null, ...EVENT_COLOURS]
  const labelOf = (colour: EventColour | null) => (colour ? COLOUR_LABELS[colour] : tag ? `The ${tagLabel(tag)} colour` : 'No colour')
  return (
    <div
      className="swatches"
      role="radiogroup"
      aria-label="Colour"
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        event.preventDefault()
        const group = event.currentTarget
        const next = options[(options.indexOf(value) + step + options.length) % options.length]
        onChange(next)
        requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
      }}
    >
      {options.map((colour) => (
        <button
          key={colour ?? 'tag'}
          type="button"
          role="radio"
          aria-checked={value === colour}
          aria-label={labelOf(colour)}
          tabIndex={value === colour ? 0 : -1}
          disabled={disabled}
          className="swatch"
          data-tag={tag ?? 'none'}
          data-colour={colour ?? undefined}
          onClick={() => onChange(colour)}
          {...tooltip(labelOf(colour))}
        >
          {value === colour && <CheckIcon size={14} aria-hidden="true" />}
        </button>
      ))}
    </div>
  )
}

/** Attach to a project, start a new one, or detach. */
export function ProjectPicker({
  value,
  onChange,
  trigger,
  label = 'Add to project',
}: {
  value: string | null
  onChange: (projectId: string | null, project?: Project) => void
  trigger: Trigger
  label?: string
}) {
  const backend = useBackend()
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const active = (projects ?? []).filter((project) => project.status === 'active' || project.id === value)

  return (
    <Menu label={label} trigger={trigger}>
      {(close) => (
        <>
          <MenuHeading>Projects</MenuHeading>
          {active.length === 0 && <p className="menu__note">No projects yet.</p>}
          {active.map((project) => (
            <MenuItem
              key={project.id}
              icon={FolderIcon}
              checked={project.id === value}
              onSelect={() => {
                onChange(project.id, project)
                close()
              }}
            >
              {project.name}
            </MenuItem>
          ))}
          <MenuSeparator />
          <NewProjectItem
            onCreate={async (name) => {
              const project = await backend.createProject(name)
              onChange(project.id, project)
              close()
            }}
          />
          {value && (
            <MenuItem
              icon={CloseIcon}
              onSelect={() => {
                onChange(null)
                close()
              }}
            >
              Remove from project
            </MenuItem>
          )}
        </>
      )}
    </Menu>
  )
}

function NewProjectItem({ onCreate }: { onCreate: (name: string) => Promise<void> }): ReactNode {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  if (!editing) {
    return (
      <MenuItem icon={PlusIcon} onSelect={() => setEditing(true)}>
        New project…
      </MenuItem>
    )
  }
  return (
    <form
      className="menu__form"
      onSubmit={async (event) => {
        event.preventDefault()
        if (!name.trim() || busy) return
        setBusy(true)
        try {
          await onCreate(name.trim())
        } finally {
          setBusy(false)
        }
      }}
    >
      <input className="field__input" autoFocus placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
      <button type="submit" className="button button--accent button--sm" disabled={!name.trim() || busy}>
        Create
      </button>
    </form>
  )
}
