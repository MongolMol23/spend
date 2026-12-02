import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { supabase } from '../../data/supabase'
import type { Database } from '../../data/database.types'
import { Toast } from '../../ui/Toast'
import type { Label } from '../../i18n/locales'
import { Check, ChevronRight, Copy, KeyRound, Link2, Search, ShieldCheck, SlidersHorizontal, UserRound, UsersRound } from 'lucide-react'
import { FeatureHeading } from '../../ui/FeatureHeading'
import { LedgerEditor } from '../../ui/LedgerEditor'
import './admin.css'

type AccountRow = Database['public']['Functions']['spend_admin_users']['Returns'][number]
const filters = [
  { value: '', label: 'adminAllStatuses' },
  { value: 'pending', label: 'adminPendingBadge' },
  { value: 'approved', label: 'adminApproved' },
  { value: 'rejected', label: 'adminRejected' },
] as const
const pageSize = 12

function AccountStatus({ status }: { status: AccountRow['status'] }) {
  const { t } = useTranslation()
  return <span className="status admin-account-status" data-state={status === 'approved' ? 'accepted' : status === 'rejected' ? 'declined' : 'pending'}>
    {t(status === 'approved' ? 'adminApproved' : status === 'rejected' ? 'adminRejected' : 'adminPendingBadge')}
  </span>
}

export function AdminAccounts() {
  const { t } = useTranslation()
  const [userId, setUserId] = useState<string | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    const listener = supabase?.auth.onAuthStateChange((_, session) => setUserId(session?.user.id ?? null))
    return () => listener?.data.subscription.unsubscribe()
  }, [])

  return <main className="shell admin-page" id="main" tabIndex={-1} data-page-swipe-scope>
    <FeatureHeading title={t('adminAccounts')} icon={ShieldCheck} accent="lavender" />
    {userId === undefined ? <p role="status">{t('loading')}</p>
      : userId ? <AccountQueue key={userId} /> : <p>{t('adminAccessRequired')}</p>}
  </main>
}

function AccountQueue() {
  const { t, i18n } = useTranslation()
  const [rows, setRows] = useState<AccountRow[]>()
  const [failure, setFailure] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<string>()
  const [filterOpen, setFilterOpen] = useState(false)
  const [detailsId, setDetailsId] = useState<string>()
  const [params] = useSearchParams()
  const recoveryView = params.get('tab') === 'recovery'
  const [previousView, setPreviousView] = useState(recoveryView)
  const [managedId, setManagedId] = useState<string>()
  const [page, setPage] = useState(0)
  const [pending, setPending] = useState<{ id: string; action: string }>()
  const busy = pending !== undefined
  const [notice, setNotice] = useState<Label>()
  const [requests, setRequests] = useState<string[]>([])
  const [resetLink, setResetLink] = useState<{ id: string; url: string }>()

  if (recoveryView !== previousView) {
    setPreviousView(recoveryView)
    setSearch('')
    setPage(0)
  }

  useEffect(() => {
    const controller = new AbortController()
    void supabase!.rpc('spend_admin_users').abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return
      if (error) setFailure(true)
      else setRows(data)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!rows) return
    const controller = new AbortController()
    async function refresh() {
      const { data } = await supabase!.rpc('spend_recovery_queue').abortSignal(controller.signal)
      if (data && !controller.signal.aborted) setRequests(data)
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [rows])

  async function act(row: AccountRow, action: 'approved' | 'rejected' | 'reset' | 'shared') {
    if (busy) return
    setPending({ id: row.id, action })
    setNotice(undefined)
    try {
      if (action === 'reset') {
        setResetLink(undefined)
        const { data, error } = await supabase!.functions.invoke<{ token: string }>('manual-recovery', { body: { targetId: row.id } })
        if (error || !data?.token) throw error ?? new Error('Missing recovery token')
        const url = new URL('/account/reset', location.origin)
        url.searchParams.set('token_hash', data.token)
        setResetLink({ id: row.id, url: url.href })
      } else if (action === 'shared') {
        const { error } = await supabase!.rpc('spend_finish_recovery', { target_id: row.id })
        if (error) throw error
        setRequests(current => current.filter(id => id !== row.id))
        setResetLink(undefined)
        setManagedId(undefined)
      } else {
        const { error } = await supabase!.rpc('spend_review_account', { target_id: row.id, decision: action })
        if (error) throw error
        const refreshed = await supabase!.rpc('spend_admin_users')
        if (refreshed.error) throw refreshed.error
        setRows(refreshed.data)
        setNotice('adminReviewSaved')
      }
    } catch {
      setNotice('accountError')
    } finally {
      setPending(undefined)
    }
  }

  if (failure) return <p>{t('adminAccessRequired')}</p>
  if (!rows) return <p role="status">{t('loading')}</p>
  const query = search.trim().toLowerCase()
  const activeStatus = status ?? (rows.some(row => row.status === 'pending') ? 'pending' : '')
  const filtered = rows.filter(row => (recoveryView ? row.status === 'approved' && requests.includes(row.id)
    : !activeStatus || row.status === activeStatus)
    && [row.email, row.username, row.display_name].some(value => (value ?? '').toLowerCase().includes(query)))
  const managed = recoveryView ? filtered.find(row => row.id === managedId) : undefined
  const details = recoveryView ? undefined : rows.find(row => row.id === detailsId)
  const managedName = managed?.display_name ?? managed?.username ?? managed?.email
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'Africa/Cairo' })
  const number = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-EG')
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1))
  const start = currentPage * pageSize
  const visible = filtered.slice(start, start + pageSize)

  async function copyResetLink(url: string) {
    setNotice(undefined)
    try {
      await navigator.clipboard.writeText(url)
      setNotice('manualRecoveryCopied')
    } catch {
      setNotice('accountError')
    }
  }

  return <>
    <nav className="site-nav ledger-view-switch admin-views" aria-label={t('adminAccounts')}
      data-page-swipe-nav="admin-view" data-page-swipe-replace>
      <Link to="/admin" replace preventScrollReset aria-current={!recoveryView ? 'page' : undefined}>
        <UsersRound size={18} aria-hidden="true" /><span>{t('adminAllAccounts')}</span>
      </Link>
      <Link to="/admin?tab=recovery" replace preventScrollReset aria-current={recoveryView ? 'page' : undefined}>
        <KeyRound size={18} aria-hidden="true" /><span>{t('manualRecoveryQueue')}</span>
        {requests.length > 0 && <strong>{number.format(requests.length)}</strong>}
      </Link>
    </nav>
    <section className="panel admin-directory" data-page-swipe-panel="admin-view"
      aria-label={t(recoveryView ? 'manualRecoveryQueue' : 'adminDirectory')}>
      <div className="admin-directory-header">
        <div className="admin-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label={t('adminSearch')} placeholder={t('adminSearch')} value={search}
            onChange={event => {
              if (!recoveryView && event.target.value.trim() && !search.trim()) setStatus('')
              setSearch(event.target.value)
              setPage(0)
            }} />
        </div>
        {!recoveryView && <button type="button" className="secondary admin-status-trigger" data-active={Boolean(activeStatus)}
          aria-label={t('adminStatus') + ' · ' + t(filters.find(filter => filter.value === activeStatus)?.label ?? 'adminAllStatuses')}
          aria-haspopup="dialog" onClick={() => setFilterOpen(true)}>
          <SlidersHorizontal size={18} aria-hidden="true" />
        </button>}
      </div>
      {visible.length === 0 && <p className="empty-state">{t(!query && recoveryView ? 'adminRecoveryEmpty'
        : !query && activeStatus === 'pending' ? 'adminQueueEmpty' : 'noItems')}</p>}
      <ul className="ledger admin-list" data-recovery={recoveryView || undefined}>
        {visible.map(row => {
          const name = row.display_name ?? row.username ?? row.email
          const identity = <span className="admin-user-identity">
            <span className="admin-avatar" aria-hidden="true">{name ? Array.from(name)[0].toLocaleUpperCase() : '?'}</span>
            <span className="admin-user-copy">
              <strong><bdi>{name}</bdi></strong>
              {row.username && <small><bdi dir="ltr">@{row.username}</bdi></small>}
              {(recoveryView || !row.username) && row.email && row.email !== name && <small><bdi dir="ltr">{row.email}</bdi></small>}
            </span>
          </span>
          return <li className="admin-user" data-status={row.status} key={row.id}>
            {recoveryView ? <>{identity}<button type="button" className="secondary admin-recovery-open" aria-haspopup="dialog"
              onClick={() => { setNotice(undefined); setResetLink(undefined); setManagedId(row.id) }}>
              <KeyRound size={16} aria-hidden="true" />{t('adminReviewRequest')}
            </button></> : <button type="button" className="admin-account-row" data-swipe-control aria-haspopup="dialog" onClick={() => setDetailsId(row.id)}>
              {identity}<AccountStatus status={row.status} /><ChevronRight size={16} aria-hidden="true" />
            </button>}
            {!recoveryView && row.status === 'pending' && <div className="admin-user-actions">
              <button className="primary" disabled={busy} aria-busy={pending?.id === row.id && pending.action === 'approved'} onClick={() => void act(row, 'approved')}>{t('adminApprove')}</button>
              <button className="secondary admin-reject" disabled={busy} aria-busy={pending?.id === row.id && pending.action === 'rejected'} onClick={() => void act(row, 'rejected')}>{t('adminReject')}</button>
            </div>}
        </li>})}
      </ul>
      {filtered.length > pageSize && <div className="admin-pages">
        <button type="button" className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t('adminPrevious')}</button>
        <bdi>{number.format(start + 1)}–{number.format(start + visible.length)} / {number.format(filtered.length)}</bdi>
        <button type="button" className="secondary" disabled={start + visible.length >= filtered.length} onClick={() => setPage(currentPage + 1)}>{t('adminNext')}</button>
      </div>}
      {!managed && notice && <Toast kind={notice === 'accountError' ? 'error' : 'success'}
        message={t(notice)} />}
    </section>
    {filterOpen && <LedgerEditor titleId="admin-status-title" busy={false} onClose={() => setFilterOpen(false)}>
      <section className="panel admin-status-panel">
        <h2 id="admin-status-title">{t('adminStatus')}</h2>
        <div className="admin-status-options">
          {filters.map(({ value, label }) => <button type="button" key={value} aria-pressed={value === activeStatus}
            onClick={() => { setStatus(value); setPage(0); setFilterOpen(false) }}>
            <span>{t(label)}</span>
            <bdi>{number.format(value ? rows.filter(row => row.status === value).length : rows.length)}</bdi>
            {value === activeStatus && <Check size={17} aria-hidden="true" />}
          </button>)}
        </div>
      </section>
    </LedgerEditor>}
    {details && <LedgerEditor titleId="admin-details-title" busy={false} onClose={() => setDetailsId(undefined)}>
      <section className="panel admin-details-panel">
        <h2 id="admin-details-title">{t('adminAccountDetails')}</h2>
        <div className="admin-details-heading">
          <strong><bdi>{details.display_name ?? details.username ?? details.email}</bdi></strong>
          <AccountStatus status={details.status} />
        </div>
        <dl className="admin-details-data">
          {details.username && <div><dt>{t('username')}</dt><dd><bdi dir="ltr">@{details.username}</bdi></dd></div>}
          {details.email && <div><dt>{t('email')}</dt><dd><bdi dir="ltr">{details.email}</bdi></dd></div>}
          <div><dt>{t('memberSince')}</dt><dd><time dateTime={details.created_at}>{date.format(new Date(details.created_at))}</time></dd></div>
          {details.reviewed_at && <div><dt>{t('adminReviewed')}</dt><dd><time dateTime={details.reviewed_at}>{date.format(new Date(details.reviewed_at))}</time></dd></div>}
        </dl>
      </section>
    </LedgerEditor>}
    {managed && <LedgerEditor titleId="admin-reset-title" busy={busy}
      onClose={() => { setManagedId(undefined); setResetLink(undefined); setNotice(undefined) }}>
      <section className="panel admin-reset">
        <h2 id="admin-reset-title">{t('adminManageRecovery')}</h2>
        <div className="admin-reset-identity">
          <span className="icon-tile" aria-hidden="true"><UserRound size={18} /></span>
          <div className="admin-user-copy">
            <strong><bdi>{managedName}</bdi></strong>
            {managed.email && managed.email !== managedName && <small><bdi dir="ltr">{managed.email}</bdi></small>}
          </div>
        </div>
        <p className="admin-reset-hint"><ShieldCheck size={18} aria-hidden="true" />{t('manualRecoveryShareHint')}</p>
        {resetLink?.id === managed.id &&
          <input aria-label={t('manualRecoveryLink')} dir="ltr" readOnly value={resetLink.url} onFocus={event => event.currentTarget.select()} />}
        <div className="admin-reset-actions">
          {resetLink?.id === managed.id ? <>
            <button type="button" className="primary" onClick={() => void copyResetLink(resetLink.url)}>
              <Copy size={18} aria-hidden="true" />{t('manualRecoveryCopy')}
            </button>
            <button type="button" className="secondary" disabled={busy} aria-busy={pending?.action === 'shared'}
              onClick={() => void act(managed, 'shared')}>
              <Check size={18} aria-hidden="true" />{t('manualRecoveryShared')}
            </button>
          </> : <button type="button" className="primary" disabled={busy} aria-busy={pending?.action === 'reset'}
            onClick={() => void act(managed, 'reset')}>
            <Link2 size={18} aria-hidden="true" />{t('manualRecoveryGenerate')}
          </button>}
        </div>
        {notice && <Toast kind={notice === 'accountError' ? 'error' : 'success'} message={t(notice)} />}
      </section>
    </LedgerEditor>}
  </>
}
