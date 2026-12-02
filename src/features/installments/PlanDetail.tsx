import { Modal } from '../../ui/Modal'
import { LedgerEditor } from '../../ui/LedgerEditor'
import { Toast } from '../../ui/Toast'
import { Archive, ArrowLeft, CalendarDays, Check, Clock3, Pencil, Plus, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ledgerToday } from '../../data/calendar'
import type { Label } from '../../i18n/locales'
import { Amount } from '../../ui/Amount'
import { DateField } from '../../ui/DateField'
import { Select } from '../../ui/Select'
import { paymentInput, type Due, type InstallmentChange, type Plan } from './api'

export function PlanDetail({ plan, dues, date, busy, pending, paymentError, archiveError, save, edit }: {
  plan: Plan
  dues: Due[]
  date: Intl.DateTimeFormat
  busy: boolean
  pending?: InstallmentChange['kind']
  paymentError?: Label
  archiveError?: Label
  save: (change: InstallmentChange) => Promise<boolean>
  edit: () => void
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const today = ledgerToday()
  const paid = dues.reduce((total, due) => total + due.paid_minor, 0)
  const remaining = plan.total_minor - paid
  const nextDue = dues.find(due => due.paid_minor < due.amount_minor)
  const selectedDue = dues.find(due => due.id === selected)
  const [showPaymentError, setShowPaymentError] = useState(false)
  const message = invalid ? 'installmentInvalidPayment' : showPaymentError ? paymentError : undefined
  const state = (due: Due) => due.paid_minor === due.amount_minor ? 'installmentPaid'
    : due.due_on < today ? 'installmentOverdue' : 'installmentUpcoming'
  const visible = dues.filter(due => filter === 'all' || filter === state(due))
  useEffect(() => { heading.current?.focus() }, [])

  function openPayment(due: Due) {
    setInvalid(false)
    setShowPaymentError(false)
    setSelected(due.id)
  }

  async function submit(event: FormEvent<HTMLFormElement>, due: Due) {
    event.preventDefault()
    const result = paymentInput.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    if (!result.success || result.data.amount > due.amount_minor - due.paid_minor) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setShowPaymentError(true)
    if (await save({ kind: 'pay', plan, due, input: result.data })) setSelected(undefined)
  }

  return <section className="panel debt-detail installment-detail">
    <div className="debt-detail-heading">
      <div className="debt-person">
        <Link className="secondary debt-back" to="/installments" aria-label={t('installmentBack')} title={t('installmentBack')}>
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <h2 ref={heading} tabIndex={-1}><bdi>{plan.name}</bdi></h2>
      </div>
      {plan.archived_at && <span className="status">{t('installmentArchived')}</span>}
    </div>
    <div className="debt-balance-summary installment-balance">
      <span className="debt-remaining-label">{t('remaining')}</span>
      <strong className="debt-remaining"><Amount value={remaining / 100} /></strong>
      <div className="debt-progress" aria-hidden="true"><span style={{ inlineSize: (paid / plan.total_minor) * 100 + '%' }} /></div>
      <dl className="debt-detail-totals">
        <div><dt>{t('installmentPaid')}</dt><dd><Amount value={paid / 100} /></dd></div>
        <div><dt>{t('installmentTotal')}</dt><dd><Amount value={plan.total_minor / 100} /></dd></div>
      </dl>
    </div>
    {!plan.archived_at && nextDue && <div className="installment-next">
      <div className="installment-next-info">
        <span className="icon-tile" aria-hidden="true"><CalendarDays size={18} /></span>
        <div className="installment-next-meta">
          <h3>{t(nextDue.due_on < today ? 'installmentOverdue' : 'installmentNextPayment')}</h3>
          <time dateTime={nextDue.due_on}>{date.format(new Date(nextDue.due_on))}</time>
        </div>
      </div>
      <strong className="installment-next-amount"><Amount value={(nextDue.amount_minor - nextDue.paid_minor) / 100} /></strong>
      <button type="button" className="primary" disabled={busy} onClick={() => openPayment(nextDue)}>
        <Plus size={17} aria-hidden="true" />{t('debtPay')}
      </button>
    </div>}
    <div className="installment-filter">
      <h3>{t('installmentSchedule')}</h3>
      <Select aria-label={t('installmentFilter')} value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">{t('installmentAll')}</option>
        {(['installmentUpcoming', 'installmentOverdue', 'installmentPaid'] as const)
          .map(value => <option value={value} key={value}>{t(value)}</option>)}
      </Select>
    </div>
    {visible.length ? <ul className="ledger installment-dues">
      {visible.map(due => {
        const status = state(due)
        const remaining = due.amount_minor - due.paid_minor
        const StatusIcon = status === 'installmentPaid' ? Check : status === 'installmentOverdue' ? TriangleAlert : Clock3
        const partial = remaining > 0 && due.paid_minor > 0
        const dueDate = date.format(new Date(due.due_on))
        return <li key={due.id}>
          <span className="icon-tile installment-due-status" data-state={status} aria-hidden="true"><StatusIcon size={17} /></span>
          <div className="installment-due-copy">
            <time dateTime={due.due_on}>{dueDate}</time>
            <small>{t(status)}</small>
          </div>
          <div className="installment-due-amount">
            <strong><Amount value={due.amount_minor / 100} /></strong>
            {partial && <small>{t('remaining')} · <Amount value={remaining / 100} /></small>}
          </div>
          {!plan.archived_at && remaining > 0 && due.id !== nextDue?.id &&
            <button type="button" className="secondary installment-icon-action" disabled={busy}
              aria-label={t('debtPay') + ' · ' + dueDate} title={t('debtPay')} onClick={() => openPayment(due)}>
              <Plus size={17} aria-hidden="true" />
            </button>}
        </li>
      })}
    </ul> : <p className="empty-state">{t('installmentNoDues')}</p>}
    {!plan.archived_at && <div className="debt-actions installment-plan-actions">
      <button type="button" className="secondary" disabled={busy} onClick={edit}>
        <Pencil size={16} aria-hidden="true" />{t('installmentEdit')}
      </button>
      <button type="button" className="secondary installment-icon-action" disabled={busy}
        aria-label={t('installmentArchive')} title={t('installmentArchive')} onClick={() => dialog.current?.showModal()}>
        <Archive size={17} aria-hidden="true" />
      </button>
    </div>}
    {!plan.archived_at && selectedDue && <LedgerEditor titleId="installment-payment-title" busy={busy} onClose={() => setSelected(undefined)}>
      <section className="panel debt-payment-editor">
        <h2 id="installment-payment-title">{t('debtPay')}</h2>
        <p><time dateTime={selectedDue.due_on}>{date.format(new Date(selectedDue.due_on))}</time>
          {' · '}{t('remaining')} <Amount value={(selectedDue.amount_minor - selectedDue.paid_minor) / 100} /></p>
        <form onSubmit={event => void submit(event, selectedDue)} noValidate onChange={() => {
          setInvalid(false)
          setShowPaymentError(false)
        }}>
          <fieldset className="debt-form" disabled={busy} aria-labelledby="installment-payment-title">
            <div className="debt-pair">
              <label>{t('debtPaymentAmount')}<input name="amount" inputMode="decimal" dir="ltr" required /></label>
              <DateField label={t('debtPaidOn')} name="paidOn" defaultValue={today} onChange={() => { setInvalid(false); setShowPaymentError(false) }} />
            </div>
            {message && <Toast message={t(message)} />}
            <div className="debt-actions">
              <button className="primary" type="submit" aria-busy={pending === 'pay'}>{t('debtPay')}</button>
            </div>
          </fieldset>
        </form>
      </section>
    </LedgerEditor>}
    <Modal ref={dialog} busy={busy} className="panel debt-dialog" aria-labelledby="archive-installment-title">
      <h2 id="archive-installment-title">{t('installmentArchive')}</h2>
      <p><bdi>{plan.name}</bdi></p>
      <p>{t('installmentArchivePrompt')}</p>
      {archiveError && <Toast message={t(archiveError)} />}
      <div className="debt-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t('cancelPurchase')}</button>
        <button type="button" className="primary" disabled={busy} aria-busy={pending === 'archive'} onClick={async () => {
          if (await save({ kind: 'archive', plan })) dialog.current?.close()
        }}>{t('debtArchiveConfirm')}</button>
      </div>
    </Modal>
  </section>
}
