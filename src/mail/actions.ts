import { useMemo } from 'react'
import { useConfirm, useFeedback } from '../components/overlays'
import { invalidate, keys, updateCached, useBackend } from '../data/store'
import { planJoin, planRetag, question } from '../lib/linking'
import { openExternal } from '../lib/links'
import { tagLabel } from '../lib/tags'
import type { Project, Tag, ThreadSummary } from '../lib/types'

export const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')

/**
 * Lists and project numbers are fetched again once things settle: 1.5 seconds after the last
 * action, so archiving ten conversations in a row ends in one refresh, not ten. (The rows
 * already changed on screen straight away.)
 */
let listTimer: number | undefined
const refreshListsSoon = () => {
  window.clearTimeout(listTimer)
  listTimer = window.setTimeout(() => invalidate(keys.threads, keys.projects), 1500)
}

/** Mail actions with feedback, Undo where it makes sense, and fresh lists afterwards. */
export function useMailActions() {
  const backend = useBackend()
  const notify = useFeedback()
  const confirm = useConfirm()

  return useMemo(() => {
    // The conversation itself is read again now (one call); lists a little later.
    const refreshFor = (threadId?: string) => () => {
      if (threadId) invalidate(keys.thread(threadId))
      refreshListsSoon()
    }
    const patchLists = (id: string, patch: Partial<ThreadSummary>) =>
      updateCached<ThreadSummary[] | ThreadSummary>(keys.threads, (list) => (Array.isArray(list) ? list.map((t) => (t.id === id ? { ...t, ...patch } : t)) : list))
    // Takes a thread out of lists straight away; `everywhere` includes project lists.
    const dropFromLists = (id: string, everywhere: boolean) =>
      updateCached<ThreadSummary[]>(keys.threads, (list, key) => {
        if (!Array.isArray(list)) return list
        if (!everywhere && key.includes('"projectId"')) return list
        return list.filter((t) => t.id !== id)
      })

    // Everything in a project shares its tag: its rows change at once, everything reloads.
    const patchProject = (projectId: string, tag: Tag) =>
      updateCached<ThreadSummary[] | ThreadSummary>(keys.threads, (list) => (Array.isArray(list) ? list.map((t) => (t.projectId === projectId ? { ...t, tag } : t)) : list))
    const tagProject = async (project: Pick<Project, 'id'>, tag: Tag) => {
      patchProject(project.id, tag)
      await backend.setProjectTag(project.id, tag)
      invalidate('thread:', keys.events, keys.projects)
    }

    async function run(threadId: string, task: () => Promise<unknown>, message?: string, undo?: () => Promise<unknown>) {
      const refresh = refreshFor(threadId)
      try {
        await task()
        refresh()
        if (message) {
          notify(message, undo ? { action: { label: 'Undo', run: () => void undo().then(refresh, (e) => notify(errorText(e), { tone: 'error' })) } } : undefined)
        }
        return true
      } catch (error) {
        notify(errorText(error), { tone: 'error' })
        refresh()
        return false
      }
    }

    return {
      async setTag(thread: ThreadSummary, tag: Tag) {
        // In a project, the tag is the project's: re-tagging one re-tags them all.
        const project = thread.projectId ? await backend.getProject(thread.projectId).catch(() => null) : null
        const plan = project ? planRetag(project, thread.tag, tag) : { kind: 'plain' as const }
        if (project && plan.kind === 'project') {
          if (plan.ask && !(await confirm(question(plan, project, 'This conversation', thread.tag)))) return false
          return run(thread.id, () => tagProject(project, tag), tag ? `${project.name}: everything ${tagLabel(tag).toLowerCase()}` : `${project.name}: colours removed`)
        }
        patchLists(thread.id, { tag })
        return run(thread.id, () => backend.setThreadTag(thread.id, tag))
      },
      async setProject(thread: ThreadSummary, projectId: string | null, project?: Project) {
        const target = projectId ? (project ?? (await backend.getProject(projectId).catch(() => null))) : null
        // Joining a project: it takes the project's tag, or gives the project its own.
        const plan = target ? planJoin(target, thread.tag) : { kind: 'plain' as const }
        if (target && plan.kind !== 'plain' && plan.ask && !(await confirm(question(plan, target, 'This conversation', thread.tag)))) return false
        const retagged = plan.kind !== 'plain'
        return run(
          thread.id,
          async () => {
            await backend.setThreadProject(thread.id, projectId)
            // Either way the whole project is aligned, events that followed the mail included.
            if (target && plan.kind !== 'plain') {
              patchLists(thread.id, { tag: plan.tag })
              await tagProject(target, plan.tag)
            }
            // Linked events follow the mail, so calendars refresh too.
            invalidate(keys.events)
          },
          projectId ? `Added to ${target?.name ?? 'project'}${plan.kind !== 'plain' ? `, now ${tagLabel(plan.tag).toLowerCase()}` : ''}` : 'Removed from project',
          // Undo takes it out again; a tag it took stays.
          retagged ? undefined : () => backend.setThreadProject(thread.id, thread.projectId),
        )
      },
      setRead(thread: ThreadSummary, read: boolean) {
        patchLists(thread.id, { unread: !read })
        return run(thread.id, () => backend.setThreadRead(thread.id, read))
      },
      toggleArchived(thread: ThreadSummary) {
        const archived = !thread.archived
        dropFromLists(thread.id, false)
        return run(thread.id, () => backend.setThreadArchived(thread.id, archived), archived ? 'Archived' : 'Moved to inbox', () => backend.setThreadArchived(thread.id, !archived))
      },
      trash(thread: ThreadSummary) {
        dropFromLists(thread.id, true)
        return run(thread.id, () => backend.trashThread(thread.id), 'Moved to trash')
      },
      toggleSpam(thread: ThreadSummary) {
        const spam = !thread.spam
        dropFromLists(thread.id, true)
        return run(thread.id, () => backend.setThreadSpam(thread.id, spam), spam ? 'Reported as spam' : 'Not spam: moved to inbox', () => backend.setThreadSpam(thread.id, !spam))
      },
      async unsubscribe(thread: ThreadSummary) {
        try {
          const result = await backend.unsubscribe(thread.id)
          if ('open' in result) {
            openExternal(result.open)
            notify('Finish unsubscribing on the page that just opened')
          } else {
            notify(`Unsubscribed from ${thread.from.name || thread.from.email}`)
          }
          refreshFor(thread.id)()
        } catch (error) {
          notify(errorText(error), { tone: 'error' })
        }
      },
    }
  }, [backend, notify, confirm])
}
