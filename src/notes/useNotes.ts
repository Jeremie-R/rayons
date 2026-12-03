import { useMemo } from 'react'
import { useConfirm, useFeedback } from '../components/overlays'
import { invalidate, keys, updateCached, useBackend } from '../data/store'
import { planJoin, planRetag, question } from '../lib/linking'
import { tagLabel } from '../lib/tags'
import type { Note, NoteDraft, Tag } from '../lib/types'
import { errorText } from '../mail/actions'

// Notes follow the same colour rule as mail and events (lib/linking): a note in a project has
// the project's colour; giving it another colour recolours the project (asking first when
// that reaches further).

export function useNoteActions() {
  const backend = useBackend()
  const notify = useFeedback()
  const askFirst = useConfirm()

  return useMemo(() => {
    const patch = (id: string, change: Partial<Note>) =>
      updateCached<Note[]>(keys.notes, (list) => (Array.isArray(list) ? list.map((note) => (note.id === id ? { ...note, ...change } : note)) : list))
    const refresh = () => invalidate(keys.notes)
    /** The project's colour changed everywhere: mail, events, other notes. */
    const recolourProject = async (projectId: string, tag: Tag) => {
      await backend.setProjectTag(projectId, tag)
      invalidate(keys.projects, keys.threads, 'thread:', keys.events)
    }
    const projectOf = (id: string | null) => (id ? backend.getProject(id).catch(() => null) : Promise.resolve(null))
    const fail = (error: unknown) => {
      notify(errorText(error), { tone: 'error' })
      refresh()
    }

    return {
      /** Saves a new note. In a project it takes the project's colour, or gives it its own. */
      async create(draft: NoteDraft): Promise<Note | null> {
        let next = draft
        let projectColour: Tag | undefined
        const project = await projectOf(draft.projectId)
        if (project) {
          const plan = planJoin(project, draft.tag)
          if (plan.kind !== 'plain' && plan.ask && !(await askFirst(question(plan, project, 'This note', draft.tag)))) next = { ...draft, projectId: null }
          else if (plan.kind === 'item') next = { ...draft, tag: plan.tag }
          else if (plan.kind === 'project') projectColour = plan.tag
        }
        try {
          const note = await backend.createNote(next)
          if (project && projectColour !== undefined) await recolourProject(project.id, projectColour)
          refresh()
          return note
        } catch (error) {
          fail(error)
          return null
        }
      },

      /** Title and text, as you type (the editor saves them a moment after you stop). */
      async write(note: Note, change: Pick<Partial<NoteDraft>, 'title' | 'body'>) {
        patch(note.id, change)
        try {
          await backend.updateNote(note.id, change)
        } catch (error) {
          fail(error)
        }
      },

      async setColour(note: Note, tag: Tag) {
        if (note.tag === tag) return true
        const project = await projectOf(note.projectId)
        const plan = project ? planRetag(project, note.tag, tag) : ({ kind: 'plain' } as const)
        if (project && plan.kind !== 'plain' && plan.ask && !(await askFirst(question(plan, project, 'This note', note.tag)))) return false
        patch(note.id, { tag })
        try {
          await backend.updateNote(note.id, { tag })
          if (project && plan.kind === 'project') {
            await recolourProject(project.id, tag)
            notify(tag ? `${project.name}: everything ${tagLabel(tag).toLowerCase()}` : `${project.name}: colours removed`)
          }
          refresh()
          return true
        } catch (error) {
          fail(error)
          return false
        }
      },

      /** Puts it in a project (or none). Returns the colour it ends up with, or undefined if cancelled. */
      async setProject(note: Note, projectId: string | null): Promise<Tag | undefined> {
        const project = await projectOf(projectId)
        let tag = note.tag
        let projectColour: Tag | undefined
        if (project) {
          const plan = planJoin(project, note.tag)
          if (plan.kind !== 'plain' && plan.ask && !(await askFirst(question(plan, project, 'This note', note.tag)))) return undefined
          if (plan.kind === 'item') tag = plan.tag
          if (plan.kind === 'project') projectColour = plan.tag
        }
        patch(note.id, { projectId, tag })
        try {
          await backend.updateNote(note.id, { projectId, tag })
          if (project && projectColour !== undefined) await recolourProject(project.id, projectColour)
          refresh()
          return tag
        } catch (error) {
          fail(error)
          return undefined
        }
      },

      async setPinned(note: Note, pinned: boolean) {
        patch(note.id, { pinned })
        try {
          await backend.updateNote(note.id, { pinned })
          refresh()
        } catch (error) {
          fail(error)
        }
      },

      async remove(note: Note) {
        updateCached<Note[]>(keys.notes, (list) => (Array.isArray(list) ? list.filter((n) => n.id !== note.id) : list))
        try {
          await backend.deleteNote(note.id)
          refresh()
          notify('Note deleted', {
            action: {
              label: 'Undo',
              run: () => void backend.createNote({ title: note.title, body: note.body, tag: note.tag, projectId: note.projectId, pinned: note.pinned }).then(refresh),
            },
          })
        } catch (error) {
          fail(error)
        }
      },
    }
  }, [backend, notify, askFirst])
}
