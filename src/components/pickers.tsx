import { useState, type ReactNode } from 'react'
import { keys, useBackend, useQuery } from '../data/store'
import { tagLabel } from '../lib/tags'
import { TAGS, type Project, type Tag } from '../lib/types'
import { CheckIcon, CloseIcon, FolderIcon, PlusIcon, TagIcon } from './icons'
import { Menu, MenuHeading, MenuItem, MenuSeparator } from './overlays'
import { IconButton, TagDot, tooltip } from './ui'

type Trigger = Parameters<typeof Menu>[0]['trigger']

/** Choose a colour, or none. */
export function TagPicker({ value, onChange, trigger, label = 'Colour' }: { value: Tag; onChange: (tag: Tag) => void; trigger: Trigger; label?: string }) {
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
                {tagLabel(tag)}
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
              No colour
            </span>
          </MenuItem>
        </>
      )}
    </Menu>
  )
}

/**
 * The trigger for a colour menu in a header: the colour itself, as a round button, or a tag
 * icon while there's none. `menu` names it for code that opens it from a shortcut.
 */
export function colourTrigger(tag: Tag, menu: string, shortcut?: string): Trigger {
  return (props) =>
    tag ? (
      <button type="button" {...props} data-menu={menu} data-tag={tag} className="swatch swatch--trigger" aria-label={`${tagLabel(tag)}: change colour`} {...tooltip('Change colour', shortcut)} />
    ) : (
      <IconButton {...props} data-menu={menu} icon={TagIcon} label="Add a colour" shortcut={shortcut} size={24} />
    )
}

/**
 * The colours as swatches, then "none". Arrow keys move between them, like radio buttons.
 * `none` renames that last one and gives it a class (the widgets' "Phone colours").
 */
export function ColourSwatches({
  value,
  onChange,
  disabled,
  none,
}: {
  value: Tag
  onChange: (tag: Tag) => void
  disabled?: boolean
  none?: { label: string; className: string }
}) {
  const options: Tag[] = [...TAGS, null]
  const labelOf = (tag: Tag) => (tag ? tagLabel(tag) : (none?.label ?? tagLabel(null)))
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
      {options.map((tag) => (
        <button
          key={tag ?? 'none'}
          type="button"
          role="radio"
          aria-checked={value === tag}
          aria-label={labelOf(tag)}
          tabIndex={value === tag ? 0 : -1}
          disabled={disabled}
          className={`swatch ${tag ? '' : (none?.className ?? 'swatch--none')}`}
          data-tag={tag ?? 'none'}
          onClick={() => onChange(tag)}
          {...tooltip(labelOf(tag))}
        >
          {value === tag && <CheckIcon size={14} aria-hidden="true" />}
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
