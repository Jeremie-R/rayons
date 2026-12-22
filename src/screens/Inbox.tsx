import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { CheckIcon, ComposeIcon, FilterIcon, InboxIcon, RetryIcon, SearchIcon } from '../components/icons'
import { Menu, MenuItem, useFeedback } from '../components/overlays'
import { Illustration } from '../components/Illustration'
import { Button, EmptyState, ErrorNote, IconButton, Loading, tooltip } from '../components/ui'
import { ListEdge, useListHidden, useListWidth } from '../components/ResizeHandle'
import { invalidate, keys, prefetch, updateCached, useBackend, useQuery } from '../data/store'
import { useIsMobile } from '../lib/hooks'
import { useShortcut } from '../lib/shortcuts'
import { tagLabel } from '../lib/tags'
import { TAGS, type MailBox, type TagId, type ThreadQuery } from '../lib/types'
import { useCompose } from '../mail/Composer'
import { usePullToRefresh } from '../lib/usePullToRefresh'
import { errorText, useMailActions } from '../mail/actions'
import { inboxOrder, ThreadList } from '../mail/ThreadList'
import { ThreadView } from '../mail/ThreadView'

type Filter = 'unread' | 'attachments' | 'loose' | 'in-project'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'unread', label: 'Unread only' },
  { value: 'attachments', label: 'With attachments' },
  { value: 'in-project', label: 'In a project' },
  { value: 'loose', label: 'Not in a project' },
]
const TITLES: Record<MailBox, string> = { inbox: 'Inbox', archived: 'Archived', spam: 'Spam', sent: 'Sent' }

export function InboxScreen() {
  const backend = useBackend()
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const { threadId } = useParams()
  const [params, setParams] = useSearchParams()
  const compose = useCompose()

  const box = (['archived', 'spam', 'sent'].includes(params.get('box') ?? '') ? params.get('box') : 'inbox') as MailBox
  const tag = (TAGS as readonly string[]).includes(params.get('tag') ?? '') ? (params.get('tag') as TagId) : 'all'
  const filter = params.get('filter') as Filter | null
  const search = params.get('q') ?? ''
  const [searchDraft, setSearchDraft] = useState(search)

  useEffect(() => {
    if (searchDraft === search) return
    const timer = setTimeout(() => setParam('q', searchDraft.trim() || null), 300)
    return () => clearTimeout(timer)
  }, [searchDraft])

  const query: ThreadQuery = { box, tag, search }
  const threadsKey = `${keys.threads}${JSON.stringify(query)}`
  const { data, error, reload } = useQuery(threadsKey, () => backend.listThreads(query))
  const notify = useFeedback()
  const refresh = async () => {
    try {
      const fresh = await backend.listThreads(query)
      updateCached(threadsKey, () => fresh)
      // The list showed an error: load it again properly, which clears it.
      if (error) reload()
    } catch (reason) {
      notify(`Couldn’t check for new mail: ${errorText(reason)}`, { tone: 'error' })
    }
  }
  // Phones: pull the list down from the top to fetch new mail.
  const pullRefresh = usePullToRefresh<HTMLDivElement>(refresh)
  // Desktop: the button by the title (or ⇧R), which also looks for replies in the open conversation.
  const [checking, setChecking] = useState(false)
  const checkMail = async () => {
    if (checking) return
    setChecking(true)
    if (threadId) invalidate(keys.thread(threadId))
    // At least one turn of the icon, so a quick answer still shows.
    await Promise.all([refresh(), new Promise((resolve) => setTimeout(resolve, 800))])
    setChecking(false)
  }
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())

  // Unread threads opened during this visit keep their place in the list (see inboxOrder).
  const readNow = useRef(new Set<string>())
  const listKey = `${box}:${tag}:${filter}:${search}`
  const lastListKey = useRef(listKey)
  if (lastListKey.current !== listKey) {
    lastListKey.current = listKey
    readNow.current = new Set()
  }
  const opened = data?.find((t) => t.id === threadId)
  if (opened?.unread) readNow.current.add(opened.id)

  const threads = useMemo(() => {
    let list = data ?? []
    if (filter === 'unread') list = list.filter((t) => t.unread)
    if (filter === 'attachments') list = list.filter((t) => t.hasAttachments)
    if (filter === 'loose') list = list.filter((t) => !t.projectId)
    if (filter === 'in-project') list = list.filter((t) => t.projectId)
    return box === 'inbox' ? inboxOrder(list, readNow.current) : list
  }, [data, filter, box])

  function setParam(name: string, value: string | null) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value === null) next.delete(name)
        else next.set(name, value)
        return next
      },
      { replace: true },
    )
  }

  const listUrl = `/inbox${params.size ? `?${params}` : ''}`
  const openThread = (id: string) => navigate(`/inbox/${id}${params.size ? `?${params}` : ''}`)
  // The list as it was while the open conversation was in it (archiving removes it at once).
  const listWithOpen = useRef<typeof threads>([])
  if (threadId && threads.some((t) => t.id === threadId)) listWithOpen.current = threads
  const afterGone = () => {
    const list = listWithOpen.current
    const index = list.findIndex((t) => t.id === threadId)
    const next = list[index + 1] ?? list[index - 1]
    if (!mobile && next && next.id !== threadId) openThread(next.id)
    else navigate(listUrl)
  }

  const [listWidth, setListWidth] = useListWidth()
  const actions = useMailActions()
  const searchInput = useRef<HTMLInputElement>(null)
  // Rows the pointer rests on load ahead, one at a time (sweeping over the list loads little).
  const loadingAhead = useRef(false)
  const load = (id: string) => {
    if (loadingAhead.current) return
    const started = prefetch(keys.thread(id), () => backend.getThread(id))
    if (!started) return
    loadingAhead.current = true
    void started.finally(() => (loadingAhead.current = false))
  }

  // Gmail's keys: j/k move through conversations, / searches, c composes.
  const step = (direction: 1 | -1) => {
    if (threads.length === 0) return
    const index = threads.findIndex((t) => t.id === threadId)
    const next = threads[index < 0 ? 0 : Math.max(0, Math.min(threads.length - 1, index + direction))]
    if (next && next.id !== threadId) openThread(next.id)
  }
  useShortcut('c', () => compose.open())
  useShortcut('R', () => void checkMail())
  useShortcut('j', () => step(1))
  useShortcut('k', () => step(-1))
  useShortcut('/', () => searchInput.current?.focus())

  // The conversations either side of the open one load in the background.
  useEffect(() => {
    if (!threadId) return
    const index = threads.findIndex((t) => t.id === threadId)
    for (const neighbour of [threads[index + 1], threads[index - 1]]) if (neighbour) load(neighbour.id)
  }, [threadId, threads])

  // Desktop: the list can step aside while a conversation is open (⌘B, or the button).
  const [listHidden, setListHidden] = useListHidden('inbox')
  const canHideList = !mobile && !!threadId
  const hideList = canHideList && listHidden
  useShortcut('Mod b', () => setListHidden(!listHidden), canHideList)

  // With the list hidden, the conversation's header steps through it instead (↑ ↓, like k j).
  const openIndex = threads.findIndex((t) => t.id === threadId)
  const listNav = {
    prev: openIndex > 0 ? () => step(-1) : null,
    next: openIndex >= 0 && openIndex < threads.length - 1 ? () => step(1) : null,
  }

  const unread = (data ?? []).filter((t) => t.unread).length
  const showList = (!mobile || !threadId) && !hideList
  const showDetail = !mobile || !!threadId

  return (
    <div className="split" style={{ '--list': `${listWidth}px` } as CSSProperties}>
      {showList && (
        <section className="list-pane" aria-label={TITLES[box]}>
          <header className="list-pane__header">
            <div className="list-pane__title">
              <h1>{TITLES[box]}</h1>
              {!mobile && (
                <IconButton
                  icon={RetryIcon}
                  label={checking ? 'Checking for new mail…' : 'Check for new mail'}
                  shortcut="R"
                  size={20}
                  className={checking ? 'is-spinning' : ''}
                  aria-busy={checking}
                  onClick={() => void checkMail()}
                />
              )}
              <IconButton icon={ComposeIcon} label="New message" shortcut="c" variant="round" onClick={() => compose.open()} />
            </div>
            <div className="search">
              <SearchIcon size={16} />
              <input
                ref={searchInput}
                data-tooltip="Search mail"
                data-keys="/"
                type="search"
                className="search__input"
                placeholder="search"
                aria-label="Search mail"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
              />
              <span className="search__divider" />
              <Menu
                label="Filter"
                trigger={(props) => <IconButton {...props} icon={FilterIcon} label="Filter" active={!!filter} className="search__filter" />}
              >
                {(close) => (
                  <>
                    {FILTERS.map((option) => (
                      <MenuItem
                        key={option.value}
                        checked={filter === option.value}
                        onSelect={() => {
                          setParam('filter', filter === option.value ? null : option.value)
                          close()
                        }}
                      >
                        {option.label}
                      </MenuItem>
                    ))}
                  </>
                )}
              </Menu>
            </div>
            <div className="tag-bar" role="group" aria-label="Show colour">
              <button type="button" className={`tag tag--all tag--button ${tag === 'all' ? 'is-active' : ''}`} aria-pressed={tag === 'all'} onClick={() => setParam('tag', null)}>
                all
              </button>
              {TAGS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="swatch swatch--filter"
                  data-tag={t}
                  aria-pressed={tag === t}
                  aria-label={`Only ${tagLabel(t).toLowerCase()}`}
                  onClick={() => setParam('tag', tag === t ? null : t)}
                  {...tooltip(tagLabel(t))}
                >
                  {tag === t && <CheckIcon size={14} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </header>

          <div className="list-pane__body" ref={pullRefresh.ref}>
            {(pullRefresh.shown > 0 || pullRefresh.refreshing) && (
              <div className={`pull-refresh ${pullRefresh.refreshing ? 'is-refreshing' : ''}`} style={{ height: pullRefresh.shown }} role="status" aria-live="polite">
                <span className="pull-refresh__spinner" style={{ transform: pullRefresh.refreshing ? undefined : `rotate(${pullRefresh.progress * 270}deg)`, opacity: Math.max(0.3, pullRefresh.progress) }} />
                <span className="pull-refresh__label">{pullRefresh.refreshing ? 'Checking for new mail…' : pullRefresh.ready ? 'Release to refresh' : 'Pull to refresh'}</span>
              </div>
            )}
            {!!error && !!data && (
              <div className="stale-note" role="status">
                <span>Couldn’t refresh: {error instanceof Error ? error.message : 'something went wrong'}</span>
                <button type="button" onClick={reload}>
                  Retry
                </button>
              </div>
            )}
            {error && !data ? (
              <ErrorNote error={error} onRetry={reload} />
            ) : !data ? (
              <Loading label="Loading mail" />
            ) : threads.length === 0 ? (
              <EmptyState title={search ? 'Nothing matches' : box === 'inbox' ? 'All clear' : `Nothing in ${TITLES[box].toLowerCase()}`} icon={InboxIcon} art={!search && box === 'inbox' ? 'clear' : undefined}>
                {search ? 'Try other words, or another tag.' : box === 'inbox' && tag !== 'all' ? `No ${tagLabel(tag).toLowerCase()} mail in your inbox.` : null}
              </EmptyState>
            ) : (
              <ThreadList threads={threads} selectedId={threadId} onOpen={(t) => openThread(t.id)} projects={projects}
                onHover={(t) => load(t.id)}
                showRecipients={box === 'sent'}
                onSwipe={box === 'spam' ? undefined : (t) => void actions.toggleArchived(t).then((ok) => ok && t.id === threadId && navigate(listUrl))}
                onArchive={box === 'spam' || box === 'sent' ? undefined : (t) => void actions.toggleArchived(t).then((ok) => ok && t.id === threadId && navigate(listUrl))}
              />
            )}
            <div className="list-pane__footer">
              {box === 'inbox' ? (
                <>
                  <Button onClick={() => setParam('box', 'archived')}>show archived</Button>
                  <Button onClick={() => setParam('box', 'sent')}>sent</Button>
                  <Button onClick={() => setParam('box', 'spam')}>inspect spam</Button>
                </>
              ) : (
                <Button onClick={() => setParam('box', null)}>back to inbox</Button>
              )}
            </div>
            <Illustration kind="sidebar" className="list-art" />
          </div>
        </section>
      )}

      {!mobile && <ListEdge width={listWidth} onChange={setListWidth} hidden={hideList} onToggle={canHideList ? setListHidden : undefined} />}

      {showDetail && (
        <section className="detail-pane" aria-label="Conversation">
          {threadId ? (
            <ThreadView threadId={threadId} onBack={() => navigate(listUrl)} onGone={afterGone} nav={hideList ? listNav : undefined} />
          ) : (
            <EmptyState title={unread ? `${unread} unread in ${tag === 'all' ? TITLES[box].toLowerCase() : tagLabel(tag).toLowerCase()}` : 'No conversation selected'} icon={InboxIcon} art="inbox">
              Pick a conversation on the left, or press <kbd>j</kbd>. <kbd>?</kbd> shows every shortcut.
            </EmptyState>
          )}
        </section>
      )}

    </div>
  )
}
